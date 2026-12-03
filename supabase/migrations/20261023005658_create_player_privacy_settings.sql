/*
# Create player search and privacy settings

1. New Tables
- `player_privacy_settings` stores the shared player privacy mode and four visibility/invite toggles.
2. Seed Data
- Adds the screenshot-inspired Public mode with K/D and earnings visible, friend requests enabled, and clan invites disabled.
3. Security
- Enables row-level security on the settings table.
- Grants the no-auth application public read and update access with separate policies for every operation.
4. Important Notes
- This app has no sign-in screen and uses one shared sample player settings record.
- All choices persist to Supabase when Save Settings is pressed.
*/

CREATE TABLE IF NOT EXISTS public.player_privacy_settings (
  id text PRIMARY KEY,
  privacy_mode text NOT NULL DEFAULT 'public' CHECK (privacy_mode IN ('public', 'friends', 'private')),
  show_kd boolean NOT NULL DEFAULT true,
  show_earnings boolean NOT NULL DEFAULT true,
  allow_friend_requests boolean NOT NULL DEFAULT true,
  allow_clan_invites boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.player_privacy_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_privacy_settings TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_player_privacy" ON public.player_privacy_settings;
CREATE POLICY "public_read_player_privacy" ON public.player_privacy_settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_player_privacy" ON public.player_privacy_settings;
CREATE POLICY "public_insert_player_privacy" ON public.player_privacy_settings FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_player_privacy" ON public.player_privacy_settings;
CREATE POLICY "public_update_player_privacy" ON public.player_privacy_settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_player_privacy" ON public.player_privacy_settings;
CREATE POLICY "public_delete_player_privacy" ON public.player_privacy_settings FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.player_privacy_settings (id, privacy_mode, show_kd, show_earnings, allow_friend_requests, allow_clan_invites)
VALUES ('global', 'public', true, true, true, false)
ON CONFLICT (id) DO NOTHING;