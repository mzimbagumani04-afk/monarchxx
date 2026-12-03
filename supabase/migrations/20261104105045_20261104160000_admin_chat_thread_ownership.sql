/*
# Admin-Player Chat Thread Ownership

## Purpose
Activates the admin-player chat system with conversation ownership, gendered
admin display names, and live notifications. When a player starts a chat, a
thread is created and admins see it in their chat inbox. The first admin or
sub-admin who replies owns the conversation and gets a randomly generated
gendered display name. Other admins can view but not reply unless the owner
releases the thread.

## 1. New Table: admin_chat_threads
- player_id (uuid, PK, FK to auth.users ON DELETE CASCADE) — one thread per player
- assigned_admin_id (uuid, FK to auth.users ON DELETE SET NULL) — admin who owns the chat
- admin_display_name (text, nullable) — gendered name shown to the player
- admin_gender (text, nullable) — 'male' or 'female'
- status (text, NOT NULL, DEFAULT 'waiting') — 'waiting', 'active', or 'released'
- last_message_at (timestamptz, nullable) — timestamp of most recent message
- last_message_from (text, nullable) — 'player' or 'staff'
- created_at, updated_at

## 2. Trigger: handle_admin_chat_message
- BEFORE INSERT on admin_chat_messages
- Creates thread if it doesn't exist (first player message)
- Claims thread for first staff member to reply (generates random gendered name)
- Blocks non-assigned staff from replying (raises exception)
- Updates last_message_at and last_message_from on every message

## 3. RPC: release_admin_chat_thread
- Allows assigned admin to release ownership
- Thread returns to 'waiting' status, display name cleared
- Only the assigned admin can release; other staff get an error

## 4. Security
- RLS enabled on admin_chat_threads
- SELECT: players read own thread only; staff read all threads
- No direct INSERT/UPDATE/DELETE grants — mutations happen via trigger (SECURITY DEFINER) and release RPC (SECURITY DEFINER)
- release_admin_chat_thread: REVOKE from PUBLIC/anon, GRANT to authenticated

## 5. Realtime
- admin_chat_threads added to supabase_realtime publication
- REPLICA IDENTITY FULL for change tracking

## 6. Backfill
- Creates threads for existing admin_chat_messages conversations
- All backfilled threads start as 'waiting' (no admin has claimed ownership yet)

## 7. Indexes
- admin_chat_threads_status_idx on (status) — for counting waiting threads
- admin_chat_threads_last_msg_idx on (last_message_at DESC) — for sorting by recent activity
*/

CREATE TABLE IF NOT EXISTS public.admin_chat_threads (
  player_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_admin_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_display_name text,
  admin_gender text CHECK (admin_gender IN ('male', 'female')),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'released')),
  last_message_at timestamptz,
  last_message_from text CHECK (last_message_from IN ('player', 'staff')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.admin_chat_threads ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.admin_chat_threads TO authenticated;

DROP POLICY IF EXISTS "read_admin_chat_threads" ON public.admin_chat_threads;
CREATE POLICY "read_admin_chat_threads" ON public.admin_chat_threads
  FOR SELECT TO authenticated
  USING (player_id = auth.uid() OR public.is_app_staff());

CREATE INDEX IF NOT EXISTS admin_chat_threads_status_idx ON public.admin_chat_threads (status);
CREATE INDEX IF NOT EXISTS admin_chat_threads_last_msg_idx ON public.admin_chat_threads (last_message_at DESC);

CREATE OR REPLACE FUNCTION public.handle_admin_chat_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_thread public.admin_chat_threads%ROWTYPE;
  v_is_staff boolean := NEW.sender_role IN ('owner', 'admin', 'sub_admin');
  v_gender text;
  v_name text;
  v_male_names text[] := ARRAY['James','Michael','David','Chris','Daniel','Thomas','Kyle','Ryan','Jason','Marc','Brandon','Liam','Noah','Ethan','Marcus','Tyler','Kevin','Brian','Sean','Justin','Andre','Thabo','Sipho','Karabo'];
  v_female_names text[] := ARRAY['Sarah','Jessica','Emily','Ashley','Amanda','Lauren','Kayla','Nicole','Brittany','Megan','Rachel','Olivia','Sophia','Hannah','Zoe','Chloe','Mia','Grace','Emma','Aisha','Lerato','Naledi','Zinhle'];
BEGIN
  SELECT * INTO v_thread FROM public.admin_chat_threads WHERE player_id = NEW.player_id;
  IF NOT FOUND THEN
    INSERT INTO public.admin_chat_threads (player_id, status)
    VALUES (NEW.player_id, 'waiting')
    RETURNING * INTO v_thread;
  END IF;

  IF v_is_staff THEN
    IF v_thread.assigned_admin_id IS NULL THEN
      v_gender := CASE WHEN random() < 0.5 THEN 'male' ELSE 'female' END;
      IF v_gender = 'male' THEN
        v_name := v_male_names[1 + floor(random() * array_length(v_male_names, 1))::int];
      ELSE
        v_name := v_female_names[1 + floor(random() * array_length(v_female_names, 1))::int];
      END IF;
      UPDATE public.admin_chat_threads
      SET assigned_admin_id = NEW.sender_id,
          admin_display_name = v_name,
          admin_gender = v_gender,
          status = 'active',
          updated_at = now()
      WHERE player_id = NEW.player_id;
    ELSIF v_thread.assigned_admin_id != NEW.sender_id THEN
      RAISE EXCEPTION 'This conversation is handled by another admin';
    END IF;
  END IF;

  UPDATE public.admin_chat_threads
  SET last_message_at = now(),
      last_message_from = CASE WHEN v_is_staff THEN 'staff' ELSE 'player' END,
      updated_at = now()
  WHERE player_id = NEW.player_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_admin_chat_message_insert ON public.admin_chat_messages;
CREATE TRIGGER on_admin_chat_message_insert
  BEFORE INSERT ON public.admin_chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_admin_chat_message();

CREATE OR REPLACE FUNCTION public.release_admin_chat_thread(p_player_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NOT public.is_app_staff() THEN
    RAISE EXCEPTION 'Only staff can release threads';
  END IF;
  UPDATE public.admin_chat_threads
  SET assigned_admin_id = NULL,
      admin_display_name = NULL,
      admin_gender = NULL,
      status = 'waiting',
      updated_at = now()
  WHERE player_id = p_player_id AND assigned_admin_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can only release threads assigned to you';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_admin_chat_thread(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_admin_chat_thread(uuid) TO authenticated;

INSERT INTO public.admin_chat_threads (player_id, status, last_message_at, last_message_from, created_at, updated_at)
SELECT
  m.player_id,
  'waiting',
  m.last_at,
  CASE WHEN m.last_from IN ('owner', 'admin', 'sub_admin') THEN 'staff' ELSE 'player' END,
  m.first_at,
  m.last_at
FROM (
  SELECT
    player_id,
    MAX(created_at) AS last_at,
    MIN(created_at) AS first_at,
    (array_agg(sender_role ORDER BY created_at DESC))[1] AS last_from
  FROM public.admin_chat_messages
  GROUP BY player_id
) m
ON CONFLICT (player_id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'admin_chat_threads'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_chat_threads;
  END IF;
END $$;

ALTER TABLE public.admin_chat_threads REPLICA IDENTITY FULL;