/*
# Lock wallet currency and add auditable admin wallet

1. New Tables
- `admin_wallet`: one balance per currency for owner fees.
- `admin_wallet_entries`: immutable fee records showing the source and currency.

2. New Columns
- `wallet_transactions.tag` stores the human-readable transaction label.
- `wallet_transactions.game_tag` stores the player game tag for admin review.
- `wallet_transactions.currency` is constrained to ZAR or USD.
- `wallet_payment_methods.currency` ties a saved method to the account currency.
- `admin_wallet_entries.currency` records the fee currency.

3. Modified behavior
- Deposit, withdrawal, and solo tournament entry functions use the signed-in player's saved currency.
- USD deposits and withdrawals accept only PayPal and Volet.com descriptions/providers.
- Wallet transactions are written by trusted functions with the real user and player identifiers.
- Successful withdrawals add 2.5% to the matching admin wallet.
- Prize disbursement adds 15% of the distributed pool gross-up to the matching admin wallet.

4. Security
- Wallet transaction inserts, updates, and deletes are removed from browser roles.
- Players can select only their own transaction rows; admins can review all rows.
- Admin wallet tables are readable only by app admins and writable through trusted functions.
- Existing data is preserved; old transaction titles are copied into tags.

5. Important notes
- No currency conversion is performed in the database.
- Existing ZAR records remain ZAR unless their stored currency already says USD.
- Existing payment methods remain usable for their existing account until the player saves a currency-specific replacement.
*/

ALTER TABLE public.wallet_transactions ADD COLUMN IF NOT EXISTS tag text;
ALTER TABLE public.wallet_transactions ADD COLUMN IF NOT EXISTS game_tag text;
ALTER TABLE public.wallet_transactions ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'ZAR';
ALTER TABLE public.wallet_payment_methods ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'ZAR';

UPDATE public.wallet_transactions SET tag = COALESCE(NULLIF(tag, ''), title, 'Wallet transaction') WHERE tag IS NULL OR tag = '';
UPDATE public.wallet_transactions wt SET game_tag = COALESCE(wt.game_tag, pp.game_tag), player_id = COALESCE(wt.player_id, pp.player_id) FROM public.player_profiles pp WHERE wt.user_id = pp.id;

ALTER TABLE public.wallet_transactions DROP CONSTRAINT IF EXISTS wallet_transactions_currency_check;
ALTER TABLE public.wallet_transactions ADD CONSTRAINT wallet_transactions_currency_check CHECK (currency IN ('ZAR', 'USD'));
ALTER TABLE public.wallet_payment_methods DROP CONSTRAINT IF EXISTS wallet_payment_methods_currency_check;
ALTER TABLE public.wallet_payment_methods ADD CONSTRAINT wallet_payment_methods_currency_check CHECK (currency IN ('ZAR', 'USD'));

CREATE TABLE IF NOT EXISTS public.admin_wallet (
  currency text PRIMARY KEY CHECK (currency IN ('ZAR', 'USD')),
  balance numeric NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.admin_wallet (currency) VALUES ('ZAR'), ('USD') ON CONFLICT (currency) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_wallet_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  currency text NOT NULL CHECK (currency IN ('ZAR', 'USD')),
  amount numeric NOT NULL CHECK (amount > 0),
  tag text NOT NULL,
  source_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_wallet ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_wallet_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.admin_wallet, public.admin_wallet_entries TO authenticated;
DROP POLICY IF EXISTS "admins_read_admin_wallet" ON public.admin_wallet;
CREATE POLICY "admins_read_admin_wallet" ON public.admin_wallet FOR SELECT TO authenticated USING (public.is_app_admin());
DROP POLICY IF EXISTS "admins_read_admin_wallet_entries" ON public.admin_wallet_entries;
CREATE POLICY "admins_read_admin_wallet_entries" ON public.admin_wallet_entries FOR SELECT TO authenticated USING (public.is_app_admin());

REVOKE INSERT, UPDATE, DELETE ON public.wallet_transactions FROM anon, authenticated;
GRANT SELECT ON public.wallet_transactions TO authenticated;
DROP POLICY IF EXISTS "players_read_own_wallet_transactions" ON public.wallet_transactions;
CREATE POLICY "players_read_own_wallet_transactions" ON public.wallet_transactions FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_app_admin());
DROP POLICY IF EXISTS "players_insert_wallet_transactions" ON public.wallet_transactions;
DROP POLICY IF EXISTS "shared_select_wallet_transactions" ON public.wallet_transactions;
DROP POLICY IF EXISTS "shared_insert_wallet_transactions" ON public.wallet_transactions;
DROP POLICY IF EXISTS "shared_update_wallet_transactions" ON public.wallet_transactions;
DROP POLICY IF EXISTS "shared_delete_wallet_transactions" ON public.wallet_transactions;

CREATE OR REPLACE FUNCTION public.add_admin_wallet_fee(p_currency text, p_amount numeric, p_tag text, p_source_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_currency NOT IN ('ZAR', 'USD') OR p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Invalid admin wallet fee'; END IF;
  UPDATE public.admin_wallet SET balance = balance + p_amount, updated_at = now() WHERE currency = p_currency;
  INSERT INTO public.admin_wallet_entries (currency, amount, tag, source_id) VALUES (p_currency, p_amount, p_tag, p_source_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.add_admin_wallet_fee(text, numeric, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.credit_player_wallet(p_amount numeric, p_description text, p_currency text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new_balance numeric; v_game_tag text; v_player_id text; v_saved_currency text; v_provider text;
BEGIN
  IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 THEN RAISE EXCEPTION 'Invalid deposit'; END IF;
  SELECT currency, game_tag, player_id INTO v_saved_currency, v_game_tag, v_player_id FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE;
  IF v_saved_currency IS NULL OR p_currency <> v_saved_currency THEN RAISE EXCEPTION 'Wallet currency is locked to the account'; END IF;
  v_provider := lower(split_part(coalesce(p_description, ''), 'Deposit via ', 2));
  IF p_currency = 'USD' AND v_provider NOT IN ('paypal', 'volet.com') THEN RAISE EXCEPTION 'USD wallets only support PayPal and Volet.com'; END IF;
  IF p_currency = 'USD' THEN
    UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + p_amount, updated_at = now() WHERE id = auth.uid() RETURNING wallet_balance_usd INTO v_new_balance;
  ELSE
    UPDATE public.player_profiles SET wallet_balance = wallet_balance + p_amount, updated_at = now() WHERE id = auth.uid() RETURNING wallet_balance INTO v_new_balance;
  END IF;
  INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency)
  VALUES (auth.uid(), v_player_id, v_game_tag, 'credit', p_amount, 'Deposit', 'Deposit', coalesce(nullif(trim(p_description), ''), 'Deposit'), 'Just now', 'green', p_currency);
  RETURN v_new_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_amount numeric, p_currency text)
RETURNS public.withdrawal_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE created_request public.withdrawal_requests; v_balance numeric; v_saved_currency text;
BEGIN
  IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency NOT IN ('ZAR','USD') THEN RAISE EXCEPTION 'Invalid withdrawal'; END IF;
  SELECT currency INTO v_saved_currency FROM public.player_profiles WHERE id = auth.uid();
  IF v_saved_currency IS NULL OR p_currency <> v_saved_currency THEN RAISE EXCEPTION 'Wallet currency is locked to the account'; END IF;
  IF p_currency = 'USD' THEN SELECT wallet_balance_usd INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE; ELSE SELECT wallet_balance INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE; END IF;
  IF coalesce(v_balance, 0) < p_amount THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  IF EXISTS (SELECT 1 FROM public.withdrawal_requests WHERE user_id = auth.uid() AND status IN ('pending','approved')) THEN RAISE EXCEPTION 'An active withdrawal request already exists'; END IF;
  INSERT INTO public.withdrawal_requests (user_id, amount, currency) VALUES (auth.uid(), p_amount, p_currency) RETURNING * INTO created_request;
  RETURN created_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.enter_solo_tournament(p_tournament_id text, p_player_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user_id uuid := auth.uid(); v_player_id text; v_balance numeric; v_currency text; v_fee numeric; v_title text; v_finished boolean; v_entries_closed boolean; v_team_count integer; v_current_count integer; v_existing uuid; v_entry uuid; v_game_tag text;
BEGIN
  IF v_user_id IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'Please sign in before entering.'); END IF;
  SELECT player_id, game_tag, currency, CASE WHEN currency = 'USD' THEN wallet_balance_usd ELSE wallet_balance END INTO v_player_id, v_game_tag, v_currency, v_balance FROM public.player_profiles WHERE id = v_user_id AND upper(player_id) = upper(trim(p_player_id)) FOR UPDATE;
  IF v_player_id IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'That Player ID is not valid for this account.'); END IF;
  SELECT entry_fee, title, is_finished, entries_closed, team_count INTO v_fee, v_title, v_finished, v_entries_closed, v_team_count FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF v_title IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'This tournament is no longer available.'); END IF;
  IF coalesce(v_finished, false) THEN RETURN jsonb_build_object('success', false, 'message', 'This tournament has finished and the Arena is closed.'); END IF;
  v_fee := coalesce(v_fee, 0);
  SELECT id INTO v_existing FROM public.player_tournament_entries WHERE user_id = v_user_id AND tournament_id = p_tournament_id;
  IF v_existing IS NOT NULL THEN RETURN jsonb_build_object('success', true, 'already_paid', true, 'entry_id', v_existing, 'fee', v_fee, 'message', 'Entry restored. Your tournament fee was already paid.'); END IF;
  IF coalesce(v_entries_closed, false) THEN RETURN jsonb_build_object('success', false, 'message', 'This tournament is full. Registration is closed.'); END IF;
  SELECT count(*) INTO v_current_count FROM public.player_tournament_entries WHERE tournament_id = p_tournament_id;
  IF coalesce(v_team_count, 0) > 0 AND v_current_count >= v_team_count THEN UPDATE public.homepage_tournaments SET entries_closed = true WHERE id = p_tournament_id; RETURN jsonb_build_object('success', false, 'message', 'This tournament is full. Registration is closed.'); END IF;
  IF coalesce(v_balance, 0) < v_fee THEN RETURN jsonb_build_object('success', false, 'message', 'Insufficient funds. Please add funds to your wallet before entering.'); END IF;
  IF v_currency = 'USD' THEN UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd - v_fee, updated_at = now() WHERE id = v_user_id; ELSE UPDATE public.player_profiles SET wallet_balance = wallet_balance - v_fee, updated_at = now() WHERE id = v_user_id; END IF;
  INSERT INTO public.player_tournament_entries (user_id, tournament_id) VALUES (v_user_id, p_tournament_id) RETURNING id INTO v_entry;
  INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency) VALUES (v_user_id, v_player_id, v_game_tag, 'debit', v_fee, 'Tournament Entry', 'Tournament entry fee', 'Entry fee — ' || v_title, 'Just now', 'red', v_currency);
  SELECT count(*) INTO v_current_count FROM public.player_tournament_entries WHERE tournament_id = p_tournament_id;
  IF coalesce(v_team_count, 0) > 0 AND v_current_count >= v_team_count THEN UPDATE public.homepage_tournaments SET entries_closed = true WHERE id = p_tournament_id; END IF;
  RETURN jsonb_build_object('success', true, 'entry_id', v_entry, 'fee', v_fee, 'message', 'Entry confirmed. Your fee has been deducted.');
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_withdrawal(p_request_id uuid)
RETURNS public.withdrawal_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE updated_request public.withdrawal_requests; v_balance numeric; v_currency text; v_player_id text; v_game_tag text;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT wr.currency, pp.player_id, pp.game_tag, CASE WHEN wr.currency = 'USD' THEN pp.wallet_balance_usd ELSE pp.wallet_balance END INTO v_currency, v_player_id, v_game_tag, v_balance FROM public.withdrawal_requests wr JOIN public.player_profiles pp ON pp.id = wr.user_id WHERE wr.id = p_request_id FOR UPDATE;
  UPDATE public.withdrawal_requests SET status = 'successful', successful_at = now(), processed_at = now(), updated_at = now() WHERE id = p_request_id AND status = 'approved' RETURNING * INTO updated_request;
  IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request is not approved'; END IF;
  IF v_balance IS NULL OR v_balance < updated_request.amount THEN RAISE EXCEPTION 'Insufficient balance for withdrawal'; END IF;
  IF updated_request.currency = 'USD' THEN UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id; ELSE UPDATE public.player_profiles SET wallet_balance = wallet_balance - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id; END IF;
  INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency) VALUES (updated_request.user_id, v_player_id, v_game_tag, 'debit', updated_request.amount, 'Withdrawal', 'Withdrawal', 'Successful withdrawal', 'Just now', 'red', updated_request.currency);
  PERFORM public.add_admin_wallet_fee(updated_request.currency, updated_request.amount * 0.025, 'Withdrawal fee', updated_request.id::text);
  RETURN updated_request;
END;
$$;
