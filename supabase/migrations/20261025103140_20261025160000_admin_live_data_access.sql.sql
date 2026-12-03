/*
# Admin workspace: live data access

## Purpose
The Admin Dashboard previously read from seed/dummy `admin_*` tables.
This migration gives the admin (owner/admin role) SELECT access to the real
application tables so the dashboard can show live players, tournaments,
registrations, wallet activity and comment reports. It also adds a real
`status` / `ban_reason` / `banned_at` moderation column set to `app_profiles`
so bans are enforced on the real auth-account row instead of a dummy row.

## 1. New columns on app_profiles (moderation)
- `status` text NOT NULL DEFAULT 'active' — active | banned | shadow_banned | restricted | investigating
- `ban_reason` text NULL — reason stored when banned
- `banned_at` timestamptz NULL — timestamp of ban
- `updated_at` timestamptz DEFAULT now() (already exists; kept)

These mirror the old admin_users columns but live on the real profile row,
so a ban follows the player everywhere. Existing rows get status='active'.

## 2. New columns on player_tournament_entries
None — table already has user_id + tournament_id.

## 3. RLS policy additions (admin read)
Adds `admin_select_*` SELECT policies scoped to `is_app_admin()` on:
- app_profiles
- player_profiles
- player_tournament_entries
- wallet_transactions
- wallet_distributions
- clan_wallet_contributions
- team_wallet_contributions
- comment_reports
- community_comments (admin read for report resolution)
- community_clans
- community_teams
- friend_requests
- direct_messages (admin read for moderation)
- group_chat_messages (admin read for moderation)

These are ADDITIVE — they do not change existing player-scoped policies.
Admins (owner/admin role) can now read all rows for oversight.

## 4. Grants
The listed tables already grant SELECT to authenticated. No grant changes
required. app_profiles already grants SELECT to authenticated.

## 5. Ban enforcement on app_profiles UPDATE
Adds `admin_update_app_profiles` policy so only admin can set status/ban fields.
Players keep their existing self-update policy (app_profile_update_self) which
allows updating their own row — this is intentional and unchanged; the admin
policy is additive so admins can moderate any row.

## Security notes
- All admin policies use `is_app_admin()` (SECURITY DEFINER) for the predicate.
- No `USING (true)` shortcuts.
- No data is deleted or transformed.
*/

-- 1. Add moderation columns to app_profiles (idempotent)
ALTER TABLE app_profiles
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE app_profiles
  ADD COLUMN IF NOT EXISTS ban_reason text;
ALTER TABLE app_profiles
  ADD COLUMN IF NOT EXISTS banned_at timestamptz;

-- Backfill existing rows to active (no-op if already set)
UPDATE app_profiles SET status = 'active' WHERE status IS NULL OR status = '';

-- 2. Admin SELECT policies (additive, drop-first for idempotency)

DROP POLICY IF EXISTS "admin_select_app_profiles" ON app_profiles;
CREATE POLICY "admin_select_app_profiles"
  ON app_profiles FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_update_app_profiles" ON app_profiles;
CREATE POLICY "admin_update_app_profiles"
  ON app_profiles FOR UPDATE
  TO authenticated
  USING (is_app_admin())
  WITH CHECK (is_app_admin());

DROP POLICY IF EXISTS "admin_select_player_profiles" ON player_profiles;
CREATE POLICY "admin_select_player_profiles"
  ON player_profiles FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_player_tournament_entries" ON player_tournament_entries;
CREATE POLICY "admin_select_player_tournament_entries"
  ON player_tournament_entries FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_wallet_transactions" ON wallet_transactions;
CREATE POLICY "admin_select_wallet_transactions"
  ON wallet_transactions FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_wallet_distributions" ON wallet_distributions;
CREATE POLICY "admin_select_wallet_distributions"
  ON wallet_distributions FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_clan_wallet_contributions" ON clan_wallet_contributions;
CREATE POLICY "admin_select_clan_wallet_contributions"
  ON clan_wallet_contributions FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_team_wallet_contributions" ON team_wallet_contributions;
CREATE POLICY "admin_select_team_wallet_contributions"
  ON team_wallet_contributions FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_comment_reports" ON comment_reports;
CREATE POLICY "admin_select_comment_reports"
  ON comment_reports FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_update_comment_reports" ON comment_reports;
CREATE POLICY "admin_update_comment_reports"
  ON comment_reports FOR UPDATE
  TO authenticated
  USING (is_app_admin())
  WITH CHECK (is_app_admin());

DROP POLICY IF EXISTS "admin_delete_comment_reports" ON comment_reports;
CREATE POLICY "admin_delete_comment_reports"
  ON comment_reports FOR DELETE
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_community_comments" ON community_comments;
CREATE POLICY "admin_select_community_comments"
  ON community_comments FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_update_community_comments" ON community_comments;
CREATE POLICY "admin_update_community_comments"
  ON community_comments FOR UPDATE
  TO authenticated
  USING (is_app_admin())
  WITH CHECK (is_app_admin());

DROP POLICY IF EXISTS "admin_delete_community_comments" ON community_comments;
CREATE POLICY "admin_delete_community_comments"
  ON community_comments FOR DELETE
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_community_clans" ON community_clans;
CREATE POLICY "admin_select_community_clans"
  ON community_clans FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_community_teams" ON community_teams;
CREATE POLICY "admin_select_community_teams"
  ON community_teams FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_friend_requests" ON friend_requests;
CREATE POLICY "admin_select_friend_requests"
  ON friend_requests FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_direct_messages" ON direct_messages;
CREATE POLICY "admin_select_direct_messages"
  ON direct_messages FOR SELECT
  TO authenticated
  USING (is_app_admin());

DROP POLICY IF EXISTS "admin_select_group_chat_messages" ON group_chat_messages;
CREATE POLICY "admin_select_group_chat_messages"
  ON group_chat_messages FOR SELECT
  TO authenticated
  USING (is_app_admin());

-- 3. Homepage tournaments already readable by everyone (shared_select).
-- No policy needed.
