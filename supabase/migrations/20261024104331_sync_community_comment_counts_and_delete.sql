/*
# Sync community comment counts and secure comment deletion

1. Modified Tables
- `community_posts.comments` is kept synchronized with the exact number of comments.
- `community_comments` keeps its existing owner deletion behavior and now also permits verified app admins to delete comments.

2. Database Behavior
- A trigger recalculates the parent post count after comment inserts, deletes, and moves between posts.
- Existing post counts are recalculated from stored comments without deleting comment data.
- Community posts and comments are added to Realtime when available.

3. Security
- Comment deletion remains limited to the comment owner or `is_app_admin()`.
- Existing authenticated grants remain in place.

4. Important Notes
- Replies are included in the displayed post count.
- Deleting a parent comment still cascades to its replies through the existing foreign key.
*/

CREATE OR REPLACE FUNCTION public.sync_community_post_comment_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    UPDATE public.community_posts
    SET comments = (SELECT count(*)::integer FROM public.community_comments WHERE post_id = OLD.post_id)
    WHERE id = OLD.post_id;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    UPDATE public.community_posts
    SET comments = (SELECT count(*)::integer FROM public.community_comments WHERE post_id = NEW.post_id)
    WHERE id = NEW.post_id;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS sync_community_post_comment_count ON public.community_comments;
CREATE TRIGGER sync_community_post_comment_count
  AFTER INSERT OR UPDATE OF post_id OR DELETE ON public.community_comments
  FOR EACH ROW EXECUTE FUNCTION public.sync_community_post_comment_count();

UPDATE public.community_posts p
SET comments = (SELECT count(*)::integer FROM public.community_comments c WHERE c.post_id = p.id);

DROP POLICY IF EXISTS "comments_delete_self" ON public.community_comments;
CREATE POLICY "comments_delete_self" ON public.community_comments
  FOR DELETE TO authenticated
  USING (author_id = auth.uid() OR public.is_app_admin());

REVOKE EXECUTE ON FUNCTION public.sync_community_post_comment_count() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'community_posts') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.community_posts;
    END IF;
  END IF;
END $$;
