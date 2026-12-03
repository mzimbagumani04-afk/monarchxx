/*
# Fix null occurred_at on wallet_transactions + tournament entry

## Problem
`enter_tournament()` inserted into `wallet_transactions` without the
`occurred_at` column. That column is `text NOT NULL` with no default, so the
insert failed with:
  null value in column "occurred_at" of relation "wallet_transactions"
  violates not-null constraint
This blocked every clan/team tournament entry.

## 1. Column default (defense in depth)
- Alters `wallet_transactions.occurred_at` to `DEFAULT now()::text` so any
  future insert that omits the column still gets a valid timestamp instead of
  crashing. Existing rows are untouched.

## 2. Fix enter_tournament()
- Recreates `enter_tournament` so the wallet_transactions insert includes
  `occurred_at` (set to a formatted current timestamp) and `accent`.
- All existing logic is preserved: group-type validation, ownership check,
  duplicate-entry guard, fee lookup, balance check with the exact
  'Sorry insufficient, kindly add the funds and try again' message, atomic
  deduction, entry insert, and audit-log row.

## 3. Normalize transaction timestamps
- Recreates `contribute_to_wallet` and `distribute_group_wallet` so their
  wallet_transactions inserts use a real formatted timestamp
  (`to_char(now(), ...)`) instead of the literal string 'Just now', so the
  Recent Transactions feed shows meaningful times.
- Distribution behavior is unchanged: recipient `player_profiles.wallet_balance`
  is credited directly, group wallet is debited, and a `wallet_distributions`
  audit row is written. This is the credit that flows into the player's
  personal wallet balance shown on the Wallet page.

## 4. Security
- All three functions remain SECURITY DEFINER with `search_path = public`.
- EXECUTE stays revoked from PUBLIC/anon and granted only to authenticated.

## 5. Notes
- No schema columns are dropped or retyped; `occurred_at` stays `text`.
- The R300 welcome bonus and `credit_player_wallet` RPC from the prior
  migration are not touched.
*/

ALTER TABLE public.wallet_transactions
  ALTER COLUMN occurred_at SET DEFAULT to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY • HH24:MI');

CREATE OR REPLACE FUNCTION public.enter_tournament(
  p_tournament_id text,
  p_group_type text,
  p_group_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fee numeric(12,2);
  v_balance numeric(12,2);
  v_group_name text;
  v_owner_id uuid;
  v_existing_id uuid;
  v_entry_id uuid;
  v_occurred text;
BEGIN
  v_occurred := to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY • HH24:MI');

  IF p_group_type NOT IN ('clan','team') THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, 0, 'error', 'Invalid group type');
    RETURN jsonb_build_object('success', false, 'message', 'Invalid group type. Use clan or team.');
  END IF;

  IF p_group_type = 'clan' THEN
    SELECT owner_id, name, wallet_balance INTO v_owner_id, v_group_name, v_balance
    FROM community_clans WHERE id = p_group_id FOR UPDATE;
  ELSE
    SELECT owner_id, name, wallet_balance INTO v_owner_id, v_group_name, v_balance
    FROM community_teams WHERE id = p_group_id FOR UPDATE;
  END IF;

  IF v_owner_id IS NULL THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, 0, 'error', 'Clan or team not found');
    RETURN jsonb_build_object('success', false, 'message', 'That clan or team was not found.');
  END IF;

  IF v_owner_id <> auth.uid() THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, 0, 'not_leader', 'Caller is not the leader');
    RETURN jsonb_build_object('success', false, 'message', 'Only the clan leader or team captain can enter a tournament.');
  END IF;

  SELECT entry_fee INTO v_fee FROM homepage_tournaments WHERE id = p_tournament_id;
  IF v_fee IS NULL THEN
    v_fee := 0;
  END IF;

  SELECT id INTO v_existing_id FROM group_tournament_entries
  WHERE tournament_id = p_tournament_id AND group_type = p_group_type AND group_id = p_group_id;
  IF v_existing_id IS NOT NULL THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, v_fee, 'duplicate', 'Already entered');
    RETURN jsonb_build_object('success', false, 'message', 'This clan/team is already entered in this tournament.');
  END IF;

  IF v_balance < v_fee THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, v_fee, 'insufficient_funds', 'Sorry insufficient, kindly add the funds and try again');
    RAISE EXCEPTION 'Sorry insufficient, kindly add the funds and try again';
  END IF;

  IF p_group_type = 'clan' THEN
    UPDATE community_clans SET wallet_balance = wallet_balance - v_fee WHERE id = p_group_id;
  ELSE
    UPDATE community_teams SET wallet_balance = wallet_balance - v_fee WHERE id = p_group_id;
  END IF;

  INSERT INTO group_tournament_entries (tournament_id, group_type, group_id, leader_id, entry_fee)
  VALUES (p_tournament_id, p_group_type, p_group_id, auth.uid(), v_fee)
  RETURNING id INTO v_entry_id;

  INSERT INTO wallet_transactions (direction, amount, title, description, occurred_at, accent)
  VALUES ('debit', v_fee, 'Tournament Entry', 'Tournament entry fee — ' || v_group_name, v_occurred, 'red');

  INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
  VALUES (p_tournament_id, p_group_type, p_group_id, v_fee, 'success', 'Entry confirmed, fee deducted');

  RETURN jsonb_build_object(
    'success', true,
    'entry_id', v_entry_id,
    'message', v_group_name || ' entered successfully. ' || v_fee::text || ' deducted from the ' || p_group_type || ' wallet.',
    'fee', v_fee,
    'group_name', v_group_name
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enter_tournament(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enter_tournament(text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.contribute_to_wallet(
  p_user_id uuid,
  p_clan_id uuid DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_amount numeric DEFAULT 0,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_reason text := COALESCE(NULLIF(trim(p_reason), ''), 'Group wallet contribution');
  v_occurred text;
BEGIN
  v_occurred := to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY • HH24:MI');
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_amount IS NULL OR p_amount < 1 OR p_amount > 1000000 THEN RAISE EXCEPTION 'Invalid amount'; END IF;
  IF (p_clan_id IS NULL) = (p_team_id IS NULL) THEN RAISE EXCEPTION 'Choose one wallet'; END IF;

  SELECT wallet_balance INTO v_balance FROM public.player_profiles WHERE id = p_user_id FOR UPDATE;
  IF v_balance IS NULL OR v_balance < p_amount THEN RAISE EXCEPTION 'Insufficient funds'; END IF;

  IF p_clan_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_clan_id) THEN RAISE EXCEPTION 'Wallet not found'; END IF;
    UPDATE public.community_clans SET wallet_balance = wallet_balance + p_amount WHERE id = p_clan_id;
    INSERT INTO public.clan_wallet_contributions (clan_id, user_id, amount, reason) VALUES (p_clan_id, p_user_id, p_amount, v_reason);
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_team_id) THEN RAISE EXCEPTION 'Wallet not found'; END IF;
    UPDATE public.community_teams SET wallet_balance = wallet_balance + p_amount WHERE id = p_team_id;
    INSERT INTO public.team_wallet_contributions (team_id, user_id, amount, reason) VALUES (p_team_id, p_user_id, p_amount, v_reason);
  END IF;

  UPDATE public.player_profiles SET wallet_balance = wallet_balance - p_amount, updated_at = now() WHERE id = p_user_id;
  INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent)
  VALUES ('debit', p_amount, 'Contribution', v_reason, v_occurred, 'red');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.contribute_to_wallet(uuid, uuid, uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contribute_to_wallet(uuid, uuid, uuid, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.distribute_group_wallet(
  p_source_type text,
  p_source_id uuid,
  p_allocations jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_total numeric := 0;
  v_allocation jsonb;
  v_recipient_name text;
  v_amount numeric;
  v_recipient_id uuid;
  v_occurred text;
BEGIN
  v_occurred := to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY • HH24:MI');
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_source_type NOT IN ('clan', 'team') THEN RAISE EXCEPTION 'Invalid wallet'; END IF;
  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN RAISE EXCEPTION 'No distribution recipients'; END IF;

  IF p_source_type = 'clan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_source_id AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    SELECT wallet_balance INTO v_balance FROM public.community_clans WHERE id = p_source_id FOR UPDATE;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_source_id AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    SELECT wallet_balance INTO v_balance FROM public.community_teams WHERE id = p_source_id FOR UPDATE;
  END IF;

  FOR v_allocation IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_recipient_name := NULLIF(trim(v_allocation->>'name'), '');
    v_amount := (v_allocation->>'amount')::numeric;
    IF v_recipient_name IS NULL OR v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Invalid distribution'; END IF;
    v_total := v_total + v_amount;
  END LOOP;
  IF v_total > v_balance THEN RAISE EXCEPTION 'Distribution exceeds wallet balance'; END IF;

  FOR v_allocation IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_recipient_name := trim(v_allocation->>'name');
    v_amount := (v_allocation->>'amount')::numeric;
    SELECT id INTO v_recipient_id FROM public.player_profiles WHERE lower(username) = lower(v_recipient_name) LIMIT 1;
    IF v_recipient_id IS NOT NULL THEN
      UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_amount, updated_at = now() WHERE id = v_recipient_id;
      INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent)
      VALUES ('credit', v_amount, 'Distribution', 'Group wallet distribution', v_occurred, 'green');
    END IF;
    INSERT INTO public.wallet_distributions (source_type, source_id, from_user_id, to_user_id, recipient_name, amount)
    VALUES (p_source_type, p_source_id, auth.uid(), v_recipient_id, v_recipient_name, v_amount);
  END LOOP;

  IF p_source_type = 'clan' THEN
    UPDATE public.community_clans SET wallet_balance = wallet_balance - v_total WHERE id = p_source_id;
  ELSE
    UPDATE public.community_teams SET wallet_balance = wallet_balance - v_total WHERE id = p_source_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) TO authenticated;