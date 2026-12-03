/*
# Scope community content to real players

1. Modified Tables
- `community_posts` gains `owner_id`, identifying the authenticated player who created each post.
- `community_clans` gains `owner_id`, identifying the authenticated player who created each clan.
- `community_teams` gains `owner_id`, identifying the authenticated player who created each team.

2. Data Cleanup
- Removes the original seeded showcase posts, clans, and teams so they are not shown as player content.
- Existing rows without an owner are not retained for these original seed records.

3. Security
- New rows default their owner to the current authenticated player.
- Authenticated users can read community content, create rows as themselves, and update or delete only their own rows.
- Anonymous access is removed from these community tables.

4. Important Notes
- This app already requires sign-in before the Community page is reachable.
- Public reading remains available to signed-in players; ownership controls creation and management.
*/

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid();
ALTER TABLE public.community_clans
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid();
ALTER TABLE public.community_teams
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid();

DELETE FROM public.community_posts
WHERE author_tag IN ('@Ghost_za', '@SniperQueen');
DELETE FROM public.community_clans
WHERE name IN ('Monarch Elites', 'ZA Snipers', 'Gold Diggers');
DELETE FROM public.community_teams
WHERE name IN ('Strike Squad Alpha', 'PUBG Predators');

ALTER TABLE public.community_posts ALTER COLUMN owner_id SET DEFAULT auth.uid();
ALTER TABLE public.community_clans ALTER COLUMN owner_id SET DEFAULT auth.uid();
ALTER TABLE public.community_teams ALTER COLUMN owner_id SET DEFAULT auth.uid();

DROP POLICY IF EXISTS "public_read_community_posts" ON public.community_posts;
DROP POLICY IF EXISTS "public_insert_community_posts" ON public.community_posts;
DROP POLICY IF EXISTS "public_update_community_posts" ON public.community_posts;
DROP POLICY IF EXISTS "public_delete_community_posts" ON public.community_posts;
CREATE POLICY "players_read_community_posts" ON public.community_posts FOR SELECT TO authenticated USING (true);
CREATE POLICY "players_insert_community_posts" ON public.community_posts FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "players_update_community_posts" ON public.community_posts FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "players_delete_community_posts" ON public.community_posts FOR DELETE TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "public_read_community_clans" ON public.community_clans;
DROP POLICY IF EXISTS "public_insert_community_clans" ON public.community_clans;
DROP POLICY IF EXISTS "public_update_community_clans" ON public.community_clans;
DROP POLICY IF EXISTS "public_delete_community_clans" ON public.community_clans;
CREATE POLICY "players_read_community_clans" ON public.community_clans FOR SELECT TO authenticated USING (true);
CREATE POLICY "players_insert_community_clans" ON public.community_clans FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "players_update_community_clans" ON public.community_clans FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "players_delete_community_clans" ON public.community_clans FOR DELETE TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "public_read_community_teams" ON public.community_teams;
DROP POLICY IF EXISTS "public_insert_community_teams" ON public.community_teams;
DROP POLICY IF EXISTS "public_update_community_teams" ON public.community_teams;
DROP POLICY IF EXISTS "public_delete_community_teams" ON public.community_teams;
CREATE POLICY "players_read_community_teams" ON public.community_teams FOR SELECT TO authenticated USING (true);
CREATE POLICY "players_insert_community_teams" ON public.community_teams FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "players_update_community_teams" ON public.community_teams FOR UPDATE TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "players_delete_community_teams" ON public.community_teams FOR DELETE TO authenticated USING (auth.uid() = owner_id);
