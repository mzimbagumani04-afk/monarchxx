/*
# App Button State Controls

## Purpose
Gives the admin the ability to toggle any button in the main app on or off.
When a button is switched off, tapping it shows a "Coming soon" message instead
of performing its normal action. The button stays visible. Changes take effect
live for all players via Supabase Realtime.

## 1. New Table
- `app_button_states`
  - `id` (uuid, primary key)
  - `button_key` (text, unique) — matches the `data-btn-key` attribute on the button element
  - `label` (text) — human-readable label shown in the admin panel
  - `page` (text) — which page the button belongs to (Home, Community, Wallet, Profile, Rewards, Live)
  - `is_enabled` (boolean, default true) — true = button works normally, false = shows "Coming soon"
  - `sort_order` (int) — display order in the admin panel
  - `created_at` (timestamptz)

## 2. Security
- RLS enabled on `app_button_states`.
- SELECT granted to `anon` + `authenticated` (all users can read button states).
- INSERT/UPDATE/DELETE granted to `authenticated` only.
- SELECT policy: anyone can read all rows (button states are public).
- INSERT/UPDATE/DELETE policies: only admins (via `is_app_admin()`) can modify.

## 3. Realtime
- Table added to `supabase_realtime` publication so the frontend gets live updates.

## 4. Seed Data
- Pre-populates buttons for Home, Community, Wallet, Profile, Rewards, and Live pages.
- All buttons start enabled (is_enabled = true).
*/
CREATE TABLE IF NOT EXISTS public.app_button_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  button_key text UNIQUE NOT NULL,
  label text NOT NULL,
  page text NOT NULL DEFAULT 'Home',
  is_enabled boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.app_button_states ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.app_button_states TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.app_button_states TO authenticated;

DROP POLICY IF EXISTS "read_button_states" ON public.app_button_states;
CREATE POLICY "read_button_states" ON public.app_button_states
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_button_states" ON public.app_button_states;
CREATE POLICY "admin_insert_button_states" ON public.app_button_states
  FOR INSERT TO authenticated WITH CHECK (is_app_admin());

DROP POLICY IF EXISTS "admin_update_button_states" ON public.app_button_states;
CREATE POLICY "admin_update_button_states" ON public.app_button_states
  FOR UPDATE TO authenticated USING (is_app_admin()) WITH CHECK (is_app_admin());

DROP POLICY IF EXISTS "admin_delete_button_states" ON public.app_button_states;
CREATE POLICY "admin_delete_button_states" ON public.app_button_states
  FOR DELETE TO authenticated USING (is_app_admin());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'app_button_states'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_button_states;
  END IF;
END $$;

ALTER TABLE public.app_button_states REPLICA IDENTITY FULL;

INSERT INTO public.app_button_states (button_key, label, page, is_enabled, sort_order) VALUES
  ('home:nav-community', 'Community (Bottom Nav)', 'Home', true, 1),
  ('home:nav-rewards', 'Rewards (Bottom Nav)', 'Home', true, 2),
  ('home:nav-live', 'Live (Bottom Nav)', 'Home', true, 3),
  ('home:nav-more', 'More (Bottom Nav)', 'Home', true, 4),
  ('home:search', 'Search Tournaments', 'Home', true, 10),
  ('home:game-codm', 'CODM Game Filter', 'Home', true, 20),
  ('home:game-free-fire', 'Free Fire Game Filter', 'Home', true, 21),
  ('home:game-pubg', 'PUBG Game Filter', 'Home', true, 22),
  ('home:game-delta-force', 'Delta Force Game Filter', 'Home', true, 23),
  ('home:game-chess', 'Chess Game Filter', 'Home', true, 24),
  ('home:join-tournament', 'Join Tournament', 'Home', true, 30),
  ('home:more-profile', 'More Menu: Profile', 'Home', true, 40),
  ('home:more-settings', 'More Menu: Settings', 'Home', true, 41),
  ('home:more-clan', 'More Menu: Create Clan', 'Home', true, 42),
  ('home:more-team', 'More Menu: Create Team', 'Home', true, 43),
  ('home:more-wallet', 'More Menu: Wallet', 'Home', true, 44),
  ('home:more-leaderboard', 'More Menu: Leaderboard', 'Home', true, 45),
  ('community:create-post', 'Create Post', 'Community', true, 100),
  ('community:directory', 'Clan/Team Directory', 'Community', true, 101),
  ('community:chats', 'Open Chats', 'Community', true, 102),
  ('community:notifications', 'Notifications', 'Community', true, 103),
  ('community:tournaments', 'Tournaments', 'Community', true, 104),
  ('wallet:deposit', 'Deposit', 'Wallet', true, 200),
  ('wallet:withdraw', 'Withdraw', 'Wallet', true, 201),
  ('profile:edit', 'Edit Profile', 'Profile', true, 300),
  ('profile:avatar', 'Change Avatar', 'Profile', true, 301),
  ('profile:clan', 'View Clan', 'Profile', true, 302),
  ('profile:team', 'View Team', 'Profile', true, 303),
  ('profile:wallet', 'Open Wallet', 'Profile', true, 304),
  ('profile:settings', 'Settings', 'Profile', true, 305),
  ('profile:rewards', 'Rewards', 'Profile', true, 306),
  ('rewards:claim', 'Claim Reward', 'Rewards', true, 400),
  ('rewards:wallet', 'Open Wallet', 'Rewards', true, 401),
  ('live:join', 'Join Tournament', 'Live Tournaments', true, 500),
  ('live:home', 'Home', 'Live Tournaments', true, 501),
  ('live:community', 'Community', 'Live Tournaments', true, 502)
ON CONFLICT (button_key) DO NOTHING;
