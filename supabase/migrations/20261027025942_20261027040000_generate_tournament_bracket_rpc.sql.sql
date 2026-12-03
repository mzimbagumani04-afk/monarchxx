/*
# Generate tournament bracket from real entrants

1. New Functions
- `generate_tournament_bracket(p_tournament_id text)` — SECURITY DEFINER
  function that reads all real entrants for a tournament and seeds the
  elimination bracket in `tournament_matches`.
  - For solo tournaments: reads `player_tournament_entries` joined to
    `player_profiles` for the player username.
  - For team tournaments: reads `group_tournament_entries` joined to
    `community_teams` and `community_clans` for the group name.
  - Pads to the next power of two (2, 4, 8, 16) with byes (NULL participants).
  - Creates all rounds from round 1 up to the final.
  - Seeds round 1 participants into matches by position; later rounds are
    created empty (participants NULL) so winners advance into them.
  - Idempotent: if matches already exist for the tournament, returns without
    duplicating. If no entrants, raises a clear error.
  - Returns the count of seeded matches.

2. Security
- SECURITY DEFINER, admin-only via `is_app_admin()`.
- Revokes PUBLIC/anon execute, grants authenticated.

3. Important Notes
- Only real entrants appear in the bracket — no dummy names.
- Works for solo (player names) and team (clan/team names) tournaments.
- Up to 16 entrants supported (Round of 16 → Quarterfinals → Semifinals → Finals).
- The existing `set_tournament_match_result` + `updateMatch` advance logic
  fills in subsequent rounds automatically.
*/

CREATE OR REPLACE FUNCTION public.generate_tournament_bracket(p_tournament_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament_type text;
  v_count integer;
  v_bracket_size integer;
  v_rounds integer;
  v_r integer;
  v_p integer;
  v_matches_in_round integer;
  v_participant text;
  v_names text[];
  v_idx integer := 1;
  v_existing_count integer;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT tournament_type INTO v_tournament_type FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF v_tournament_type IS NULL THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  -- Already has a bracket?
  SELECT count(*) INTO v_existing_count FROM public.tournament_matches WHERE tournament_id = p_tournament_id;
  IF v_existing_count > 0 THEN
    RETURN jsonb_build_object('success', true, 'matches', v_existing_count, 'message', 'Bracket already exists');
  END IF;

  -- Collect real entrant names
  IF v_tournament_type = 'solo' THEN
    SELECT array_agg(pp.username ORDER BY pte.joined_at)
      INTO v_names
      FROM public.player_tournament_entries pte
      JOIN public.player_profiles pp ON pp.id = pte.user_id
      WHERE pte.tournament_id = p_tournament_id;
  ELSE
    SELECT array_agg(COALESCE(ct.name, cc.name) ORDER BY gte.created_at)
      INTO v_names
      FROM public.group_tournament_entries gte
      LEFT JOIN public.community_teams ct ON ct.id = gte.group_id AND gte.group_type = 'team'
      LEFT JOIN public.community_clans cc ON cc.id = gte.group_id AND gte.group_type = 'clan'
      WHERE gte.tournament_id = p_tournament_id;
  END IF;

  v_count := COALESCE(array_length(v_names, 1), 0);
  IF v_count < 2 THEN
    RETURN jsonb_build_object('success', false, 'message', 'At least 2 entrants are required to build a bracket');
  END IF;

  -- Determine bracket size (next power of 2, max 16)
  v_bracket_size := 2;
  WHILE v_bracket_size < v_count AND v_bracket_size < 16 LOOP
    v_bracket_size := v_bracket_size * 2;
  END LOOP;

  -- Number of rounds: log2(bracket_size)
  v_rounds := 1;
  v_matches_in_round := v_bracket_size;
  WHILE v_matches_in_round > 1 LOOP
    v_matches_in_round := v_matches_in_round / 2;
    v_rounds := v_rounds + 1;
  END LOOP;

  -- Create all rounds (round 1 = first, up to round v_rounds = final)
  FOR v_r IN 1..v_rounds LOOP
    v_matches_in_round := v_bracket_size / power(2, v_r - 1);
    v_matches_in_round := v_matches_in_round / 2; -- matches in this round

    FOR v_p IN 1..v_matches_in_round LOOP
      IF v_r = 1 THEN
        -- Seed round 1 with real entrant names; NULL for byes
        v_participant := v_names[v_idx];
        v_idx := v_idx + 1;
        INSERT INTO public.tournament_matches (tournament_id, round, position, participant_one, participant_two, status)
        VALUES (p_tournament_id, v_r, v_p, v_participant, NULL, 'pending');

        -- If there's a second slot in this match, fill it
        IF v_idx <= v_count THEN
          v_participant := v_names[v_idx];
          v_idx := v_idx + 1;
          UPDATE public.tournament_matches SET participant_two = v_participant
          WHERE tournament_id = p_tournament_id AND round = v_r AND position = v_p;
        END IF;

        -- Auto-win for bye matches (only one participant)
        UPDATE public.tournament_matches
        SET winner = participant_one, status = 'completed'
        WHERE tournament_id = p_tournament_id AND round = v_r AND position = v_p
          AND participant_two IS NULL AND participant_one IS NOT NULL;
      ELSE
        -- Later rounds: empty, will be filled by advance logic
        INSERT INTO public.tournament_matches (tournament_id, round, position, participant_one, participant_two, status)
        VALUES (p_tournament_id, v_r, v_p, NULL, NULL, 'pending');
      END IF;
    END LOOP;
  END LOOP;

  SELECT count(*) INTO v_count FROM public.tournament_matches WHERE tournament_id = p_tournament_id;
  RETURN jsonb_build_object('success', true, 'matches', v_count, 'message', 'Bracket generated');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_tournament_bracket(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_tournament_bracket(text) TO authenticated;