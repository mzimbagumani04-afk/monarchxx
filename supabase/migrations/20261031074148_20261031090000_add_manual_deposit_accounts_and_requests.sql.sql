/*
# Manual deposit accounts and approved deposit requests

1. New Tables
- `deposit_accounts`: the admin's bank and wallet accounts that players pay into.
  - ZAR uses method `bank` (bank name, account holder, account number, branch code).
  - USD uses method `volet` (Volet.com) or `minipay` (Mini Pay), with account holder and account number.
- `deposit_requests`: a player's deposit claim (amount, currency, method, account used) that waits for admin approval.

2. Functions
- `create_deposit_request(p_method, p_amount)`: player submits a request. Currency comes from the player's locked wallet currency, and the method must be active for that currency.
- `approve_deposit_request(p_request_id, p_player_id)`: admin approves a pending request only after typing the player's ID. Credits the matching wallet and writes a wallet transaction.
- `reject_deposit_request(p_request_id)`: admin rejects a pending request without crediting anything.

3. Security
- RLS is enabled on both tables.
- Players can read active deposit accounts. Admins can read and write all accounts.
- Players can read only their own deposit requests. Admins can read all of them.
- Browser roles cannot insert, update, or delete deposit requests directly. Those changes happen only through the functions above.
- Realtime is enabled for both tables so screens update live.

4. Important notes
- Deposits are never credited automatically. A balance changes only when an admin approves a request and enters the matching player ID.
- Existing wallet data and saved payment methods are not modified.
*/

CREATE TABLE IF NOT EXISTS public.deposit_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  currency text NOT NULL CHECK (currency IN ('ZAR', 'USD')),
  method text NOT NULL CHECK (method IN ('bank', 'volet', 'minipay')),
  bank_name text,
  account_holder text NOT NULL,
  account_number text NOT NULL,
  branch_code text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT deposit_accounts_currency_method_check CHECK ((currency = 'ZAR' AND method = 'bank') OR (currency = 'USD' AND method IN ('volet', 'minipay'))),
  CONSTRAINT deposit_accounts_currency_method_key UNIQUE (currency, method)
);

CREATE TABLE IF NOT EXISTS public.deposit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.deposit_accounts(id) ON DELETE SET NULL,
  currency text NOT NULL CHECK (currency IN ('ZAR', 'USD')),
  method text NOT NULL CHECK (method IN ('bank', 'volet', 'minipay')),
  amount numeric NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid
);

CREATE INDEX IF NOT EXISTS deposit_requests_status_idx ON public.deposit_requests (status, requested_at DESC);
CREATE INDEX IF NOT EXISTS deposit_requests_user_idx ON public.deposit_requests (user_id, requested_at DESC);

ALTER TABLE public.deposit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposit_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.deposit_accounts TO authenticated;
GRANT SELECT ON public.deposit_requests TO authenticated;

DROP POLICY IF EXISTS "read_active_deposit_accounts" ON public.deposit_accounts;
CREATE POLICY "read_active_deposit_accounts" ON public.deposit_accounts FOR SELECT
  TO authenticated USING (is_active OR public.is_app_admin());
DROP POLICY IF EXISTS "admins_insert_deposit_accounts" ON public.deposit_accounts;
CREATE POLICY "admins_insert_deposit_accounts" ON public.deposit_accounts FOR INSERT
  TO authenticated WITH CHECK (public.is_app_admin());
DROP POLICY IF EXISTS "admins_update_deposit_accounts" ON public.deposit_accounts;
CREATE POLICY "admins_update_deposit_accounts" ON public.deposit_accounts FOR UPDATE
  TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());
DROP POLICY IF EXISTS "admins_delete_deposit_accounts" ON public.deposit_accounts;
CREATE POLICY "admins_delete_deposit_accounts" ON public.deposit_accounts FOR DELETE
  TO authenticated USING (public.is_app_admin());

DROP POLICY IF EXISTS "players_read_own_deposit_requests" ON public.deposit_requests;
CREATE POLICY "players_read_own_deposit_requests" ON public.deposit_requests FOR SELECT
  TO authenticated USING (user_id = auth.uid() OR public.is_app_admin());

CREATE OR REPLACE FUNCTION public.create_deposit_request(p_method text, p_amount numeric)
RETURNS public.deposit_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_currency text; v_account_id uuid; created_request public.deposit_requests;
BEGIN
  IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 THEN RAISE EXCEPTION 'Invalid deposit request'; END IF;
  SELECT currency INTO v_currency FROM public.player_profiles WHERE id = auth.uid();
  IF v_currency NOT IN ('ZAR', 'USD') THEN RAISE EXCEPTION 'Wallet currency is not set for this account'; END IF;
  IF v_currency = 'ZAR' AND p_amount < 5 THEN RAISE EXCEPTION 'Minimum deposit is R5'; END IF;
  SELECT id INTO v_account_id FROM public.deposit_accounts WHERE currency = v_currency AND method = p_method AND is_active;
  IF v_account_id IS NULL THEN RAISE EXCEPTION 'This deposit method is not available for your account'; END IF;
  INSERT INTO public.deposit_requests (user_id, account_id, currency, method, amount)
  VALUES (auth.uid(), v_account_id, v_currency, p_method, p_amount)
  RETURNING * INTO created_request;
  RETURN created_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_deposit_request(p_request_id uuid, p_player_id text)
RETURNS public.deposit_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE req public.deposit_requests; v_player_id text; v_game_tag text; updated_request public.deposit_requests; v_method_label text;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT * INTO req FROM public.deposit_requests WHERE id = p_request_id FOR UPDATE;
  IF req.id IS NULL OR req.status <> 'pending' THEN RAISE EXCEPTION 'Deposit request is not pending'; END IF;
  SELECT player_id, game_tag INTO v_player_id, v_game_tag FROM public.player_profiles WHERE id = req.user_id FOR UPDATE;
  IF v_player_id IS NULL OR upper(trim(v_player_id)) <> upper(trim(coalesce(p_player_id, ''))) THEN RAISE EXCEPTION 'Player ID does not match this deposit request'; END IF;
  IF req.currency = 'USD' THEN
    UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + req.amount, updated_at = now() WHERE id = req.user_id;
  ELSE
    UPDATE public.player_profiles SET wallet_balance = wallet_balance + req.amount, updated_at = now() WHERE id = req.user_id;
  END IF;
  v_method_label := CASE req.method WHEN 'volet' THEN 'Volet.com' WHEN 'minipay' THEN 'Mini Pay' ELSE 'Bank EFT' END;
  INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency)
  VALUES (req.user_id, v_player_id, v_game_tag, 'credit', req.amount, 'Deposit', 'Deposit', 'Deposit via ' || v_method_label, 'Just now', 'green', req.currency);
  UPDATE public.deposit_requests SET status = 'approved', decided_at = now(), decided_by = auth.uid() WHERE id = p_request_id RETURNING * INTO updated_request;
  RETURN updated_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_deposit_request(p_request_id uuid)
RETURNS public.deposit_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE updated_request public.deposit_requests;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  UPDATE public.deposit_requests SET status = 'rejected', decided_at = now(), decided_by = auth.uid() WHERE id = p_request_id AND status = 'pending' RETURNING * INTO updated_request;
  IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Deposit request is not pending'; END IF;
  RETURN updated_request;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_deposit_request(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_deposit_request(text, numeric) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.approve_deposit_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_deposit_request(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.reject_deposit_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_deposit_request(uuid) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'deposit_requests') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.deposit_requests;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'deposit_accounts') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.deposit_accounts;
  END IF;
END $$;
