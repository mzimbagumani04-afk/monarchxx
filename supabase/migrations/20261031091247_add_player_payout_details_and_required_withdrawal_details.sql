/*
# Require payout details before a withdrawal request

1. New Tables
- `player_payout_details`: one saved row per player holding their withdrawal details.
  - ZAR players: `bank_name`, `account_holder`, `account_number`.
  - USD players: `paypal_email` and/or `volet_id` (at least one is required).
  - Saved details are reused for future withdrawals and can be edited.

2. Modified Tables
- `withdrawal_requests`: new `payout_details` column holding a snapshot of the details the player submitted with that request. Existing rows keep it empty.

3. Functions
- `request_withdrawal` now refuses to create a request unless the matching details are complete. The snapshot is stored on the request so admins always see what was submitted.

4. Security
- Row level security is enabled on `player_payout_details`.
- Players can read, create, update and delete only their own row (ownership checked with `auth.uid()`).
- Grants are given to `authenticated` only.

5. Notes
- The withdrawal function keeps its existing currency lock, balance check and single-active-request check.
- Admins read details from the snapshot on each request, not from the player's live row.
*/

CREATE TABLE IF NOT EXISTS public.player_payout_details (
  user_id uuid PRIMARY KEY REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  bank_name text NOT NULL DEFAULT '' CHECK (char_length(bank_name) <= 100),
  account_holder text NOT NULL DEFAULT '' CHECK (char_length(account_holder) <= 150),
  account_number text NOT NULL DEFAULT '' CHECK (char_length(account_number) <= 60),
  paypal_email text NOT NULL DEFAULT '' CHECK (char_length(paypal_email) <= 254),
  volet_id text NOT NULL DEFAULT '' CHECK (char_length(volet_id) <= 120),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.player_payout_details ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_payout_details TO authenticated;

DROP POLICY IF EXISTS "select_own_payout_details" ON public.player_payout_details;
CREATE POLICY "select_own_payout_details" ON public.player_payout_details FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_payout_details" ON public.player_payout_details;
CREATE POLICY "insert_own_payout_details" ON public.player_payout_details FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_payout_details" ON public.player_payout_details;
CREATE POLICY "update_own_payout_details" ON public.player_payout_details FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_payout_details" ON public.player_payout_details;
CREATE POLICY "delete_own_payout_details" ON public.player_payout_details FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS payout_details jsonb;

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_amount numeric, p_currency text)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  created_request public.withdrawal_requests;
  v_balance numeric;
  v_saved_currency text;
  payout public.player_payout_details;
  snapshot jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency NOT IN ('ZAR','USD') THEN RAISE EXCEPTION 'Invalid withdrawal'; END IF;
  SELECT currency INTO v_saved_currency FROM public.player_profiles WHERE id = auth.uid();
  IF v_saved_currency IS NULL OR p_currency <> v_saved_currency THEN RAISE EXCEPTION 'Wallet currency is locked to the account'; END IF;

  SELECT * INTO payout FROM public.player_payout_details WHERE user_id = auth.uid();
  IF p_currency = 'ZAR' THEN
    IF payout.user_id IS NULL OR btrim(payout.bank_name) = '' OR btrim(payout.account_holder) = '' OR btrim(payout.account_number) = '' THEN
      RAISE EXCEPTION 'Bank details are incomplete';
    END IF;
    snapshot := jsonb_build_object('method', 'bank', 'bank_name', btrim(payout.bank_name), 'account_holder', btrim(payout.account_holder), 'account_number', btrim(payout.account_number));
  ELSE
    IF payout.user_id IS NULL OR (btrim(payout.paypal_email) = '' AND btrim(payout.volet_id) = '') THEN
      RAISE EXCEPTION 'PayPal or Volet details are required';
    END IF;
    snapshot := jsonb_build_object('method', 'paypal_or_volet', 'paypal_email', nullif(btrim(payout.paypal_email), ''), 'volet_id', nullif(btrim(payout.volet_id), ''));
  END IF;

  IF p_currency = 'USD' THEN SELECT wallet_balance_usd INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE; ELSE SELECT wallet_balance INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE; END IF;
  IF coalesce(v_balance, 0) < p_amount THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  IF EXISTS (SELECT 1 FROM public.withdrawal_requests WHERE user_id = auth.uid() AND status IN ('pending','approved')) THEN RAISE EXCEPTION 'An active withdrawal request already exists'; END IF;

  INSERT INTO public.withdrawal_requests (user_id, amount, currency, payout_details) VALUES (auth.uid(), p_amount, p_currency, snapshot) RETURNING * INTO created_request;
  RETURN created_request;
END;
$function$;
