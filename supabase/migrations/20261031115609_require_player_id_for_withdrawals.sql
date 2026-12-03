/*
# Require Player ID for withdrawals and confirm by typed Player ID

1. Summary
- Players must enter their Player ID when requesting a withdrawal. The request is rejected if it does not match their account.
- Admins confirm a withdrawal by typing the player's Player ID. Only a matching ID approves and pays the request.
- The Player ID is stored in each withdrawal's details snapshot so admins can see it on the request.
- Live updates: withdrawal_requests is added to the realtime publication.

2. Modified functions
- `request_withdrawal(p_amount, p_currency)` is replaced by `request_withdrawal(p_amount, p_currency, p_player_id)`. The old version is dropped.
- New `confirm_withdrawal(p_request_id, p_player_id)`: admin only. Verifies the typed ID against the request owner's Player ID (case-insensitive), then approves and completes the withdrawal in one step.

3. Security
- `request_withdrawal` and `confirm_withdrawal` are executable by `authenticated` only (PUBLIC and anon revoked).
- Both functions keep their existing role checks.

4. Notes
- Approval and payment reuse the existing approve and complete logic, so wallet debit, transaction history and admin fee are unchanged.
- Players do not have to re-enter the ID when it is not saved; the ID is typed on each request.
*/

DROP FUNCTION IF EXISTS public.request_withdrawal(numeric, text);

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_amount numeric, p_currency text, p_player_id text)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  created_request public.withdrawal_requests;
  v_balance numeric;
  v_saved_currency text;
  v_player_id text;
  payout public.player_payout_details;
  snapshot jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_currency NOT IN ('ZAR','USD') THEN
    RAISE EXCEPTION 'Invalid withdrawal';
  END IF;

  SELECT currency, player_id INTO v_saved_currency, v_player_id FROM public.player_profiles WHERE id = auth.uid();
  IF v_saved_currency IS NULL OR p_currency <> v_saved_currency THEN
    RAISE EXCEPTION 'Wallet currency is locked to the account';
  END IF;
  IF v_player_id IS NULL OR upper(btrim(v_player_id)) <> upper(btrim(coalesce(p_player_id, ''))) THEN
    RAISE EXCEPTION 'Player ID does not match your account';
  END IF;

  SELECT * INTO payout FROM public.player_payout_details WHERE user_id = auth.uid();
  IF p_currency = 'ZAR' THEN
    IF payout.user_id IS NULL OR btrim(payout.bank_name) = '' OR btrim(payout.account_holder) = '' OR btrim(payout.account_number) = '' THEN
      RAISE EXCEPTION 'Bank details are incomplete';
    END IF;
    snapshot := jsonb_build_object(
      'method', 'bank',
      'player_id', v_player_id,
      'bank_name', btrim(payout.bank_name),
      'account_holder', btrim(payout.account_holder),
      'account_number', btrim(payout.account_number)
    );
  ELSE
    IF payout.user_id IS NULL OR (btrim(payout.paypal_email) = '' AND btrim(payout.volet_id) = '') THEN
      RAISE EXCEPTION 'PayPal or Volet details are required';
    END IF;
    snapshot := jsonb_build_object(
      'method', 'paypal_or_volet',
      'player_id', v_player_id,
      'paypal_email', nullif(btrim(payout.paypal_email), ''),
      'volet_id', nullif(btrim(payout.volet_id), '')
    );
  END IF;

  IF p_currency = 'USD' THEN
    SELECT wallet_balance_usd INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE;
  ELSE
    SELECT wallet_balance INTO v_balance FROM public.player_profiles WHERE id = auth.uid() FOR UPDATE;
  END IF;
  IF coalesce(v_balance, 0) < p_amount THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  IF EXISTS (SELECT 1 FROM public.withdrawal_requests WHERE user_id = auth.uid() AND status IN ('pending','approved')) THEN
    RAISE EXCEPTION 'An active withdrawal request already exists';
  END IF;

  INSERT INTO public.withdrawal_requests (user_id, amount, currency, payout_details)
  VALUES (auth.uid(), p_amount, p_currency, snapshot)
  RETURNING * INTO created_request;
  RETURN created_request;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.request_withdrawal(numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(numeric, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.confirm_withdrawal(p_request_id uuid, p_player_id text)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  req public.withdrawal_requests;
  v_player_id text;
  result public.withdrawal_requests;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;

  SELECT * INTO req FROM public.withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF req.id IS NULL OR req.status NOT IN ('pending','approved') THEN
    RAISE EXCEPTION 'Request is not pending';
  END IF;

  SELECT player_id INTO v_player_id FROM public.player_profiles WHERE id = req.user_id;
  IF v_player_id IS NULL OR upper(btrim(v_player_id)) <> upper(btrim(coalesce(p_player_id, ''))) THEN
    RAISE EXCEPTION 'Player ID does not match this withdrawal request';
  END IF;

  IF req.status = 'pending' THEN
    PERFORM public.approve_withdrawal(p_request_id);
  END IF;
  result := public.complete_withdrawal(p_request_id);
  RETURN result;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.confirm_withdrawal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_withdrawal(uuid, text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'withdrawal_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.withdrawal_requests;
  END IF;
END $$;
