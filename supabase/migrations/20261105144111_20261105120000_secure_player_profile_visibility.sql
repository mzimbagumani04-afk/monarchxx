/*
# Protect player IDs and expose safe public profiles

1. New Views
- `player_profiles_public` exposes only non-sensitive profile information for community browsing.
- It intentionally excludes `player_id`, `leader_code`, wallet values, currency, and other private fields.

2. Modified Tables
- `player_profiles` keeps full-row access for the profile owner and app administrators only.
- Existing public profile reads are replaced with an owner-or-admin policy.

3. Security
- Public profile browsing uses the safe view instead of the private table.
- Authenticated users can read the safe view but cannot use it to retrieve Player IDs or Leader IDs.
- Existing owner/admin write rules remain unchanged.

4. Important Notes
- The owner can still load their own private IDs from `player_profiles`.
- Administrators retain access through the existing admin policy.
- No player or profile data is deleted.
*/

DROP POLICY IF EXISTS "public_read_player_profiles" ON public.player_profiles;
DROP POLICY IF EXISTS "player_profiles_select_owner_or_admin" ON public.player_profiles;
CREATE POLICY "player_profiles_select_owner_or_admin"
  ON public.player_profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR is_app_admin());

CREATE OR REPLACE VIEW public.player_profiles_public AS
SELECT id, username, tier, avatar_url, matches, wins, kd_ratio, earnings, level
FROM public.player_profiles;

GRANT SELECT ON public.player_profiles_public TO authenticated;
REVOKE ALL ON public.player_profiles_public FROM anon;
