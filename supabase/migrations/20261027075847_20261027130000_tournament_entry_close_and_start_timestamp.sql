/*
# Tournament Entry Auto-Close and Start Timestamp

## 1. New Columns
- `homepage_tournaments.starts_at` (timestamptz, nullable) — real timestamp for countdown timer; when null, falls back to the text `starts` field
- `homepage_tournaments.entries_closed` (boolean, default false) — set true when the participant limit is reached, preventing new entries

## 2. Updated Functions
- `enter_solo_tournament(p_tournament_id, p_player_id)` — now checks `entries_closed` and the current entrant count vs `team_count`; returns "tournament is full" message when the limit is met
- `enter_tournament(p_tournament_id, p_group_type, p_group_id)` — same guard for team/clan entries; auto-sets `entries_closed = true` when the count reaches `team_count`
- Both functions auto-set `entries_closed = true` when the count reaches `team_count` after a successful insert

## 3. New Helper Function
- `is_tournament_full(p_tournament_id)` — returns boolean: true if entries_closed OR current entrant count >= team_count (and team_count > 0)

## 4. Security
- `is_tournament_full` is STABLE, SECURITY INVOKER, callable by authenticated
- `enter_tournament` / `enter_solo_tournament` remain SECURITY DEFINER with existing grants

## 5. Important Notes
- The admin's team_count setting is the cap; once that many participants have entered, no more can join
- entries_closed is set automatically by the enter functions and can also be toggled manually by admin
- starts_at enables real countdown timers; the text starts field remains for display fallback
*/

ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS starts_at timestamptz;
ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS entries_closed boolean NOT NULL DEFAULT false;

-- Helper: check if tournament is full
CREATE OR REPLACE FUNCTION public.is_tournament_full(p_tournament_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT COALESCE(
    (SELECT entries_closed FROM public.homepage_tournaments WHERE id = p_tournament_id),
    false
  ) OR (
    SELECT COALESCE(team_count, 0) > 0
    AND COALESCE(team_count, 0) <= (
      SELECT count(*) FROM (
        SELECT 1 FROM public.player_tournament_entries WHERE tournament_id = p_tournament_id
        UNION ALL
        SELECT 1 FROM public.group_tournament_entries WHERE tournament_id = p_tournament_id
      ) combined
    )
    FROM public.homepage_tournaments WHERE id = p_tournament_id
  )
$$;

-- Updated enter_solo_tournament with full-count guard
CREATE OR REPLACE FUNCTION public.enter_solo_tournament(p_tournament_id text, p_player_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_player_id text;
  v_balance numeric(12,2);
  v_fee numeric(12,2);
  v_title text;
  v_finished boolean;
  v_entries_closed boolean;
  v_team_count integer;
  v_current_count integer;
  v_existing uuid;
  v_entry uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Please sign in before entering.');
  END IF;

  SELECT player_id, wallet_balance INTO v_player_id, v_balance
  FROM public.player_profiles
  WHERE id = v_user_id AND upper(player_id) = upper(trim(p_player_id))
  FOR UPDATE;
  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'That Player ID is not valid for this account.');
  END IF;

  SELECT entry_fee, title, is_finished, entries_closed, team_count
  INTO v_fee, v_title, v_finished, v_entries_closed, v_team_count
  FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF v_title IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is no longer available.');
  END IF;
  IF coalesce(v_finished, false) THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament has finished and the Arena is closed.');
  END IF;
  IF coalesce(v_entries_closed, false) THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is full. Registration is closed.');
  END IF;
  v_fee := coalesce(v_fee, 0);

  SELECT id INTO v_existing FROM public.player_tournament_entries
  WHERE user_id = v_user_id AND tournament_id = p_tournament_id;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'already_paid', true, 'entry_id', v_existing, 'fee', v_fee, 'message', 'Entry restored. Your tournament fee was already paid.');
  END IF;

  -- Check if tournament is full
  SELECT count(*) INTO v_current_count FROM public.player_tournament_entries WHERE tournament_id = p_tournament_id;
  IF coalesce(v_team_count, 0) > 0 AND v_current_count >= v_team_count THEN
    UPDATE public.homepage_tournaments SET entries_closed = true WHERE id = p_tournament_id;
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is full. Registration is closed.');
  END IF;

  IF coalesce(v_balance, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'message', 'Insufficient funds. Please add funds to your wallet before entering.');
  END IF;

  UPDATE public.player_profiles SET wallet_balance = wallet_balance - v_fee, updated_at = now() WHERE id = v_user_id;
  INSERT INTO public.player_tournament_entries (user_id, tournament_id) VALUES (v_user_id, p_tournament_id) RETURNING id INTO v_entry;
  INSERT INTO public.wallet_transactions (user_id, player_id, direction, amount, title, description, occurred_at, accent)
  VALUES (v_user_id, v_player_id, 'debit', v_fee, 'Solo Tournament Entry', 'Entry fee — ' || v_title, 'Just now', 'red');

  -- Auto-close if now full
  SELECT count(*) INTO v_current_count FROM public.player_tournament_entries WHERE tournament_id = p_tournament_id;
  IF coalesce(v_team_count, 0) > 0 AND v_current_count >= v_team_count THEN
    UPDATE public.homepage_tournaments SET entries_closed = true WHERE id = p_tournament_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'entry_id', v_entry, 'fee', v_fee, 'message', 'Entry confirmed. Your fee has been deducted.');
END;
$$;

-- Updated enter_tournament with full-count guard
CREATE OR REPLACE FUNCTION public.enter_tournament(p_tournament_id text, p_group_type text, p_group_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_fee numeric(12,2);
  v_balance numeric(12,2);
  v_group_name text;
  v_owner_id uuid;
  v_player_id text;
  v_finished boolean;
  v_entries_closed boolean;
  v_team_count integer;
  v_current_count integer;
  v_existing_id uuid;
  v_entry_id uuid;
  v_occurred text;
BEGIN
  v_occurred := to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY • HH24:MI');
  IF p_group_type NOT IN ('clan','team') THEN
    RETURN jsonb_build_object('success', false, 'message', 'Invalid group type. Use clan or team.');
  END IF;

  IF p_group_type = 'clan' THEN
    SELECT owner_id, name, wallet_balance INTO v_owner_id, v_group_name, v_balance FROM community_clans WHERE id = p_group_id FOR UPDATE;
  ELSE
    SELECT owner_id, name, wallet_balance INTO v_owner_id, v_group_name, v_balance FROM community_teams WHERE id = p_group_id FOR UPDATE;
  END IF;
  IF v_owner_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'That clan or team was not found.');
  END IF;
  IF v_owner_id <> auth.uid() THEN
    RETURN jsonb_build_object('success', false, 'message', 'Only the clan leader or team captain can enter a tournament.');
  END IF;

  SELECT entry_fee, is_finished, entries_closed, team_count
  INTO v_fee, v_finished, v_entries_closed, v_team_count
  FROM homepage_tournaments WHERE id = p_tournament_id;
  IF v_finished IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is no longer available.');
  END IF;
  IF v_finished THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament has finished and the Arena is closed.');
  END IF;
  IF coalesce(v_entries_closed, false) THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is full. Registration is closed.');
  END IF;
  v_fee := coalesce(v_fee, 0);

  SELECT id INTO v_existing_id FROM group_tournament_entries WHERE tournament_id = p_tournament_id AND group_type = p_group_type AND group_id = p_group_id;
  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'already_paid', true, 'entry_id', v_existing_id, 'fee', v_fee, 'group_name', v_group_name, 'message', v_group_name || ' re-entry restored. The tournament fee was already paid.');
  END IF;

  -- Check if tournament is full
  SELECT count(*) INTO v_current_count FROM public.group_tournament_entries WHERE tournament_id = p_tournament_id;
  IF coalesce(v_team_count, 0) > 0 AND v_current_count >= v_team_count THEN
    UPDATE public.homepage_tournaments SET entries_closed = true WHERE id = p_tournament_id;
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is full. Registration is closed.');
  END IF;

  IF coalesce(v_balance, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'message', 'Sorry insufficient, kindly add the funds and try again');
  END IF;

  SELECT player_id INTO v_player_id FROM player_profiles WHERE id = auth.uid();
  IF p_group_type = 'clan' THEN
    UPDATE community_clans SET wallet_balance = wallet_balance - v_fee WHERE id = p_group_id;
  ELSE
    UPDATE community_teams SET wallet_balance = wallet_balance - v_fee WHERE id = p_group_id;
  END IF;
  INSERT INTO group_tournament_entries (tournament_id, group_type, group_id, leader_id, entry_fee) VALUES (p_tournament_id, p_group_type, p_group_id, auth.uid(), v_fee) RETURNING id INTO v_entry_id;
  INSERT INTO wallet_transactions (user_id, player_id, direction, amount, title, description, occurred_at, accent)
  VALUES (auth.uid(), v_player_id, 'debit', v_fee, 'Tournament Entry', 'Tournament entry fee — ' || v_group_name, v_occurred, 'red');
  INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message) VALUES (p_tournament_id, p_group_type, p_group_id, v_fee, 'success', 'Entry confirmed, fee deducted');

  -- Auto-close if now full
  SELECT count(*) INTO v_current_count FROM public.group_tournament_entries WHERE tournament_id = p_tournament_id;
  IF coalesce(v_team_count, 0) > 0 AND v_current_count >= v_team_count THEN
    UPDATE public.homepage_tournaments SET entries_closed = true WHERE id = p_tournament_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'entry_id', v_entry_id, 'message', v_group_name || ' entered successfully. ' || v_fee::text || ' deducted from the ' || p_group_type || ' wallet.', 'fee', v_fee, 'group_name', v_group_name);
END;
$$;
