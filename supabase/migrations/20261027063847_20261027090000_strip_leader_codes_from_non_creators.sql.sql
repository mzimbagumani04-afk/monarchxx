/*
# Restrict Leader IDs to clan/team creators only

## Purpose
The Leader ID (leader_code on player_profiles, format M#####B) was previously
assigned to every player automatically. Going forward it must ONLY exist for
players who have created a clan or a team. This migration:

1. Clears leader_code for every player_profiles row whose id does NOT appear
   as owner_id on community_clans or community_teams.
2. Leaves leader_code intact for actual clan/team creators.
3. Adds a trigger that nulls leader_code if a creator disbands their last
   clan/team (no remaining ownership), keeping the rule enforced going forward.

## Tables affected
- player_profiles.leader_code (text) — cleared for non-creators.

## Security
No RLS or grant changes. leader_code is read by existing authenticated
SELECT policies on player_profiles.
*/

-- 1. Strip leader_code from players who have never created a clan or team.
UPDATE player_profiles p
SET leader_code = NULL
WHERE leader_code IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM community_clans c WHERE c.owner_id = p.id
  )
  AND NOT EXISTS (
    SELECT 1 FROM community_teams t WHERE t.owner_id = p.id
  );

-- 2. Function + trigger: when a clan or team is deleted, null the leader_code
--    of the former owner if they no longer own any clan or team.
CREATE OR REPLACE FUNCTION revoke_leader_code_if_no_groups()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Only fires AFTER DELETE on community_clans or community_teams.
  -- OLD.owner_id is the user who owned the deleted group.
  IF NOT EXISTS (SELECT 1 FROM community_clans c WHERE c.owner_id = OLD.owner_id)
     AND NOT EXISTS (SELECT 1 FROM community_teams t WHERE t.owner_id = OLD.owner_id)
  THEN
    UPDATE player_profiles SET leader_code = NULL WHERE id = OLD.owner_id;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS clan_delete_revoke_leader ON community_clans;
CREATE TRIGGER clan_delete_revoke_leader
  AFTER DELETE ON community_clans
  FOR EACH ROW
  EXECUTE FUNCTION revoke_leader_code_if_no_groups();

DROP TRIGGER IF EXISTS team_delete_revoke_leader ON community_teams;
CREATE TRIGGER team_delete_revoke_leader
  AFTER DELETE ON community_teams
  FOR EACH ROW
  EXECUTE FUNCTION revoke_leader_code_if_no_groups();
