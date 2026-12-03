/*
# Create Elite Soldier profile data

1. New Tables
- `player_profiles` stores the shared profile identity, tier, bio, avatar, and four displayed stats.
- `profile_activity` stores recent activity rows shown on the profile page.
2. Seed Data
- Adds PhoenixZA with Level 47, Gold Tier, 124 matches, 18 wins, 3.42 K/D, and R1,850 earnings.
- Adds the Won PUBG and Joined CODM BR activity entries.
3. Security
- Enables row-level security on both public tables.
- Grants the no-auth application public CRUD access with separate policies for every operation.
4. Important Notes
- This application has no sign-in screen and uses a shared public profile for the supplied sample experience.
- Profile edits and stat changes persist through Supabase.
*/

CREATE TABLE IF NOT EXISTS public.player_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  level integer NOT NULL DEFAULT 1 CHECK (level >= 1),
  tier text NOT NULL DEFAULT 'Bronze Tier',
  bio text NOT NULL DEFAULT '',
  matches integer NOT NULL DEFAULT 0 CHECK (matches >= 0),
  wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
  kd_ratio numeric(5,2) NOT NULL DEFAULT 0 CHECK (kd_ratio >= 0),
  earnings numeric(12,2) NOT NULL DEFAULT 0 CHECK (earnings >= 0),
  avatar_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profile_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  amount text,
  occurred_at text NOT NULL,
  accent text NOT NULL DEFAULT 'gold',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.player_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_activity ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_profiles TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_activity TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_player_profiles" ON public.player_profiles;
CREATE POLICY "public_read_player_profiles" ON public.player_profiles FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_player_profiles" ON public.player_profiles;
CREATE POLICY "public_insert_player_profiles" ON public.player_profiles FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_player_profiles" ON public.player_profiles;
CREATE POLICY "public_update_player_profiles" ON public.player_profiles FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_player_profiles" ON public.player_profiles;
CREATE POLICY "public_delete_player_profiles" ON public.player_profiles FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_profile_activity" ON public.profile_activity;
CREATE POLICY "public_read_profile_activity" ON public.profile_activity FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_profile_activity" ON public.profile_activity;
CREATE POLICY "public_insert_profile_activity" ON public.profile_activity FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_profile_activity" ON public.profile_activity;
CREATE POLICY "public_update_profile_activity" ON public.profile_activity FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_profile_activity" ON public.profile_activity;
CREATE POLICY "public_delete_profile_activity" ON public.profile_activity FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.player_profiles (id, username, level, tier, bio, matches, wins, kd_ratio, earnings)
SELECT '00000000-0000-0000-0000-000000000047'::uuid, 'PhoenixZA', 47, 'Gold Tier', 'CODM MP main • 3x champ', 124, 18, 3.42, 1850
WHERE NOT EXISTS (SELECT 1 FROM public.player_profiles WHERE username = 'PhoenixZA');

INSERT INTO public.profile_activity (profile_id, title, amount, occurred_at, accent)
SELECT '00000000-0000-0000-0000-000000000047'::uuid, 'Won PUBG', 'R400', '2h ago', 'gold'
WHERE NOT EXISTS (SELECT 1 FROM public.profile_activity WHERE title = 'Won PUBG');
INSERT INTO public.profile_activity (profile_id, title, amount, occurred_at, accent)
SELECT '00000000-0000-0000-0000-000000000047'::uuid, 'Joined CODM BR', NULL, '1d ago', 'purple'
WHERE NOT EXISTS (SELECT 1 FROM public.profile_activity WHERE title = 'Joined CODM BR');