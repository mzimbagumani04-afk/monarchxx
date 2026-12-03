/*
# Create player notification settings

1. New Tables
- `player_notification_settings`
- `id` (uuid, primary key and authenticated player owner)
- `tournament_alerts` (boolean, tournament reminders and match updates)
- `wallet_alerts` (boolean, entry fees, payouts, and wallet activity)
- `social_alerts` (boolean, likes, comments, friend requests, and messages)
- `created_at` and `updated_at` timestamps

2. Security
- Enables row-level security.
- Grants authenticated players access only to their own settings row.
- Uses four separate owner-scoped policies for reading, creating, updating, and deleting settings.

3. Important Notes
- A settings row is created on first save, so existing players are not changed automatically.
- Defaults keep all three alert categories enabled for a new player.
*/

CREATE TABLE IF NOT EXISTS public.player_notification_settings (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tournament_alerts boolean NOT NULL DEFAULT true,
  wallet_alerts boolean NOT NULL DEFAULT true,
  social_alerts boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.player_notification_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_notification_settings TO authenticated;

DROP POLICY IF EXISTS "select_own_notification_settings" ON public.player_notification_settings;
CREATE POLICY "select_own_notification_settings"
  ON public.player_notification_settings FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "insert_own_notification_settings" ON public.player_notification_settings;
CREATE POLICY "insert_own_notification_settings"
  ON public.player_notification_settings FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "update_own_notification_settings" ON public.player_notification_settings;
CREATE POLICY "update_own_notification_settings"
  ON public.player_notification_settings FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "delete_own_notification_settings" ON public.player_notification_settings;
CREATE POLICY "delete_own_notification_settings"
  ON public.player_notification_settings FOR DELETE
  TO authenticated
  USING (auth.uid() = id);
