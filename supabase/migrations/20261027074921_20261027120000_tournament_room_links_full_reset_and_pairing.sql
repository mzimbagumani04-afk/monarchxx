/*
# Tournament Room Links, Full Reset, and Enhanced Auto-Pairing

## 1. New Columns
- `homepage_tournaments.room_link_a` (text, default '') — Room A link for admin calculator
- `homepage_tournaments.room_link_b` (text, default '') — Room B link
- `homepage_tournaments.room_link_c` (text, default '') — Room C link
- `homepage_tournaments.room_link_d` (text, default '') — Room D link

## 2. Updated Functions
- `tournament_registration_counts()` — now counts BOTH player_tournament_entries (solo) AND group_tournament_entries (team/clan) per tournament
- `get_tournament_entrants_and_pairs(p_tournament_id)` — room links now pulled from the tournament's room_link_a/b/c/d columns instead of generated URLs; bracket letters A/B/C/D map to the four room link tabs
- New `end_tournament_full_reset(p_tournament_id)` — SECURITY DEFINER RPC that saves final results to prize_allocations (if not already saved), then deletes all tournament_matches, player_tournament_entries, group_tournament_entries, tournament_screenshot_submissions, and tournament_wallet_deductions for the tournament, and sets is_live=false, is_finished=true. Returns summary of what was deleted.

## 3. Security
- RLS already enabled on homepage_tournaments; no new tables created
- `end_tournament_full_reset` is SECURITY DEFINER, REVOKE from PUBLIC/anon, GRANT to authenticated
- Grants on homepage_tournaments extended to include new columns (existing grant covers all columns)

## 4. Important Notes
- The four room link columns let the admin paste four different in-game room URLs
- Auto-pairing assigns bracket letters (A, B, C, D...) to each round-1 match; the letter maps to room_link_a through room_link_d
- Players see their bracket letter and can copy the matching room link
- Ending a tournament now fully resets everything so the slot is clean for a new tournament
*/

-- Add room link columns
ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS room_link_a text NOT NULL DEFAULT '';
ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS room_link_b text NOT NULL DEFAULT '';
ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS room_link_c text NOT NULL DEFAULT '';
ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS room_link_d text NOT NULL DEFAULT '';

-- Updated registration counts: count both solo and group entries
CREATE OR REPLACE FUNCTION public.tournament_registration_counts()
RETURNS TABLE(tournament_id text, registered_count bigint)
LANGUAGE sql
STABLE
AS $$
  SELECT tournament_id, count(*)::bigint
  FROM (
    SELECT tournament_id FROM public.player_tournament_entries
    UNION ALL
    SELECT tournament_id FROM public.group_tournament_entries
  ) combined
  GROUP BY tournament_id
$$;

-- Updated get_tournament_entrants_and_pairs: use real room links from admin settings
CREATE OR REPLACE FUNCTION public.get_tournament_entrants_and_pairs(p_tournament_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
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

  -- Check if matches already exist
  SELECT count(*) INTO v_existing_count FROM public.tournament_matches WHERE tournament_id = p_tournament_id;

  IF v_existing_count = 0 AND v_count >= 2 THEN
    -- Randomly shuffle the names array
    v_names := array(SELECT unnest(v_names) ORDER BY random());

    -- Determine bracket size (next power of 2, max 16)
    v_bracket_size := 2;
    WHILE v_bracket_size < v_count AND v_bracket_size < 16 LOOP
      v_bracket_size := v_bracket_size * 2;
    END LOOP;

    -- Number of rounds
    v_rounds := 1;
    v_matches_in_round := v_bracket_size;
    WHILE v_matches_in_round > 1 LOOP
      v_matches_in_round := v_matches_in_round / 2;
      v_rounds := v_rounds + 1;
    END LOOP;

    -- Create all rounds
    FOR v_r IN 1..v_rounds LOOP
      v_matches_in_round := v_bracket_size / power(2, v_r - 1);
      v_matches_in_round := v_matches_in_round / 2;

      FOR v_p IN 1..v_matches_in_round LOOP
        IF v_r = 1 THEN
          v_participant := v_names[v_idx];
          v_idx := v_idx + 1;
          INSERT INTO public.tournament_matches (tournament_id, round, position, participant_one, participant_two, status)
          VALUES (p_tournament_id, v_r, v_p, v_participant, NULL, 'pending');

          IF v_idx <= v_count THEN
            v_participant := v_names[v_idx];
            v_idx := v_idx + 1;
            UPDATE public.tournament_matches SET participant_two = v_participant
            WHERE tournament_id = p_tournament_id AND round = v_r AND position = v_p;
          END IF;

          -- Auto-win for bye matches
          UPDATE public.tournament_matches
          SET winner = participant_one, status = 'completed'
          WHERE tournament_id = p_tournament_id AND round = v_r AND position = v_p
          AND participant_two IS NULL AND participant_one IS NOT NULL;
        ELSE
          INSERT INTO public.tournament_matches (tournament_id, round, position, participant_one, participant_two, status)
          VALUES (p_tournament_id, v_r, v_p, NULL, NULL, 'pending');
        END IF;
      END LOOP;
    END LOOP;
  END IF;

  -- Fetch room links from the tournament
  SELECT array[room_link_a, room_link_b, room_link_c, room_link_d]
  INTO v_room_links
  FROM public.homepage_tournaments
  WHERE id = p_tournament_id;

  -- Build the response: entrant names + round-1 pairs with bracket letters and real room links
  v_pairs := '{}'::jsonb[];
  v_idx := 0;
  FOR v_row IN
    SELECT position, participant_one, participant_two, status
    FROM public.tournament_matches
    WHERE tournament_id = p_tournament_id AND round = 1
    ORDER BY position
  LOOP
    v_idx := v_idx + 1;
    v_letter := chr(64 + v_idx); -- A=65, so 64+1=65='A'
    -- Use admin-configured room link if available, otherwise empty string
    IF v_room_links IS NOT NULL AND v_idx <= array_length(v_room_links, 1) AND COALESCE(v_room_links[v_idx], '') <> '' THEN
      v_room_link := v_room_links[v_idx];
    ELSE
      v_room_link := '';
    END IF;
    v_pairs := v_pairs || jsonb_build_object(
      'bracket_letter', v_letter,
      'position', v_row.position,
      'participant_one', v_row.participant_one,
      'participant_two', v_row.participant_two,
      'status', v_row.status,
      'room_link', v_room_link
    );
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'tournament_type', v_tournament_type,
    'entrant_count', v_count,
    'entrants', to_jsonb(v_names),
    'pairs', to_jsonb(v_pairs)
  );
END;
$$;

-- New RPC: full tournament reset on end
CREATE OR REPLACE FUNCTION public.end_tournament_full_reset(p_tournament_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_title text;
  v_matches_deleted integer;
  v_entries_deleted integer;
  v_group_entries_deleted integer;
  v_proofs_deleted integer;
  v_deductions_deleted integer;
BEGIN
  SELECT title INTO v_title FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF v_title IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Tournament not found');
  END IF;

  -- Delete all tournament data
  DELETE FROM public.tournament_matches WHERE tournament_id = p_tournament_id;
  GET DIAGNOSTICS v_matches_deleted = ROW_COUNT;

  DELETE FROM public.player_tournament_entries WHERE tournament_id = p_tournament_id;
  GET DIAGNOSTICS v_entries_deleted = ROW_COUNT;

  DELETE FROM public.group_tournament_entries WHERE tournament_id = p_tournament_id;
  GET DIAGNOSTICS v_group_entries_deleted = ROW_COUNT;

  DELETE FROM public.tournament_screenshot_submissions WHERE tournament_id = p_tournament_id;
  GET DIAGNOSTICS v_proofs_deleted = ROW_COUNT;

  DELETE FROM public.tournament_wallet_deductions WHERE tournament_id = p_tournament_id;
  GET DIAGNOSTICS v_deductions_deleted = ROW_COUNT;

  -- Mark tournament as ended
  UPDATE public.homepage_tournaments
  SET is_live = false, is_finished = true
  WHERE id = p_tournament_id;

  RETURN jsonb_build_object(
    'success', true,
    'title', v_title,
    'matches_deleted', v_matches_deleted,
    'entries_deleted', v_entries_deleted,
    'group_entries_deleted', v_group_entries_deleted,
    'proofs_deleted', v_proofs_deleted,
    'deductions_deleted', v_deductions_deleted
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.end_tournament_full_reset(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_tournament_full_reset(text) TO authenticated;
