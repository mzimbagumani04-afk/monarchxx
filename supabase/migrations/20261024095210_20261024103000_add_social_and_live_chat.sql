/*
# Add social interactions and protected live chat

1. New Tables
- `community_comments` stores public post comments and threaded replies.
- `comment_likes` stores one like per authenticated player per comment.
- `friend_requests` stores pending, accepted, and declined player connections.
- `direct_messages` stores private messages between two authenticated players.
- `group_chat_messages` stores clan and team chat messages.

2. Modified Tables
- `clan_members` and `strike_squad_members` gain optional authenticated `user_id` links so membership can be enforced for live chat.

3. Security
- Public comments are readable by all authenticated players; only the signed-in author can create or delete their own comments.
- Comment likes, friend requests, direct messages, and group chat are authenticated-only.
- Group chat reads and writes require ownership or membership in the referenced clan or team.
- Realtime is enabled for all new interaction tables.

4. Important Notes
- All user-authored records derive their author from `auth.uid()` by default.
- Existing legacy roster rows remain usable for owner-managed pages; their nullable `user_id` can be linked when players join.
- No existing records are deleted or recreated.
*/

ALTER TABLE public.clan_members ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.strike_squad_members ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.community_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  parent_id uuid REFERENCES public.community_comments(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.comment_likes (
  comment_id uuid NOT NULL REFERENCES public.community_comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.friend_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> receiver_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS friend_requests_pair_key
  ON public.friend_requests (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id));

CREATE TABLE IF NOT EXISTS public.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  attachment_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> receiver_id)
);

CREATE TABLE IF NOT EXISTS public.group_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type text NOT NULL CHECK (scope_type IN ('clan','team')),
  scope_id uuid NOT NULL,
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  attachment_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_comments_post_created_idx ON public.community_comments(post_id, created_at);
CREATE INDEX IF NOT EXISTS direct_messages_conversation_idx ON public.direct_messages(sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS group_chat_scope_created_idx ON public.group_chat_messages(scope_type, scope_id, created_at);

ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comment_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.community_comments TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.comment_likes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.friend_requests TO authenticated;
GRANT SELECT, INSERT ON public.direct_messages TO authenticated;
GRANT SELECT, INSERT ON public.group_chat_messages TO authenticated;

DROP POLICY IF EXISTS "comments_read_authenticated" ON public.community_comments;
CREATE POLICY "comments_read_authenticated" ON public.community_comments FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "comments_insert_self" ON public.community_comments;
CREATE POLICY "comments_insert_self" ON public.community_comments FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
DROP POLICY IF EXISTS "comments_delete_self" ON public.community_comments;
CREATE POLICY "comments_delete_self" ON public.community_comments FOR DELETE TO authenticated USING (author_id = auth.uid());

DROP POLICY IF EXISTS "comment_likes_read_authenticated" ON public.comment_likes;
CREATE POLICY "comment_likes_read_authenticated" ON public.comment_likes FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "comment_likes_insert_self" ON public.comment_likes;
CREATE POLICY "comment_likes_insert_self" ON public.comment_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "comment_likes_delete_self" ON public.comment_likes;
CREATE POLICY "comment_likes_delete_self" ON public.comment_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "friend_requests_read_participant" ON public.friend_requests;
CREATE POLICY "friend_requests_read_participant" ON public.friend_requests FOR SELECT TO authenticated USING (sender_id = auth.uid() OR receiver_id = auth.uid());
DROP POLICY IF EXISTS "friend_requests_insert_sender" ON public.friend_requests;
CREATE POLICY "friend_requests_insert_sender" ON public.friend_requests FOR INSERT TO authenticated WITH CHECK (sender_id = auth.uid());
DROP POLICY IF EXISTS "friend_requests_update_receiver" ON public.friend_requests;
CREATE POLICY "friend_requests_update_receiver" ON public.friend_requests FOR UPDATE TO authenticated USING (receiver_id = auth.uid()) WITH CHECK (receiver_id = auth.uid());
DROP POLICY IF EXISTS "friend_requests_delete_participant" ON public.friend_requests;
CREATE POLICY "friend_requests_delete_participant" ON public.friend_requests FOR DELETE TO authenticated USING (sender_id = auth.uid() OR receiver_id = auth.uid());

DROP POLICY IF EXISTS "direct_messages_read_participant" ON public.direct_messages;
CREATE POLICY "direct_messages_read_participant" ON public.direct_messages FOR SELECT TO authenticated USING (sender_id = auth.uid() OR receiver_id = auth.uid());
DROP POLICY IF EXISTS "direct_messages_insert_sender" ON public.direct_messages;
CREATE POLICY "direct_messages_insert_sender" ON public.direct_messages FOR INSERT TO authenticated WITH CHECK (sender_id = auth.uid());

DROP POLICY IF EXISTS "group_chat_read_member" ON public.group_chat_messages;
CREATE POLICY "group_chat_read_member" ON public.group_chat_messages FOR SELECT TO authenticated USING (
  (scope_type = 'clan' AND EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = scope_id AND (c.owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.clan_members m WHERE m.clan_id = c.id AND m.user_id = auth.uid()))))
  OR
  (scope_type = 'team' AND EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = scope_id AND (t.owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.strike_squad_members m WHERE m.team_id = t.id AND m.user_id = auth.uid()))))
);
DROP POLICY IF EXISTS "group_chat_insert_member" ON public.group_chat_messages;
CREATE POLICY "group_chat_insert_member" ON public.group_chat_messages FOR INSERT TO authenticated WITH CHECK (
  sender_id = auth.uid()
  AND (
    (scope_type = 'clan' AND EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = scope_id AND (c.owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.clan_members m WHERE m.clan_id = c.id AND m.user_id = auth.uid()))))
    OR
    (scope_type = 'team' AND EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = scope_id AND (t.owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.strike_squad_members m WHERE m.team_id = t.id AND m.user_id = auth.uid()))))
  )
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'community_comments') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.community_comments; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'comment_likes') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.comment_likes; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'friend_requests') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.friend_requests; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'direct_messages') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_messages; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_chat_messages') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.group_chat_messages; END IF;
  END IF;
END $$;