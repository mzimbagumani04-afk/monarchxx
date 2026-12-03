/*
# Clan/team tournament mate IDs

1. Changes to existing tables
- `homepage_tournaments.required_mates`: how many mate Player IDs the leader must enter besides themselves (0 to 5). Solo tournaments and tournaments without a requirement stay at 0.
- The Battle Royale team tournament (`codm-br`) is set to 3 mates (a squad of 4). Admins can change this value later.

2. New table
- `tournament_entry_mates`: one row per mate for a clan or team entry in a tournament. Stores the leader, the group, the mate Player ID, the mate's account (when found), and a status (`pending` until the mate is in the arena, `joined` afterwards).

3. New function
- `save_tournament_mates`: the leader submits the exact number of mate Player IDs. It checks that the caller owns the clan or team, that the count matches the tournament, that the leader is not listed as a mate, that every Player ID exists, and that no mate is already entered in this tournament with another group. It then replaces the pending mates for that group.

4. Security
- Row level security is enabled on `tournament_entry_mates`. Signed-in users can read only the rows where they are the leader.
- No direct insert, update or delete is granted. Writes go through `save_tournament_mates` only.
- The function is callable by signed-in users only (revoked from PUBLIC and anon).

5. Notes
- Existing rows are not changed or removed.
- Re-running this migration is safe: columns, tables, indexes, policies and grants are created only if missing.
*/

ALTER TABLE homepage_tournaments
  ADD COLUMN IF NOT EXISTS required_mates integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'homepage_tournaments_required_mates_range'
  ) THEN
    ALTER TABLE homepage_tournaments
      ADD CONSTRAINT homepage_tournaments_required_mates_range CHECK (required_mates BETWEEN 0 AND 5);
  END IF;
END $$;

UPDATE homepage_tournaments SET required_mates = 3 WHERE id = 'codm-br' AND required_mates = 0;

CREATE TABLE IF NOT EXISTS tournament_entry_mates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id text NOT NULL REFERENCES homepage_tournaments(id) ON DELETE CASCADE,
  group_type text NOT NULL CHECK (group_type IN ('clan', 'team')),
  group_id uuid NOT NULL,
  leader_user_id uuid NOT NULL,
  player_id text NOT NULL,
  user_id uuid,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'joined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, group_id, player_id)
);

CREATE INDEX IF NOT EXISTS tournament_entry_mates_player_idx ON tournament_entry_mates (tournament_id, player_id);
CREATE INDEX IF NOT EXISTS tournament_entry_mates_leader_idx ON tournament_entry_mates (leader_user_id);

ALTER TABLE tournament_entry_mates ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON tournament_entry_mates TO authenticated;

DROP POLICY IF EXISTS "select_own_entry_mates" ON tournament_entry_mates;
CREATE POLICY "select_own_entry_mates" ON tournament_entry_mates FOR SELECT
  TO authenticated USING (leader_user_id = auth.uid());

CREATE OR REPLACE FUNCTION save_tournament_mates(
  p_tournament_id text,
  p_group_type text,
  p_group_id uuid,
  p_player_ids text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_required integer;
  v_owner uuid;
  v_leader_player text;
  v_ids text[];
  v_count integer;
  v_found integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Please sign in to continue.');
  END IF;

  SELECT required_mates INTO v_required FROM homepage_tournaments WHERE id = p_tournament_id;
  IF NOT FOUND OR COALESCE(v_required, 0) = 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament does not need mate IDs.');
  END IF;

  IF p_group_type = 'clan' THEN
    SELECT owner_id INTO v_owner FROM community_clans WHERE id = p_group_id;
  ELSIF p_group_type = 'team' THEN
    SELECT owner_id INTO v_owner FROM community_teams WHERE id = p_group_id;
  ELSE
    RETURN jsonb_build_object('success', false, 'message', 'Unknown group type.');
  END IF;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'message', 'Only the Clan or Team leader can add mates.');
  END IF;

  SELECT array_agg(DISTINCT upper(btrim(x))) INTO v_ids
  FROM unnest(COALESCE(p_player_ids, ARRAY[]::text[])) AS x
  WHERE btrim(x) <> '';

  v_count := COALESCE(array_length(v_ids, 1), 0);
  IF v_count <> v_required THEN
    RETURN jsonb_build_object('success', false, 'message', format('Enter exactly %s mate Player ID(s).', v_required));
  END IF;

  SELECT upper(player_id) INTO v_leader_player FROM player_profiles WHERE id = v_uid;
  IF v_leader_player = ANY(v_ids) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Your own Player ID cannot be added as a mate.');
  END IF;

  SELECT count(*) INTO v_found FROM player_profiles WHERE upper(player_id) = ANY(v_ids);
  IF v_found <> v_count THEN
    RETURN jsonb_build_object('success', false, 'message', 'One or more mate Player IDs could not be found.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM tournament_entry_mates
    WHERE tournament_id = p_tournament_id
      AND group_id <> p_group_id
      AND player_id = ANY(v_ids)
  ) THEN
    RETURN jsonb_build_object('success', false, 'message', 'One of these players is already entered in this tournament with another team.');
  END IF;

  DELETE FROM tournament_entry_mates
  WHERE tournament_id = p_tournament_id
    AND group_id = p_group_id
    AND status = 'pending'
    AND NOT (player_id = ANY(v_ids));

  INSERT INTO tournament_entry_mates (tournament_id, group_type, group_id, leader_user_id, player_id, user_id)
  SELECT p_tournament_id, p_group_type, p_group_id, v_uid, upper(pp.player_id), pp.id
  FROM player_profiles pp
  WHERE upper(pp.player_id) = ANY(v_ids)
  ON CONFLICT (tournament_id, group_id, player_id) DO NOTHING;

  RETURN jsonb_build_object('success', true, 'message', 'Mates saved.', 'count', v_count);
END;
$$;

REVOKE EXECUTE ON FUNCTION save_tournament_mates(text, text, uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION save_tournament_mates(text, text, uuid, text[]) TO authenticated;
