/*
# Player payment method selection for deposits and withdrawals

1. Changes to existing tables
- `player_payout_details`: add `crypto_address text` column (nullable) so players can store a crypto wallet address for withdrawals.
- `withdrawal_requests`: add `payout_method text` column (nullable) to record which payout method the player chose (bank, paypal_or_volet, crypto).

2. Changes to functions
- `request_withdrawal`: add `p_payout_method text` parameter. When provided and = 'crypto', validate that the player has a crypto_address and store a crypto snapshot in payout_details. Otherwise fall back to the existing bank/paypal_or_volet logic.
  - The function signature changes from (p_amount, p_currency, p_player_id) to (p_amount, p_currency, p_player_id, p_payout_method).
  - p_payout_method defaults to NULL, meaning the function auto-selects based on currency (ZAR→bank, USD→paypal_or_volet) for backward compatibility.

3. Security
- No new tables. No RLS changes.
- The existing RLS on player_payout_details and withdrawal_requests is unchanged.
- The function remains SECURITY DEFINER with fixed search_path.

4. Important notes
- For ZAR players: payout_method can be 'bank' (default) or 'crypto'.
- For USD players: payout_method can be 'paypal_or_volet' (default) or 'crypto'.
- When crypto is selected, the payout_details snapshot includes the crypto_address.
- The deposit side does not need DB changes — deposit_accounts already supports any method text. Admin adds crypto deposit accounts (e.g. method='crypto') and they appear automatically.
*/

-- 1. Add crypto_address to player_payout_details
ALTER TABLE player_payout_details
  ADD COLUMN IF NOT EXISTS crypto_address text NOT NULL DEFAULT '';

-- 2. Add payout_method to withdrawal_requests
ALTER TABLE withdrawal_requests
  ADD COLUMN IF NOT EXISTS payout_method text;

-- 3. Update request_withdrawal to accept payout_method
CREATE OR REPLACE FUNCTION public.request_withdrawal(p_amount numeric, p_currency text, p_player_id text, p_payout_method text DEFAULT NULL)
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
  v_daily_limit numeric;
  v_used_today numeric;
  v_method text;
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

  -- Determine effective method: use provided method, or auto-select by currency
  v_method := COALESCE(
    NULLIF(btrim(p_payout_method), ''),
    CASE WHEN p_currency = 'ZAR' THEN 'bank' ELSE 'paypal_or_volet' END
  );

  IF v_method = 'crypto' THEN
    IF payout.user_id IS NULL OR btrim(payout.crypto_address) = '' THEN
      RAISE EXCEPTION 'Crypto wallet address is required';
    END IF;
    snapshot := jsonb_build_object(
      'method', 'crypto',
      'player_id', v_player_id,
      'crypto_address', btrim(payout.crypto_address)
    );
  ELSIF p_currency = 'ZAR' THEN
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

  SELECT NULLIF(btrim(value), '')::numeric INTO v_daily_limit FROM public.admin_settings WHERE key = 'withdrawal_daily_limit_' || p_currency;
  IF v_daily_limit IS NOT NULL AND v_daily_limit > 0 THEN
    SELECT coalesce(sum(amount), 0) INTO v_used_today FROM public.withdrawal_requests
    WHERE user_id = auth.uid() AND currency = p_currency AND status <> 'declined'
    AND requested_at >= date_trunc('day', now() AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'Africa/Johannesburg';
    IF v_used_today + p_amount > v_daily_limit THEN
      RAISE EXCEPTION 'Daily withdrawal limit exceeded';
    END IF;
  END IF;

  INSERT INTO public.withdrawal_requests (user_id, amount, currency, payout_details, payout_method)
  VALUES (auth.uid(), p_amount, p_currency, snapshot, v_method)
  RETURNING * INTO created_request;
  RETURN created_request;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.request_withdrawal(numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(numeric, text, text, text) TO authenticated;
