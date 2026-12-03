/*
# Allow anon + authenticated to read the logo_url setting

1. Security changes
- Adds a SELECT policy on `admin_settings` for the `anon` role so the
  login page (before sign-in) can read the `logo_url` setting.
- The existing `admin_settings_select_authenticated` policy already
  grants SELECT to `authenticated`; this adds the same for `anon`.
- Only SELECT is granted — writes still go through `admin_set_setting`
  (SECURITY DEFINER, owner/admin only).
- Grants SELECT on `admin_settings` to `anon` so the row is reachable
  through the Data API.
*/

GRANT SELECT ON admin_settings TO anon;

DROP POLICY IF EXISTS "admin_settings_select_anon" ON admin_settings;
CREATE POLICY "admin_settings_select_anon"
  ON admin_settings FOR SELECT
  TO anon
  USING (true);
