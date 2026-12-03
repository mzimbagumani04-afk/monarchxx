/*
# Allow paid tournament re-entry and link wallet transactions to players

## Purpose
A player or team leader who already paid for a tournament must be able to
return later and enter again without a second charge. Wallet transactions also
need a durable account link so the admin can audit activity by Player ID.

## Changes
1. `wallet_transactions.user_id` identifies the signed-in account responsible
   for the transaction and defaults to the current authenticated user.
2. `wallet_transactions.player_id` stores the canonical Player ID snapshot for
   admin search and audit display.
3. `enter_solo_tournament` returns a successful re-entry response for an
   existing paid player entry without changing the wallet.
4. `enter_tournament` returns a successful re-entry response for an existing
   paid clan/team entry without changing the group wallet.
5. New entry debits now write both the account ID and Player ID.

## Security
- Existing SECURITY DEFINER functions keep `search_path = public`.
- Existing authorization checks remain in place.
- Existing admin-only transaction access remains unchanged.
- No client is granted permission to write balances or transaction ownership.
*/

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid();
ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS player_id text;

CREATE INDEX IF NOT EXISTS wallet_transactions_user_created_idx
  ON public.wallet_transactions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_transactions_player_created_idx
  ON public.wallet_transactions (player_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.enter_solo_tournament(p_tournament_id text, p_player_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_player_id text;
  v_balance numeric(12,2);
  v_fee numeric(12,2);
  v_title text;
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

  SELECT entry_fee, title INTO v_fee, v_title
  FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF v_title IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is no longer available.');
  END IF;
  v_fee := coalesce(v_fee, 0);

  SELECT id INTO v_existing FROM public.player_tournament_entries
  WHERE user_id = v_user_id AND tournament_id = p_tournament_id;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'already_paid', true, 'entry_id', v_existing, 'fee', v_fee, 'message', 'Entry restored. Your tournament fee was already paid.');
  END IF;

  IF coalesce(v_balance, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'message', 'Insufficient funds. Please add funds to your wallet before entering.');
  END IF;

  UPDATE public.player_profiles SET wallet_balance = wallet_balance - v_fee, updated_at = now() WHERE id = v_user_id;
  INSERT INTO public.player_tournament_entries (user_id, tournament_id) VALUES (v_user_id, p_tournament_id) RETURNING id INTO v_entry;
  INSERT INTO public.wallet_transactions (user_id, player_id, direction, amount, title, description, occurred_at, accent)
  VALUES (v_user_id, v_player_id, 'debit', v_fee, 'Solo Tournament Entry', 'Entry fee — ' || v_title, 'Just now', 'red');

  RETURN jsonb_build_object('success', true, 'entry_id', v_entry, 'fee', v_fee, 'message', 'Entry confirmed. Your fee has been deducted.');
END;
$$;

CREATE OR REPLACE FUNCTION public.enter_tournament(p_tournament_id text, p_group_type text, p_group_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_fee numeric(12,2);
  v_balance numeric(12,2);
  v_group_name text;
  v_owner_id uuid;
  v_player_id text;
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

  SELECT entry_fee INTO v_fee FROM homepage_tournaments WHERE id = p_tournament_id;
  v_fee := coalesce(v_fee, 0);
  SELECT id INTO v_existing_id FROM group_tournament_entries WHERE tournament_id = p_tournament_id AND group_type = p_group_type AND group_id = p_group_id;
  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'already_paid', true, 'entry_id', v_existing_id, 'fee', v_fee, 'group_name', v_group_name, 'message', v_group_name || ' re-entry restored. The tournament fee was already paid.');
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

  RETURN jsonb_build_object('success', true, 'entry_id', v_entry_id, 'message', v_group_name || ' entered successfully. ' || v_fee::text || ' deducted from the ' || p_group_type || ' wallet.', 'fee', v_fee, 'group_name', v_group_name);
END;
$$;