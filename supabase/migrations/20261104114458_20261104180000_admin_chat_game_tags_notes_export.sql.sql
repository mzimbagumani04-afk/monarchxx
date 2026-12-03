/*
# Admin Chat: Game Tags, Internal Notes, Export Support

1. Changes to existing tables
- `admin_chat_threads`: add `game_tag text` column (nullable) so admins can tag
  a conversation with the game the player is asking about. Used for inbox filtering.

2. New Tables
- `admin_chat_notes`
  - `id` uuid PK
  - `player_id` uuid (FK -> admin_chat_threads.player_id, CASCADE) — which conversation the note belongs to
  - `admin_id` uuid NOT NULL DEFAULT auth.uid() — which staff member wrote the note
  - `body` text NOT NULL — the note content (staff-only, never shown to players)
  - `created_at` timestamptz DEFAULT now()

3. Security
- Enable RLS on `admin_chat_notes`.
- Grant SELECT, INSERT, DELETE to `authenticated` (only staff use this table).
- SELECT: any authenticated staff member can read notes (they can view conversations).
- INSERT: only the note author can create their note (WITH CHECK auth.uid() = admin_id).
- DELETE: only the note author can delete their note.
- UPDATE: not granted — notes are immutable once written (delete + re-add if needed).
- `admin_chat_threads.game_tag`: grant UPDATE to authenticated (staff can set/change game tag).
  SELECT already granted via existing thread policies.

4. Realtime
- Publish `admin_chat_notes` for INSERT and DELETE events.
- `admin_chat_threads` already published; game_tag changes will flow through existing subscription.

5. Important notes
- Game tags use the same value set as tournament games (chess, codm, free_fire, pubg, delta_force).
- Internal notes are NEVER sent to players and NEVER appear in admin_chat_messages.
- Export is a client-side operation (generates a .txt file from loaded messages) — no DB changes needed for export.
*/

-- 1. Add game_tag column to admin_chat_threads
ALTER TABLE admin_chat_threads
  ADD COLUMN IF NOT EXISTS game_tag text;

-- Re-grant UPDATE on threads so staff can update game_tag
-- (existing migration already grants SELECT; UPDATE may not be granted yet)
DO $$
BEGIN
  -- Only grant if not already present
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.role_table_grants
    WHERE table_name = 'admin_chat_threads'
      AND grantee = 'authenticated'
      AND privilege_type = 'UPDATE'
  ) THEN
    GRANT UPDATE ON admin_chat_threads TO authenticated;
  END IF;
END $$;

-- 2. Create admin_chat_notes table
CREATE TABLE IF NOT EXISTS admin_chat_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES admin_chat_threads(player_id) ON DELETE CASCADE,
  admin_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE admin_chat_notes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON admin_chat_notes TO authenticated;

-- Staff can read all notes (any authenticated user who is staff can see notes on any conversation)
DROP POLICY IF EXISTS "staff_read_chat_notes" ON admin_chat_notes;
CREATE POLICY "staff_read_chat_notes"
  ON admin_chat_notes FOR SELECT
  TO authenticated USING (true);

-- Only the author can insert their note
DROP POLICY IF EXISTS "staff_insert_chat_note" ON admin_chat_notes;
CREATE POLICY "staff_insert_chat_note"
  ON admin_chat_notes FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = admin_id);

-- Only the author can delete their note
DROP POLICY IF EXISTS "staff_delete_chat_note" ON admin_chat_notes;
CREATE POLICY "staff_delete_chat_note"
  ON admin_chat_notes FOR DELETE
  TO authenticated USING (auth.uid() = admin_id);

-- 3. Realtime publication for notes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'admin_chat_notes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE admin_chat_notes;
  END IF;
END $$;

-- 4. Index for efficient lookups
CREATE INDEX IF NOT EXISTS idx_admin_chat_notes_player_id ON admin_chat_notes(player_id, created_at);