/*
# Route group wallet payouts to each player's own currency

1. Problem
- Clan and team payouts were always credited to the recipient's ZAR balance, even for players whose account is in USD. USD players therefore saw nothing in their USD wallet.
- Payouts were also attributed to the group owner's transaction history instead of the recipient.

2. Changes
- `distribute_group_wallet(text, uuid, jsonb)` now credits each recipient in their own account currency (ZAR or USD).
- When the group wallet currency differs from the recipient's currency, the amount is converted with the stored live USD/ZAR rate (`admin_settings` key `usd_zar_rate`).
- Wallet transaction rows are linked to the recipient and record the currency and conversion details.
- New `set_usd_zar_rate(numeric)` function stores the live rate. It is callable only by the server (service role) and only accepts rates between 1 and 100.

3. Security
- The rate is never taken from the browser. It is written only by the server-side refresh function.
- `set_usd_zar_rate` has EXECUTE revoked from PUBLIC, anon, and authenticated, and granted to service_role only.
- Distribution authorization, the 90%/100% pool rules, and contribution reset are unchanged.

4. Notes
- Conversion fails with a clear error if a conversion is needed and no rate has been stored yet.
- Existing balances are not changed by this migration.
*/

CREATE OR REPLACE FUNCTION public.set_usd_zar_rate(p_rate numeric)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
IF p_rate IS NULL OR p_rate < 1 OR p_rate > 100 THEN RAISE EXCEPTION 'Invalid exchange rate'; END IF;
INSERT INTO public.admin_settings (key, value, updated_at)
VALUES ('usd_zar_rate', p_rate::text, now())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.set_usd_zar_rate(numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_usd_zar_rate(numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.distribute_group_wallet(p_source_type text, p_source_id uuid, p_allocations jsonb DEFAULT NULL::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
v_caller uuid := auth.uid();
v_balance numeric;
v_distributable numeric;
v_allocations jsonb;
v_allocation jsonb;
v_total numeric := 0;
v_recipient_name text;
v_amount numeric;
v_recipient_id uuid;
v_recipient_currency text;
v_group_currency text;
v_credit_amount numeric;
v_credit_rate numeric;
v_rate numeric;
v_occurred text;
BEGIN
IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authorized'; END IF;
IF p_source_type NOT IN ('clan', 'team') THEN RAISE EXCEPTION 'Invalid wallet'; END IF;
v_occurred := to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY • HH24:MI');

IF p_source_type = 'clan' THEN
IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_source_id AND owner_id = v_caller) THEN RAISE EXCEPTION 'Not authorized'; END IF;
SELECT wallet_balance INTO v_balance FROM public.community_clans WHERE id = p_source_id FOR UPDATE;
ELSE
IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_source_id AND owner_id = v_caller) THEN RAISE EXCEPTION 'Not authorized'; END IF;
SELECT wallet_balance INTO v_balance FROM public.community_teams WHERE id = p_source_id FOR UPDATE;
END IF;

IF v_balance IS NULL OR v_balance <= 0 THEN RAISE EXCEPTION 'No funds to distribute'; END IF;

v_group_currency := public.group_wallet_currency(p_source_type, p_source_id);
v_rate := (SELECT value::numeric FROM public.admin_settings WHERE key = 'usd_zar_rate');

IF p_allocations IS NULL OR jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
v_allocations := public._compute_fair_distribution(p_source_type, p_source_id, v_balance);
ELSE
v_allocations := p_allocations;
END IF;

IF jsonb_typeof(v_allocations) <> 'array' OR jsonb_array_length(v_allocations) = 0 THEN RAISE EXCEPTION 'No distribution recipients'; END IF;

FOR v_allocation IN SELECT * FROM jsonb_array_elements(v_allocations) LOOP
v_total := v_total + (v_allocation->>'amount')::numeric;
END LOOP;
v_distributable := round(v_balance, 2);
IF v_total > v_distributable THEN RAISE EXCEPTION 'Distribution exceeds distributable pool'; END IF;

FOR v_allocation IN SELECT * FROM jsonb_array_elements(v_allocations) LOOP
v_recipient_name := trim(v_allocation->>'name');
v_amount := (v_allocation->>'amount')::numeric;
IF v_recipient_name IS NULL OR v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Invalid distribution'; END IF;
SELECT id, currency INTO v_recipient_id, v_recipient_currency FROM public.player_profiles WHERE lower(username) = lower(v_recipient_name) LIMIT 1;
IF v_recipient_id IS NOT NULL THEN
v_credit_amount := v_amount;
v_credit_rate := NULL;
IF v_recipient_currency IS DISTINCT FROM v_group_currency THEN
IF v_rate IS NULL THEN RAISE EXCEPTION 'Exchange rate unavailable'; END IF;
v_credit_rate := v_rate;
IF v_group_currency = 'ZAR' AND v_recipient_currency = 'USD' THEN v_credit_amount := round(v_amount / v_rate, 2);
ELSIF v_group_currency = 'USD' AND v_recipient_currency = 'ZAR' THEN v_credit_amount := round(v_amount * v_rate, 2);
ELSE RAISE EXCEPTION 'Unsupported currency conversion';
END IF;
END IF;

IF v_recipient_currency = 'USD' THEN
UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + v_credit_amount, updated_at = now() WHERE id = v_recipient_id;
ELSE
UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_credit_amount, updated_at = now() WHERE id = v_recipient_id;
END IF;

INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, description, occurred_at, accent, currency, conversion_rate, conversion_base_currency)
SELECT v_recipient_id, pp.player_id, pp.game_tag, 'credit', v_credit_amount, 'Distribution',
CASE WHEN v_credit_rate IS NULL THEN 'Group wallet distribution' ELSE 'Group wallet distribution · converted from ' || v_amount || ' ' || v_group_currency || ' at ' || v_credit_rate END,
v_occurred, 'green', v_recipient_currency, v_credit_rate, CASE WHEN v_credit_rate IS NULL THEN NULL ELSE v_group_currency END
FROM public.player_profiles pp WHERE pp.id = v_recipient_id;
END IF;
INSERT INTO public.wallet_distributions (source_type, source_id, from_user_id, to_user_id, recipient_name, amount)
VALUES (p_source_type, p_source_id, v_caller, v_recipient_id, v_recipient_name, v_amount);
END LOOP;

IF p_source_type = 'clan' THEN
UPDATE public.community_clans SET wallet_balance = wallet_balance - v_total WHERE id = p_source_id;
DELETE FROM public.clan_wallet_contributions WHERE clan_id = p_source_id;
ELSE
UPDATE public.community_teams SET wallet_balance = wallet_balance - v_total WHERE id = p_source_id;
DELETE FROM public.team_wallet_contributions WHERE team_id = p_source_id;
END IF;

RETURN jsonb_build_object('success', true, 'distributed', v_total, 'retained', round(v_balance - v_total, 2));
END;
$function$;
