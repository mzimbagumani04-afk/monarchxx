/*
# Complete community feed interactions

1. New Tables
- `post_bookmarks` stores each authenticated player's saved posts.
- `post_bookmarks.post_id` identifies the saved community post.
- `post_bookmarks.user_id` identifies the player who saved it and defaults from the session.
- `post_bookmarks.created_at` records when the save was made.

2. Modified Tables
- `community_posts.game_title` stores the real game title selected by the player when publishing.

3. Security
- Enable row-level security on `post_bookmarks`.
- Allow authenticated players to read, create, and delete only their own saves.
- Grant only the required Data API privileges.

4. Realtime
- Publish community posts, comments, likes, comment likes, and bookmarks so open feed views stay synchronized.

5. Important Notes
- Existing post rows keep their current content and receive a blank game title until a player publishes a new post with a title.
- No seed rows or placeholder content are added.
*/

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS game_title text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.post_bookmarks (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE public.post_bookmarks ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.post_bookmarks TO authenticated;

DROP POLICY IF EXISTS "players_read_own_post_bookmarks" ON public.post_bookmarks;
CREATE POLICY "players_read_own_post_bookmarks"
ON public.post_bookmarks FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "players_create_own_post_bookmarks" ON public.post_bookmarks;
CREATE POLICY "players_create_own_post_bookmarks"
ON public.post_bookmarks FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "players_delete_own_post_bookmarks" ON public.post_bookmarks;
CREATE POLICY "players_delete_own_post_bookmarks"
ON public.post_bookmarks FOR DELETE
TO authenticated
USING (user_id = auth.uid());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'community_posts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.community_posts;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'community_comments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.community_comments;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'post_likes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.post_likes;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'comment_likes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.comment_likes;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'post_bookmarks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.post_bookmarks;
  END IF;
END $$;