/*
# Group wallets follow the leader's currency and convert contributions

1. Summary
- A clan or team wallet is now always in the currency of its leader (clan owner or team captain), read live from the leader's profile.
- Contributions from players in another currency are converted using the live rate passed in, with the 2.5% admin fee applied to the converted amount.

2. New function
- `group_wallet_currency(p_group_type, p_group_id)` returns the leader's currency ('ZAR' or 'USD'), or null if the group has no leader or the leader has no currency.

3. Changed function
- `convert_group_contribution` now takes the base currency from the leader's currency instead of the group's entry fee currency. It raises an error if the leader's currency is not set.

4. Table changes
- `clan_wallet_contributions` and `team_wallet_contributions` gain `payer_amount`, the original amount the player paid in their own currency. Existing rows keep this empty.

5. Removed
- `contribute_to_wallet` is dropped. It credited groups without converting currency, so it bypassed the conversion rule. Nothing in the app calls it.

6. Security
- `group_wallet_currency` is executable only by signed-in users.
*/

ALTER TABLE public.clan_wallet_contributions ADD COLUMN IF NOT EXISTS payer_amount numeric;
ALTER TABLE public.team_wallet_contributions ADD COLUMN IF NOT EXISTS payer_amount numeric;

CREATE OR REPLACE FUNCTION public.group_wallet_currency(p_group_type text, p_group_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT pp.currency
  FROM public.player_profiles pp
  WHERE pp.id = (
    CASE
      WHEN p_group_type = 'clan' THEN (SELECT c.owner_id FROM public.community_clans c WHERE c.id = p_group_id)
      WHEN p_group_type = 'team' THEN (SELECT t.owner_id FROM public.community_teams t WHERE t.id = p_group_id)
    END
  )
$function$;

REVOKE EXECUTE ON FUNCTION public.group_wallet_currency(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_wallet_currency(text, uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.contribute_to_wallet(uuid, uuid, uuid, numeric, text);

CREATE OR REPLACE FUNCTION public.convert_group_contribution(p_group_type text, p_group_id uuid, p_amount numeric, p_reason text DEFAULT NULL::text, p_exchange_rate numeric DEFAULT NULL::numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
v_user_id uuid := auth.uid();
v_player_currency text;
v_base_currency text;
v_personal_balance numeric;
v_base_amount numeric;
v_gross_base_amount numeric;
v_admin_fee numeric := 0;
v_rate numeric := 1;
v_reason text := coalesce(nullif(trim(p_reason), ''), 'Group wallet contribution');
v_player_id text;
v_game_tag text;
v_group_name text;
v_occurred text := to_char(now() AT TIME ZONE 'Africa/Johannesburg', 'DD Mon YYYY • HH24:MI');
BEGIN
IF v_user_id IS NULL OR p_group_type NOT IN ('clan', 'team') OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 THEN
RAISE EXCEPTION 'Invalid contribution';
END IF;

SELECT currency, player_id, game_tag,
CASE WHEN currency = 'USD' THEN wallet_balance_usd ELSE wallet_balance END
INTO v_player_currency, v_player_id, v_game_tag, v_personal_balance
FROM public.player_profiles WHERE id = v_user_id FOR UPDATE;
IF v_player_currency NOT IN ('ZAR', 'USD') THEN RAISE EXCEPTION 'Wallet currency is not configured'; END IF;
IF v_personal_balance IS NULL OR v_personal_balance < p_amount THEN RAISE EXCEPTION 'Insufficient funds'; END IF;

IF p_group_type = 'clan' THEN
SELECT name INTO v_group_name FROM public.community_clans WHERE id = p_group_id FOR UPDATE;
IF v_group_name IS NULL OR NOT EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = p_group_id AND (c.owner_id = v_user_id OR EXISTS (SELECT 1 FROM public.clan_members m WHERE m.clan_id = c.id AND m.user_id = v_user_id))) THEN
RAISE EXCEPTION 'Not a group member';
END IF;
ELSE
SELECT name INTO v_group_name FROM public.community_teams WHERE id = p_group_id FOR UPDATE;
IF v_group_name IS NULL OR NOT EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = p_group_id AND (t.owner_id = v_user_id OR EXISTS (SELECT 1 FROM public.strike_squad_members m WHERE m.team_id = t.id AND m.user_id = v_user_id))) THEN
RAISE EXCEPTION 'Not a group member';
END IF;
END IF;

v_base_currency := public.group_wallet_currency(p_group_type, p_group_id);
IF v_base_currency IS NULL OR v_base_currency NOT IN ('ZAR', 'USD') THEN RAISE EXCEPTION 'Group wallet currency is not set'; END IF;

IF v_player_currency = v_base_currency THEN
v_rate := 1;
v_gross_base_amount := round(p_amount, 2);
ELSE
IF p_exchange_rate IS NULL OR p_exchange_rate <= 0 OR p_exchange_rate > 10000 THEN RAISE EXCEPTION 'Invalid exchange rate'; END IF;
v_rate := p_exchange_rate;
IF v_player_currency = 'USD' AND v_base_currency = 'ZAR' THEN v_gross_base_amount := round(p_amount * v_rate, 2);
ELSIF v_player_currency = 'ZAR' AND v_base_currency = 'USD' THEN v_gross_base_amount := round(p_amount / v_rate, 2);
ELSE RAISE EXCEPTION 'Unsupported currency conversion'; END IF;
v_admin_fee := round(v_gross_base_amount * 0.025, 2);
END IF;
v_base_amount := round(v_gross_base_amount - v_admin_fee, 2);
IF v_base_amount <= 0 THEN RAISE EXCEPTION 'Contribution is too small after fees'; END IF;

IF v_player_currency = 'USD' THEN UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd - p_amount, updated_at = now() WHERE id = v_user_id;
ELSE UPDATE public.player_profiles SET wallet_balance = wallet_balance - p_amount, updated_at = now() WHERE id = v_user_id; END IF;

IF p_group_type = 'clan' THEN
UPDATE public.community_clans SET wallet_balance = wallet_balance + v_base_amount WHERE id = p_group_id;
INSERT INTO public.clan_wallet_contributions (clan_id, user_id, amount, reason, payer_currency, base_currency, exchange_rate, gross_base_amount, admin_fee, payer_amount) VALUES (p_group_id, v_user_id, v_base_amount, v_reason, v_player_currency, v_base_currency, v_rate, v_gross_base_amount, v_admin_fee, p_amount);
ELSE
UPDATE public.community_teams SET wallet_balance = wallet_balance + v_base_amount WHERE id = p_group_id;
INSERT INTO public.team_wallet_contributions (team_id, user_id, amount, reason, payer_currency, base_currency, exchange_rate, gross_base_amount, admin_fee, payer_amount) VALUES (p_group_id, v_user_id, v_base_amount, v_reason, v_player_currency, v_base_currency, v_rate, v_gross_base_amount, v_admin_fee, p_amount);
END IF;

INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency, conversion_rate, conversion_base_currency, conversion_admin_fee)
VALUES (v_user_id, v_player_id, v_game_tag, 'debit', p_amount, 'Group Contribution', CASE WHEN v_admin_fee > 0 THEN 'Currency conversion + 2.5% admin fee' ELSE 'Group contribution' END, v_reason || ' · ' || v_group_name || CASE WHEN v_admin_fee > 0 THEN ' · Converted ' || v_gross_base_amount || ' ' || v_base_currency || ', admin fee ' || v_admin_fee || ' ' || v_base_currency ELSE '' END, v_occurred, 'red', v_player_currency, v_rate, v_base_currency, v_admin_fee);

IF v_admin_fee > 0 THEN
UPDATE public.admin_wallet SET balance = balance + v_admin_fee, updated_at = now() WHERE currency = v_base_currency;
INSERT INTO public.admin_wallet_entries (currency, amount, tag, source_id, details) VALUES (v_base_currency, v_admin_fee, '2.5% currency conversion fee', p_group_id::text, v_group_name || ' · ' || p_amount || ' ' || v_player_currency || ' → ' || v_gross_base_amount || ' ' || v_base_currency || ' at ' || v_rate);
END IF;

RETURN jsonb_build_object('success', true, 'payer_amount', p_amount, 'payer_currency', v_player_currency, 'base_amount', v_base_amount, 'base_currency', v_base_currency, 'gross_base_amount', v_gross_base_amount, 'admin_fee', v_admin_fee, 'exchange_rate', v_rate);
END;
$function$;
