-- Daily withdrawal limits per currency, read from admin_settings keys withdrawal_daily_limit_ZAR / withdrawal_daily_limit_USD.
-- A missing or blank setting means no limit. Usage counts non-declined requests since local midnight (Africa/Johannesburg).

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
v_daily_limit numeric;
v_used_today numeric;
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

SELECT NULLIF(btrim(value), '')::numeric INTO v_daily_limit FROM public.admin_settings WHERE key = 'withdrawal_daily_limit_' || p_currency;
IF v_daily_limit IS NOT NULL AND v_daily_limit > 0 THEN
SELECT coalesce(sum(amount), 0) INTO v_used_today FROM public.withdrawal_requests
WHERE user_id = auth.uid() AND currency = p_currency AND status <> 'declined'
AND requested_at >= date_trunc('day', now() AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'Africa/Johannesburg';
IF v_used_today + p_amount > v_daily_limit THEN
RAISE EXCEPTION 'Daily withdrawal limit exceeded';
END IF;
END IF;

INSERT INTO public.withdrawal_requests (user_id, amount, currency, payout_details)
VALUES (auth.uid(), p_amount, p_currency, snapshot)
RETURNING * INTO created_request;
RETURN created_request;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_withdrawal_limits()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
SELECT jsonb_object_agg(c.currency, jsonb_build_object(
  'limit', NULLIF(btrim(s.value), '')::numeric,
  'used_today', coalesce((
    SELECT sum(w.amount) FROM public.withdrawal_requests w
    WHERE w.user_id = auth.uid() AND w.currency = c.currency AND w.status <> 'declined'
    AND w.requested_at >= date_trunc('day', now() AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'Africa/Johannesburg'
  ), 0)
))
FROM (VALUES ('ZAR'), ('USD')) AS c(currency)
LEFT JOIN public.admin_settings s ON s.key = 'withdrawal_daily_limit_' || c.currency;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_withdrawal_limits() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_withdrawal_limits() TO authenticated;
