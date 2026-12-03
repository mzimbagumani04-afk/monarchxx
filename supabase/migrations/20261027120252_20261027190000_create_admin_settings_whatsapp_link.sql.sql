/*
# Create admin_settings table for WhatsApp help link

1. New Tables
- `admin_settings` — a single-row key/value config table for admin-controlled
  app-wide settings. The first setting stored is the WhatsApp help link shown
  to players via a Help icon next to notifications.
  Columns:
  - `key` (text, primary key) — setting name, e.g. 'whatsapp_help_link'
  - `value` (text, not null) — the setting value
  - `updated_at` (timestamptz, default now())
2. Security
- RLS enabled on `admin_settings`.
- `admin_settings_write` SECURITY DEFINER function lets only owner/admin roles
  upsert a setting. The actor is derived from auth.uid(), never a parameter.
- Players (authenticated) can SELECT so the Help icon can read the link.
- No anon access — players must be signed in.
3. Important Notes
- The WhatsApp link is stored as a plain URL string. The frontend opens it in a
  new tab. The admin can update it at any time from the Settings panel.
- Only one row per key (primary key constraint).
*/

CREATE TABLE IF NOT EXISTS admin_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE admin_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON admin_settings TO authenticated;

DROP POLICY IF EXISTS "admin_settings_select_authenticated" ON admin_settings;
CREATE POLICY "admin_settings_select_authenticated"
  ON admin_settings FOR SELECT
  TO authenticated
  USING (true);

CREATE OR REPLACE FUNCTION admin_set_setting(p_key text, p_value text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_profiles WHERE id = auth.uid() AND role IN ('owner', 'admin')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_key IS NULL OR btrim(p_key) = '' THEN
    RAISE EXCEPTION 'Setting key is required';
  END IF;
  IF p_value IS NULL THEN
    RAISE EXCEPTION 'Setting value is required';
  END IF;
  INSERT INTO admin_settings (key, value, updated_at)
  VALUES (p_key, p_value, now())
  ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value, updated_at = now();
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_set_setting(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_set_setting(text, text) TO authenticated;
