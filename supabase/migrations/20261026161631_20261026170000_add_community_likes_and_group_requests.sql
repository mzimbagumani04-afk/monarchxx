/*
# Persist community likes and group requests

1. New Tables
- `post_likes` stores one durable like per signed-in player and community post.
- `post_likes.post_id` identifies the liked community post.
- `post_likes.user_id` identifies the player who liked it and defaults from the session.
- `post_likes.created_at` records when the like was created.
- `group_join_requests` stores requests from players to join an existing clan or team.
- `group_join_requests.id` identifies the request.
- `group_join_requests.requester_id` identifies the player asking to join and defaults from the session.
- `group_join_requests.clan_id` optionally identifies the requested clan.
- `group_join_requests.team_id` optionally identifies the requested team.
- `group_join_requests.status` is pending, accepted, or declined.
- `group_join_requests.created_at` and `updated_at` record request timing.

2. Modified Tables
- `community_posts.likes` is maintained when rows are inserted into or deleted from `post_likes`.

3. Security
- Row-level security is enabled on both new tables.
- Authenticated players can read post likes, create and remove only their own likes, and cannot forge another player's identity.
- Authenticated players can create only requests for themselves.
- Requesters and the owning clan/team can read their requests; only the owning group can change request status.
- Public client roles receive only the minimum table privileges required by these policies.

4. Important Notes
- Existing community post like totals are preserved; new likes increment them and removed likes decrement them.
- A request must target exactly one clan or exactly one team.
- Duplicate likes and duplicate pending requests for the same player/group are prevented by unique indexes.
*/

CREATE TABLE IF NOT EXISTS public.post_likes (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE public.post_likes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.post_likes TO authenticated;

DROP POLICY IF EXISTS "post_likes_select_authenticated" ON public.post_likes;
CREATE POLICY "post_likes_select_authenticated" ON public.post_likes
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "post_likes_insert_own" ON public.post_likes;
CREATE POLICY "post_likes_insert_own" ON public.post_likes
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "post_likes_delete_own" ON public.post_likes;
CREATE POLICY "post_likes_delete_own" ON public.post_likes
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.sync_community_post_like_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.community_posts SET likes = likes + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  END IF;
  UPDATE public.community_posts SET likes = GREATEST(0, likes - 1) WHERE id = OLD.post_id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS sync_community_post_like_count_trigger ON public.post_likes;
CREATE TRIGGER sync_community_post_like_count_trigger
  AFTER INSERT OR DELETE ON public.post_likes
  FOR EACH ROW EXECUTE FUNCTION public.sync_community_post_like_count();

REVOKE EXECUTE ON FUNCTION public.sync_community_post_like_count() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.group_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  clan_id uuid REFERENCES public.community_clans(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.community_teams(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((clan_id IS NOT NULL AND team_id IS NULL) OR (clan_id IS NULL AND team_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS group_join_requests_pending_clan_key
  ON public.group_join_requests (requester_id, clan_id) WHERE status = 'pending' AND clan_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS group_join_requests_pending_team_key
  ON public.group_join_requests (requester_id, team_id) WHERE status = 'pending' AND team_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS group_join_requests_requester_idx ON public.group_join_requests (requester_id, created_at DESC);

ALTER TABLE public.group_join_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.group_join_requests TO authenticated;

DROP POLICY IF EXISTS "group_requests_select_participant" ON public.group_join_requests;
CREATE POLICY "group_requests_select_participant" ON public.group_join_requests
  FOR SELECT TO authenticated USING (
    requester_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "group_requests_insert_own" ON public.group_join_requests;
CREATE POLICY "group_requests_insert_own" ON public.group_join_requests
  FOR INSERT TO authenticated WITH CHECK (
    requester_id = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id)
      OR EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id)
    )
  );

DROP POLICY IF EXISTS "group_requests_update_owner" ON public.group_join_requests;
CREATE POLICY "group_requests_update_owner" ON public.group_join_requests
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
  ) WITH CHECK (
    status IN ('pending', 'accepted', 'declined')
    AND (
      EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "group_requests_delete_participant" ON public.group_join_requests;
CREATE POLICY "group_requests_delete_participant" ON public.group_join_requests
  FOR DELETE TO authenticated USING (
    requester_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
  );