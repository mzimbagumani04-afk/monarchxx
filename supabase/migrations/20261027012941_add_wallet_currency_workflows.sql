/*
# Add currency-aware wallet activity and protected withdrawal settlement

1. Modified Tables
- `player_profiles` already stores each player's selected ZAR or USD currency.
- `wallet_transactions` gains `currency` so activity is displayed in the player's selected currency.
- `withdrawal_requests` gains `currency` so admin records identify the payout currency.

2. Functions
- Adds currency-aware deposit and withdrawal request overloads.
- Successful withdrawals atomically deduct the player's balance and record a debit transaction.

3. Security
- Currency is checked against the signed-in player's stored profile, never trusted from display text.
- Balance mutations remain inside SECURITY DEFINER functions.

4. Important Notes
- Existing records remain valid and default to ZAR for legacy activity.
- No payment provider is falsely marked as completed by this change; the current deposit action records a wallet credit after the player confirms the payment method.
*/

ALTER TABLE public.wallet_transactions ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'ZAR';
ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'ZAR';

CREATE OR REPLACE FUNCTION public.credit_player_wallet(p_amount numeric, p_description text, p_currency text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new_balance numeric; v_currency text;
BEGIN
  IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 OR p_currency NOT IN ('ZAR','USD') THEN RAISE EXCEPTION 'Invalid deposit'; END IF;
  SELECT currency INTO v_currency FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE;
  IF v_currency IS NULL OR v_currency <> p_currency THEN RAISE EXCEPTION 'Currency does not match player wallet'; END IF;
  UPDATE public.player_profiles SET wallet_balance = wallet_balance + p_amount, updated_at = now() WHERE id = auth.uid() RETURNING wallet_balance INTO v_new_balance;
  INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent, currency) VALUES ('credit', p_amount, 'Deposit', coalesce(nullif(trim(p_description), ''), 'Wallet deposit'), 'Just now', 'green', p_currency);
  RETURN v_new_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_amount numeric, p_currency text)
RETURNS public.withdrawal_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE created_request public.withdrawal_requests; v_currency text; v_balance numeric;
BEGIN
  IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency NOT IN ('ZAR','USD') THEN RAISE EXCEPTION 'Invalid withdrawal'; END IF;
  SELECT currency, wallet_balance INTO v_currency, v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE;
  IF v_currency IS NULL OR v_currency <> p_currency OR coalesce(v_balance, 0) < p_amount THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  IF EXISTS (SELECT 1 FROM public.withdrawal_requests WHERE user_id = auth.uid() AND status IN ('pending','approved')) THEN RAISE EXCEPTION 'An active withdrawal request already exists'; END IF;
  INSERT INTO public.withdrawal_requests (user_id, amount, currency) VALUES (auth.uid(), p_amount, p_currency) RETURNING * INTO created_request;
  RETURN created_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_withdrawal(p_request_id uuid)
RETURNS public.withdrawal_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE updated_request public.withdrawal_requests; v_balance numeric; v_currency text;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT pp.wallet_balance, pp.currency INTO v_balance, v_currency FROM public.player_profiles pp JOIN public.withdrawal_requests wr ON wr.user_id = pp.id WHERE wr.id = p_request_id FOR UPDATE;
  UPDATE public.withdrawal_requests SET status = 'successful', successful_at = now(), processed_at = now(), updated_at = now() WHERE id = p_request_id AND status = 'approved' RETURNING * INTO updated_request;
  IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request is not approved'; END IF;
  IF v_balance IS NULL OR v_balance < updated_request.amount OR v_currency <> updated_request.currency THEN RAISE EXCEPTION 'Insufficient balance for withdrawal'; END IF;
  UPDATE public.player_profiles SET wallet_balance = wallet_balance - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id;
  INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent, currency) VALUES ('debit', updated_request.amount, 'Withdrawal', 'Successful withdrawal', 'Just now', 'red', updated_request.currency);
  RETURN updated_request;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.credit_player_wallet(numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.credit_player_wallet(numeric, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.request_withdrawal(numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(numeric, text) TO authenticated;
