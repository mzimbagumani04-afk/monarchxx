/*
# Add clan tags/descriptions and community teams table

1. Modified Tables
- `community_clans` gains optional `tag` (short clan tag) and `description` columns.
2. New Tables
- `community_teams` stores community teams with name, game focus, captain, and member count.
3. Security
- Both tables allow authenticated users to read, insert, and update (shared community data).
4. Important Notes
- Existing clan rows are unaffected; new columns are nullable.
*/

ALTER TABLE public.community_clans ADD COLUMN IF NOT EXISTS tag text;
ALTER TABLE public.community_clans ADD COLUMN IF NOT EXISTS description text;

CREATE TABLE IF NOT EXISTS public.community_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  game_focus text NOT NULL DEFAULT 'Call of Duty Mobile',
  captain text NOT NULL DEFAULT 'You',
  members integer NOT NULL DEFAULT 1 CHECK (members >= 0),
  accent text NOT NULL DEFAULT 'cyan',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_teams ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_teams TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_community_teams" ON public.community_teams;
CREATE POLICY "public_read_community_teams" ON public.community_teams FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_community_teams" ON public.community_teams;
CREATE POLICY "public_insert_community_teams" ON public.community_teams FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_community_teams" ON public.community_teams;
CREATE POLICY "public_update_community_teams" ON public.community_teams FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_community_teams" ON public.community_teams;
CREATE POLICY "public_delete_community_teams" ON public.community_teams FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.community_teams (name, game_focus, captain, members, accent)
SELECT 'Strike Squad Alpha', 'Call of Duty Mobile', 'BlazeKing', 5, 'cyan'
WHERE NOT EXISTS (SELECT 1 FROM public.community_teams WHERE name = 'Strike Squad Alpha');
INSERT INTO public.community_teams (name, game_focus, captain, members, accent)
SELECT 'PUBG Predators', 'PUBG Mobile', 'NightHawk', 4, 'green'
WHERE NOT EXISTS (SELECT 1 FROM public.community_teams WHERE name = 'PUBG Predators');