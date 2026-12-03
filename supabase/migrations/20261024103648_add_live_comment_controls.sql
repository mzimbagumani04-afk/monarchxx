/*
# Add live comment controls

1. Modified Tables
- `community_comments`: adds `is_pinned` for moderators or seeded pinned comments.

2. New Tables
- `comment_reports`: stores a player's report of a comment with reporter, reason, and timestamp.

3. Security
- Enables RLS on `comment_reports`.
- Grants authenticated users permission to insert reports and read their own reports.
- Keeps comment reads, replies, and likes under the existing authenticated policies.
- Adds both tables to Supabase Realtime when available.

4. Important Notes
- Existing comments are preserved unchanged and default to not pinned.
- Reports are append-only from the player's perspective; moderation can review them separately.
*/

ALTER TABLE public.community_comments
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.comment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.community_comments(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL DEFAULT 'Community guidelines',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS comment_reports_comment_idx ON public.comment_reports(comment_id, created_at DESC);

ALTER TABLE public.comment_reports ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.comment_reports TO authenticated;

DROP POLICY IF EXISTS "comment_reports_read_own" ON public.comment_reports;
CREATE POLICY "comment_reports_read_own" ON public.comment_reports FOR SELECT TO authenticated USING (reporter_id = auth.uid());
DROP POLICY IF EXISTS "comment_reports_insert_self" ON public.comment_reports;
CREATE POLICY "comment_reports_insert_self" ON public.comment_reports FOR INSERT TO authenticated WITH CHECK (reporter_id = auth.uid());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'comment_reports') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.comment_reports;
    END IF;
  END IF;
END $$;
