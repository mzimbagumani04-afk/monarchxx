/*
# Auto-create player_profiles on signup + seed players

1. Trigger
- When a new auth user is created, also create a matching player_profiles row
  using the auth user id as the profile id, so friend_requests.sender_id (auth.uid())
  aligns with player_profiles.id.
2. Seed data
- Adds several named players so Community search returns results for all users.
3. Backfill
- Inserts a player_profiles row for any existing auth user who does not yet have one,
  using display_name from app_profiles as the username.
*/

CREATE OR REPLACE FUNCTION public.create_player_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.player_profiles (id, username, level, tier, bio, matches, wins, kd_ratio, earnings)
  VALUES (
    NEW.id,
    COALESCE(split_part(NEW.email, '@', 1), 'Player'),
    1,
    'Unranked',
    '',
    0, 0, 0, 0
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_player_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_player_profile
  AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_player_profile();

REVOKE EXECUTE ON FUNCTION public.create_player_profile() FROM PUBLIC, anon, authenticated;

-- Backfill: create player_profiles for existing auth users who lack one
INSERT INTO public.player_profiles (id, username, level, tier, bio, matches, wins, kd_ratio, earnings)
SELECT
  u.id,
  COALESCE(ap.display_name, split_part(u.email, '@', 1), 'Player'),
  1, 'Unranked', '', 0, 0, 0, 0
FROM auth.users u
LEFT JOIN public.app_profiles ap ON ap.id = u.id
WHERE NOT EXISTS (SELECT 1 FROM public.player_profiles pp WHERE pp.id = u.id);

-- Seed additional players so search has a rich roster for every user
INSERT INTO public.player_profiles (id, username, level, tier, bio, matches, wins, kd_ratio, earnings)
SELECT * FROM (VALUES
  ('00000000-0000-0000-0000-000000000101'::uuid, 'Agent-NIGHT',  52, 'Diamond Tier',  'Night ops specialist', 210, 64, 4.18, 4200),
  ('00000000-0000-0000-0000-000000000102'::uuid, 'ShadowReaper', 38, 'Gold Tier',     'BR solo queue demon',   156, 31, 2.87, 2150),
  ('00000000-0000-0000-0000-000000000103'::uuid, 'ViperStrike',  44, 'Platinum Tier', 'Aggressive entry frag', 189, 42, 3.12, 3100),
  ('00000000-0000-0000-0000-000000000104'::uuid, 'NovaQueen',    29, 'Silver Tier',   'Support main • healer',  98, 15, 1.65,  620),
  ('00000000-0000-0000-0000-000000000105'::uuid, 'IronFist',     61, 'Diamond Tier',  'Tank • frontline anchor',274, 88, 3.91, 5800),
  ('00000000-0000-0000-0000-000000000106'::uuid, 'AggressorX',   33, 'Gold Tier',     'Rush B no stop',        142, 27, 2.31, 1480),
  ('00000000-0000-0000-0000-000000000107'::uuid, 'SilentBlade',  47, 'Platinum Tier', 'Sniper • long range',   178, 51, 3.44, 3300),
  ('00000000-0000-0000-0000-000000000108'::uuid, 'EmberWolf',    22, 'Bronze Tier',   'New player • grinding',  54,  6, 1.12,  120),
  ('00000000-0000-0000-0000-000000000109'::uuid, 'CrimsonArrow', 55, 'Diamond Tier',  'Marksman • top 500',    241, 79, 4.02, 5100),
  ('00000000-0000-0000-0000-000000000110'::uuid, 'FrostByte',    41, 'Gold Tier',     'Controller • zone lock',167, 36, 2.74, 2400),
  ('00000000-0000-0000-0000-000000000111'::uuid, 'AceHunter',    36, 'Gold Tier',     'Slayer • aggressive',   131, 24, 2.55, 1850),
  ('00000000-0000-0000-0000-000000000112'::uuid, 'PhantomGhost', 49, 'Platinum Tier', 'Stealth flanker',       195, 55, 3.28, 3700)
) AS t(id, username, level, tier, bio, matches, wins, kd_ratio, earnings)
WHERE NOT EXISTS (SELECT 1 FROM public.player_profiles pp WHERE pp.id = t.id);
