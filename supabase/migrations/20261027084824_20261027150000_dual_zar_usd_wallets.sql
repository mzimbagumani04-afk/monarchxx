/*
# Dual ZAR/USD Wallets

## 1. New Columns
- `player_profiles.wallet_balance_usd` (numeric, default 0) — separate USD wallet balance

## 2. Updated Functions
- `credit_player_wallet(p_amount, p_description, p_currency)` — now credits the correct wallet:
  ZAR → wallet_balance, USD → wallet_balance_usd
- `request_withdrawal(p_amount, p_currency)` — checks the correct wallet balance based on currency
- `complete_withdrawal(p_request_id)` — debits from the correct wallet based on the withdrawal's currency

## 3. Behavior
- Each player has two wallets: ZAR (wallet_balance) and USD (wallet_balance_usd)
- Transactions are tagged with their original currency and stay in that currency
- Deposits/withdrawals only affect the matching currency wallet
- The player's `currency` preference field remains for display purposes

## 4. Security
- No new grants needed — functions remain SECURITY DEFINER with existing grants
- RLS already enabled on player_profiles
*/

ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS wallet_balance_usd numeric(12,2) NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.credit_player_wallet(p_amount numeric, p_description text, p_currency text)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE v_new_balance numeric;
BEGIN
IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 OR p_currency NOT IN ('ZAR','USD') THEN RAISE EXCEPTION 'Invalid deposit'; END IF;

IF p_currency = 'USD' THEN
  UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + p_amount, updated_at = now() WHERE id = auth.uid() RETURNING wallet_balance_usd INTO v_new_balance;
ELSE
  UPDATE public.player_profiles SET wallet_balance = wallet_balance + p_amount, updated_at = now() WHERE id = auth.uid() RETURNING wallet_balance INTO v_new_balance;
END IF;

INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent, currency) VALUES ('credit', p_amount, 'Deposit', coalesce(nullif(trim(p_description), ''), 'Wallet deposit'), 'Just now', 'green', p_currency);
RETURN v_new_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_amount numeric, p_currency text)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE created_request public.withdrawal_requests; v_balance numeric;
BEGIN
IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency NOT IN ('ZAR','USD') THEN RAISE EXCEPTION 'Invalid withdrawal'; END IF;

IF p_currency = 'USD' THEN
  SELECT wallet_balance_usd INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE;
ELSE
  SELECT wallet_balance INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE;
END IF;

IF v_balance IS NULL OR coalesce(v_balance, 0) < p_amount THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
IF EXISTS (SELECT 1 FROM public.withdrawal_requests WHERE user_id = auth.uid() AND status IN ('pending','approved')) THEN RAISE EXCEPTION 'An active withdrawal request already exists'; END IF;

INSERT INTO public.withdrawal_requests (user_id, amount, currency) VALUES (auth.uid(), p_amount, p_currency) RETURNING * INTO created_request;
RETURN created_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_withdrawal(p_request_id uuid)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE updated_request public.withdrawal_requests; v_balance numeric;
BEGIN
IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;

IF updated_request.currency = 'USD' THEN
  SELECT pp.wallet_balance_usd INTO v_balance FROM public.player_profiles pp JOIN public.withdrawal_requests wr ON wr.user_id = pp.id WHERE wr.id = p_request_id FOR UPDATE;
ELSE
  SELECT pp.wallet_balance INTO v_balance FROM public.player_profiles pp JOIN public.withdrawal_requests wr ON wr.user_id = pp.id WHERE wr.id = p_request_id FOR UPDATE;
END IF;

UPDATE public.withdrawal_requests SET status = 'successful', successful_at = now(), processed_at = now(), updated_at = now() WHERE id = p_request_id AND status = 'approved' RETURNING * INTO updated_request;
IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request is not approved'; END IF;
IF v_balance IS NULL OR v_balance < updated_request.amount THEN RAISE EXCEPTION 'Insufficient balance for withdrawal'; END IF;

IF updated_request.currency = 'USD' THEN
  UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id;
ELSE
  UPDATE public.player_profiles SET wallet_balance = wallet_balance - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id;
END IF;

INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent, currency) VALUES ('debit', updated_request.amount, 'Withdrawal', 'Successful withdrawal', 'Just now', 'red', updated_request.currency);
RETURN updated_request;
END;
$$;
