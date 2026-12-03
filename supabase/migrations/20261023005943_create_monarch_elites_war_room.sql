/*
# Create Monarch Elites Clan War Room data

1. New Tables
- `clan_members` stores public clan member names, roles, online status, and last activity.
- `clan_wars` stores live clan opponents, maps, scores, time remaining, and battle accent.
2. Seed Data
- Adds Alex_Leader, Jordan_Co, NovaElite, and ShadowWolf.
- Adds live wars against PHANTOM SQUAD and NIGHT RAIDERS with the supplied scores and maps.
3. Security
- Enables row-level security on both public tables.
- Grants the no-auth application public CRUD access with separate policies for every operation.
4. Important Notes
- This is a shared sample clan experience without a sign-in screen.
- Joining a battle and starting a war update the shared war records so the interface remains consistent after reloads.
*/

CREATE TABLE IF NOT EXISTS public.clan_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  role text NOT NULL,
  is_online boolean NOT NULL DEFAULT true,
  last_seen text,
  accent text NOT NULL DEFAULT 'purple',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clan_wars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opponent text NOT NULL,
  map_name text NOT NULL,
  score_for integer NOT NULL DEFAULT 0 CHECK (score_for >= 0),
  score_against integer NOT NULL DEFAULT 0 CHECK (score_against >= 0),
  time_left text NOT NULL,
  is_live boolean NOT NULL DEFAULT true,
  joined boolean NOT NULL DEFAULT false,
  accent text NOT NULL DEFAULT 'cyan',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.clan_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clan_wars ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_members TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_wars TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_clan_members" ON public.clan_members;
CREATE POLICY "public_read_clan_members" ON public.clan_members FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_clan_members" ON public.clan_members;
CREATE POLICY "public_insert_clan_members" ON public.clan_members FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_clan_members" ON public.clan_members;
CREATE POLICY "public_update_clan_members" ON public.clan_members FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_clan_members" ON public.clan_members;
CREATE POLICY "public_delete_clan_members" ON public.clan_members FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_clan_wars" ON public.clan_wars;
CREATE POLICY "public_read_clan_wars" ON public.clan_wars FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_clan_wars" ON public.clan_wars;
CREATE POLICY "public_insert_clan_wars" ON public.clan_wars FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_clan_wars" ON public.clan_wars;
CREATE POLICY "public_update_clan_wars" ON public.clan_wars FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_clan_wars" ON public.clan_wars;
CREATE POLICY "public_delete_clan_wars" ON public.clan_wars FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.clan_members (username, role, is_online, last_seen, accent)
SELECT seed.username, seed.role, seed.is_online, seed.last_seen, seed.accent
FROM (VALUES
  ('Alex_Leader', 'Leader', true, NULL, 'gold'),
  ('Jordan_Co', 'Co-Leader', true, NULL, 'purple'),
  ('NovaElite', 'Elite', true, NULL, 'cyan'),
  ('ShadowWolf', 'Member', false, '12m ago', 'gray')
) AS seed(username, role, is_online, last_seen, accent)
WHERE NOT EXISTS (SELECT 1 FROM public.clan_members WHERE clan_members.username = seed.username);

INSERT INTO public.clan_wars (opponent, map_name, score_for, score_against, time_left, accent)
SELECT 'PHANTOM SQUAD', 'Urban Strike', 1420, 1180, '18:42', 'cyan'
WHERE NOT EXISTS (SELECT 1 FROM public.clan_wars WHERE opponent = 'PHANTOM SQUAD');
INSERT INTO public.clan_wars (opponent, map_name, score_for, score_against, time_left, accent)
SELECT 'NIGHT RAIDERS', 'Desert Outpost', 980, 1045, '06:12', 'purple'
WHERE NOT EXISTS (SELECT 1 FROM public.clan_wars WHERE opponent = 'NIGHT RAIDERS');