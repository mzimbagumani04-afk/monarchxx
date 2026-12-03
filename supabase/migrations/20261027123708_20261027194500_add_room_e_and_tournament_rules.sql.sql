/*
# Add Room E to tournament room links

1. Modified Tables
- `homepage_tournaments.room_link_e` stores the fifth administrator-configured
  in-game room link. Existing room links A through D are unchanged.
2. Modified Functions
- `get_tournament_entrants_and_pairs` now maps automatic round-one pair letters
  A through E to room links A through E.
3. Security
- The existing table permissions and authenticated function access remain in
  place. No public access is added.
4. Important Notes
- Empty configured links remain empty; the player interface will show that a
  room has not been configured instead of inventing a link.
- Existing tournament entries, matches, and room links are preserved.
*/

ALTER TABLE public.homepage_tournaments ADD COLUMN IF NOT EXISTS room_link_e text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.get_tournament_entrants_and_pairs(p_tournament_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tournament_type text;
  v_names text[];
  v_count integer;
  v_bracket_size integer;
  v_rounds integer;
  v_r integer;
  v_p integer;
  v_matches_in_round integer;
  v_participant text;
  v_idx integer := 1;
  v_existing_count integer;
  v_pairs jsonb[];
  v_letter text;
  v_room_link text;
  v_row record;
  v_room_links text[];
BEGIN
  SELECT tournament_type INTO v_tournament_type FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF v_tournament_type IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Tournament not found', 'entrants', '[]'::jsonb, 'pairs', '[]'::jsonb);
  END IF;

  IF v_tournament_type = 'solo' THEN
    SELECT array_agg(pp.username ORDER BY pte.joined_at) INTO v_names
    FROM public.player_tournament_entries pte
    JOIN public.player_profiles pp ON pp.id = pte.user_id
    WHERE pte.tournament_id = p_tournament_id;
  ELSE
    SELECT array_agg(COALESCE(ct.name, cc.name) ORDER BY gte.created_at) INTO v_names
    FROM public.group_tournament_entries gte
    LEFT JOIN public.community_teams ct ON ct.id = gte.group_id AND gte.group_type = 'team'
    LEFT JOIN public.community_clans cc ON cc.id = gte.group_id AND gte.group_type = 'clan'
    WHERE gte.tournament_id = p_tournament_id;
  END IF;

  v_count := COALESCE(array_length(v_names, 1), 0);
  SELECT count(*) INTO v_existing_count FROM public.tournament_matches WHERE tournament_id = p_tournament_id;
  IF v_existing_count = 0 AND v_count >= 2 THEN
    v_names := array(SELECT unnest(v_names) ORDER BY random());
    v_bracket_size := 2;
    WHILE v_bracket_size < v_count AND v_bracket_size < 16 LOOP v_bracket_size := v_bracket_size * 2; END LOOP;
    v_rounds := 1;
    v_matches_in_round := v_bracket_size;
    WHILE v_matches_in_round > 1 LOOP v_matches_in_round := v_matches_in_round / 2; v_rounds := v_rounds + 1; END LOOP;
    FOR v_r IN 1..v_rounds LOOP
      v_matches_in_round := v_bracket_size / power(2, v_r - 1);
      v_matches_in_round := v_matches_in_round / 2;
      FOR v_p IN 1..v_matches_in_round LOOP
        IF v_r = 1 THEN
          v_participant := v_names[v_idx]; v_idx := v_idx + 1;
          INSERT INTO public.tournament_matches (tournament_id, round, position, participant_one, participant_two, status) VALUES (p_tournament_id, v_r, v_p, v_participant, NULL, 'pending');
          IF v_idx <= v_count THEN
            v_participant := v_names[v_idx]; v_idx := v_idx + 1;
            UPDATE public.tournament_matches SET participant_two = v_participant WHERE tournament_id = p_tournament_id AND round = v_r AND position = v_p;
          END IF;
          UPDATE public.tournament_matches SET winner = participant_one, status = 'completed' WHERE tournament_id = p_tournament_id AND round = v_r AND position = v_p AND participant_two IS NULL AND participant_one IS NOT NULL;
        ELSE
          INSERT INTO public.tournament_matches (tournament_id, round, position, participant_one, participant_two, status) VALUES (p_tournament_id, v_r, v_p, NULL, NULL, 'pending');
        END IF;
      END LOOP;
    END LOOP;
  END IF;

  SELECT array[room_link_a, room_link_b, room_link_c, room_link_d, room_link_e] INTO v_room_links FROM public.homepage_tournaments WHERE id = p_tournament_id;
  v_pairs := '{}'::jsonb[];
  v_idx := 0;
  FOR v_row IN SELECT position, participant_one, participant_two, status FROM public.tournament_matches WHERE tournament_id = p_tournament_id AND round = 1 ORDER BY position LOOP
    v_idx := v_idx + 1;
    v_letter := chr(64 + v_idx);
    v_room_link := CASE WHEN v_room_links IS NOT NULL AND v_idx <= array_length(v_room_links, 1) THEN COALESCE(v_room_links[v_idx], '') ELSE '' END;
    v_pairs := v_pairs || jsonb_build_object('bracket_letter', v_letter, 'position', v_row.position, 'participant_one', v_row.participant_one, 'participant_two', v_row.participant_two, 'status', v_row.status, 'room_link', v_room_link);
  END LOOP;

  RETURN jsonb_build_object('success', true, 'tournament_type', v_tournament_type, 'entrant_count', v_count, 'entrants', to_jsonb(v_names), 'pairs', to_jsonb(v_pairs));
END;
$$;
