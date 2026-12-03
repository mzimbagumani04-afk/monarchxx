/*
# Admin-Player Chat: Saved Chats and Live Notifications

## Purpose
1. Allows admins and sub-admins to save a chat conversation for later reference.
   Saved chats persist even after the conversation ends or is released.
   Only the admin who saved a chat can see it in their saved list.
2. Sends a real-time notification to all staff when a player sends a message,
   so admins and sub-admins see new player messages instantly without refreshing.

## 1. New Table: admin_saved_chats
- id (uuid, PK)
- admin_id (uuid, NOT NULL, FK to auth.users ON DELETE CASCADE) — the admin who saved it
- player_id (uuid, NOT NULL, FK to auth.users ON DELETE CASCADE) — the player in the conversation
- player_username (text) — snapshot of the player's username at save time
- admin_display_name (text, nullable) — snapshot of the assigned admin's display name
- note (text, nullable) — optional note the admin can attach
- created_at (timestamptz, DEFAULT now())

## 2. Security for admin_saved_chats
- RLS enabled
- GRANT SELECT, INSERT, DELETE to authenticated
- SELECT: admin can only see their own saved chats (admin_id = auth.uid())
- INSERT: admin can only save chats for themselves (admin_id = auth.uid())
- DELETE: admin can only delete their own saved chats
- No UPDATE grant — saved chats are immutable once saved

## 3. Realtime for admin_saved_chats
- Added to supabase_realtime publication
- REPLICA IDENTITY FULL

## 4. Notification: player_message_notify
- AFTER INSERT trigger on admin_chat_messages
- Fires only when sender_role = 'player'
- Calls the existing player notification system (player_notifications table)
  to create a notification for every staff member (owner, admin, sub_admin)
- This ensures admins see new player messages in their notification center
  and the inbox updates live via the existing realtime subscriptions

## 5. Indexes
- admin_saved_chats_admin_idx on (admin_id, created_at DESC) — for listing saved chats per admin
- admin_saved_chats_admin_player_idx on (admin_id, player_id) — to check if already saved

## 6. Important notes
- Saved chats are personal to each admin; other admins cannot see them.
- The player_username snapshot ensures the saved chat remains identifiable
  even if the player changes their username later.
- The notification trigger uses the existing player_notifications infrastructure.
*/

CREATE TABLE IF NOT EXISTS public.admin_saved_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  player_username text NOT NULL DEFAULT 'Player',
  admin_display_name text,
  note text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.admin_saved_chats ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.admin_saved_chats TO authenticated;

DROP POLICY IF EXISTS "read_own_saved_chats" ON public.admin_saved_chats;
CREATE POLICY "read_own_saved_chats" ON public.admin_saved_chats
  FOR SELECT TO authenticated
  USING (admin_id = auth.uid());

DROP POLICY IF EXISTS "insert_own_saved_chats" ON public.admin_saved_chats;
CREATE POLICY "insert_own_saved_chats" ON public.admin_saved_chats
  FOR INSERT TO authenticated
  WITH CHECK (admin_id = auth.uid());

DROP POLICY IF EXISTS "delete_own_saved_chats" ON public.admin_saved_chats;
CREATE POLICY "delete_own_saved_chats" ON public.admin_saved_chats
  FOR DELETE TO authenticated
  USING (admin_id = auth.uid());

CREATE INDEX IF NOT EXISTS admin_saved_chats_admin_idx ON public.admin_saved_chats (admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_saved_chats_admin_player_idx ON public.admin_saved_chats (admin_id, player_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'admin_saved_chats'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_saved_chats;
  END IF;
END $$;

ALTER TABLE public.admin_saved_chats REPLICA IDENTITY FULL;

-- Notification trigger: notify all staff when a player sends a message
CREATE OR REPLACE FUNCTION public.notify_staff_on_player_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  staff_record RECORD;
  v_player_username text;
BEGIN
  IF NEW.sender_role != 'player' THEN
    RETURN NEW;
  END IF;

  SELECT username INTO v_player_username
  FROM public.player_profiles
  WHERE id = NEW.player_id;

  FOR staff_record IN
    SELECT id FROM public.app_profiles
    WHERE role IN ('owner', 'admin', 'sub_admin')
  LOOP
    BEGIN
      INSERT INTO public.player_notifications (user_id, type, title, body, item_id, item_type, read, created_at)
      VALUES (
        staff_record.id,
        'admin_chat',
        'New player message',
        COALESCE(v_player_username, 'A player') || ' sent a message',
        NEW.player_id,
        'admin_chat',
        false,
        now()
      );
    EXCEPTION WHEN OTHERS THEN
      -- Skip if the notification cannot be inserted (e.g. constraint issue)
      NULL;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_player_message_notify ON public.admin_chat_messages;
CREATE TRIGGER on_player_message_notify
  AFTER INSERT ON public.admin_chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_staff_on_player_message();