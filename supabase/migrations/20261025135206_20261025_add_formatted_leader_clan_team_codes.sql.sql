/*
# Add formatted Leader, Clan, and Team ID codes

1. New Columns
- player_profiles.leader_code (text, unique) — format: M + 5 digits + B (e.g. M56876B)
- community_clans.clan_code (text, unique) — format: B + 6 digits + M (e.g. B983568M)
- community_teams.team_code (text, unique) — format: B + 6 digits + M (e.g. B983568M)
2. Backfill
- Every existing player_profiles row receives a unique leader_code
- Every existing community_clans row receives a unique clan_code
- Every existing community_teams row receives a unique team_code
3. Security
- Columns are covered by existing table-level RLS policies and grants
- No new policies needed — columns inherit the table's existing access rules
*/

-- Add columns
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS leader_code text;
ALTER TABLE community_clans ADD COLUMN IF NOT EXISTS clan_code text;
ALTER TABLE community_teams ADD COLUMN IF NOT EXISTS team_code text;

-- Backfill player_profiles.leader_code
DO $$
DECLARE
  rec RECORD;
  new_code text;
  attempt int;
BEGIN
  FOR rec IN SELECT id FROM player_profiles WHERE leader_code IS NULL LOOP
    attempt := 0;
    LOOP
      new_code := 'M' || lpad(floor(random() * 100000)::text, 5, '0') || 'B';
      IF NOT EXISTS (SELECT 1 FROM player_profiles WHERE leader_code = new_code) THEN
        UPDATE player_profiles SET leader_code = new_code WHERE id = rec.id;
        EXIT;
      END IF;
      attempt := attempt + 1;
      IF attempt > 50 THEN EXIT; END IF;
    END LOOP;
  END LOOP;
END $$;

-- Backfill community_clans.clan_code
DO $$
DECLARE
  rec RECORD;
  new_code text;
  attempt int;
BEGIN
  FOR rec IN SELECT id FROM community_clans WHERE clan_code IS NULL LOOP
    attempt := 0;
    LOOP
      new_code := 'B' || lpad(floor(random() * 1000000)::text, 6, '0') || 'M';
      IF NOT EXISTS (SELECT 1 FROM community_clans WHERE clan_code = new_code) THEN
        UPDATE community_clans SET clan_code = new_code WHERE id = rec.id;
        EXIT;
      END IF;
      attempt := attempt + 1;
      IF attempt > 50 THEN EXIT; END IF;
    END LOOP;
  END LOOP;
END $$;

-- Backfill community_teams.team_code
DO $$
DECLARE
  rec RECORD;
  new_code text;
  attempt int;
BEGIN
  FOR rec IN SELECT id FROM community_teams WHERE team_code IS NULL LOOP
    attempt := 0;
    LOOP
      new_code := 'B' || lpad(floor(random() * 1000000)::text, 6, '0') || 'M';
      IF NOT EXISTS (SELECT 1 FROM community_teams WHERE team_code = new_code) THEN
        UPDATE community_teams SET team_code = new_code WHERE id = rec.id;
        EXIT;
      END IF;
      attempt := attempt + 1;
      IF attempt > 50 THEN EXIT; END IF;
    END LOOP;
  END LOOP;
END $$;

-- Enforce uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS player_profiles_leader_code_key ON player_profiles (leader_code) WHERE leader_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS community_clans_clan_code_key ON community_clans (clan_code) WHERE clan_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS community_teams_team_code_key ON community_teams (team_code) WHERE team_code IS NOT NULL;
