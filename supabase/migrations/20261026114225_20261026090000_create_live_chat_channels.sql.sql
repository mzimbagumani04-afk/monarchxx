/*
# Create live Monarch chat channels

1. New Tables
- `live_chat_messages` stores messages sent by signed-in players in the five
  shared Monarch channels. Each row records the channel, authenticated sender,
  display name, message body, and server-created timestamp.

2. Security
- Row level security is enabled.
- Authenticated players may read shared channel messages and insert messages
  only as themselves. Anonymous users cannot read or write chat data.
- Message length is limited to 2000 characters at the database boundary.

3. Realtime
- The table is added to the Supabase Realtime publication so messages appear
  immediately for every player viewing the same channel.

4. Important Notes
- No seed rows are inserted. The chat screen displays only real messages that
  players have sent.
- Presence is handled through Supabase Realtime Presence in the client, so the
  online count and friend online indicators represent currently connected users.
*/

CREATE TABLE IF NOT EXISTS public.live_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('live-chat', 'clan-announcements', 'strategy-room', 'off-topic', 'clips-highlights')),
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL CHECK (char_length(trim(sender_name)) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS live_chat_messages_channel_created_idx
  ON public.live_chat_messages(channel, created_at);

ALTER TABLE public.live_chat_messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.live_chat_messages TO authenticated;

DROP POLICY IF EXISTS "live_chat_read_authenticated" ON public.live_chat_messages;
CREATE POLICY "live_chat_read_authenticated"
  ON public.live_chat_messages FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "live_chat_insert_self" ON public.live_chat_messages;
CREATE POLICY "live_chat_insert_self"
  ON public.live_chat_messages FOR INSERT
  TO authenticated
  WITH CHECK (sender_id = auth.uid());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'live_chat_messages'
    ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_chat_messages;
  END IF;
END $$;