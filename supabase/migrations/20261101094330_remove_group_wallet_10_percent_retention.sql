/*
# Remove 10% retention from group wallet distributions

1. Changed Functions
- `_compute_fair_distribution(text, uuid, numeric)` now uses the full wallet balance as the distributable pool instead of 90% of it.
- `distribute_group_wallet(text, uuid, jsonb)` now allows the full wallet balance to be distributed instead of capping payouts at 90%.

2. Unchanged Behavior
- The 5% reserved for non-contributing members is still split out of the pool first, then the rest is split by contribution percentage.
- Authorization, payout crediting, distribution history, and contribution reset behavior are unchanged.

3. Security
- No table, policy, or grant changes. Both functions keep their existing SECURITY DEFINER settings and permissions.

4. Important Notes
- Future distributions will leave a zero balance in the clan or team wallet, apart from rounding cents.
- Distributions made before this migration are not changed.
*/

CREATE OR REPLACE FUNCTION public._compute_fair_distribution(p_group_type text, p_group_id uuid, p_balance numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
v_contributions jsonb;
v_total_contrib numeric := 0;
v_distributable numeric;
v_non_contrib_pool numeric;
v_contrib_pool numeric;
v_non_contrib_count int;
v_per_non_contrib numeric;
v_allocations jsonb := '[]'::jsonb;
v_row record;
v_contrib_pct numeric;
v_amount numeric;
v_non_contrib_members jsonb;
v_nr record;
v_name text;
BEGIN
IF p_balance <= 0 THEN RETURN '[]'::jsonb; END IF;
v_distributable := round(p_balance, 2);
v_non_contrib_pool := round(v_distributable * 0.05, 2);
v_contrib_pool := round(v_distributable - v_non_contrib_pool, 2);

IF p_group_type = 'clan' THEN
SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', c.user_id, 'amount', c.amount)), '[]'::jsonb)
INTO v_contributions
FROM (SELECT user_id, sum(amount) as amount FROM public.clan_wallet_contributions WHERE clan_id = p_group_id GROUP BY user_id) c;
ELSE
SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', c.user_id, 'amount', c.amount)), '[]'::jsonb)
INTO v_contributions
FROM (SELECT user_id, sum(amount) as amount FROM public.team_wallet_contributions WHERE team_id = p_group_id GROUP BY user_id) c;
END IF;

FOR v_row IN SELECT * FROM jsonb_array_elements(v_contributions) LOOP
v_total_contrib := v_total_contrib + (v_row.value->>'amount')::numeric;
END LOOP;

IF v_total_contrib > 0 THEN
FOR v_row IN SELECT * FROM jsonb_array_elements(v_contributions) LOOP
SELECT username INTO v_name FROM public.player_profiles WHERE id = (v_row.value->>'user_id')::uuid LIMIT 1;
IF v_name IS NULL THEN v_name := 'Member'; END IF;
v_contrib_pct := (v_row.value->>'amount')::numeric / v_total_contrib;
v_amount := round(v_contrib_pool * v_contrib_pct, 2);
v_allocations := v_allocations || jsonb_build_object('name', v_name, 'amount', v_amount, 'share_type', 'contribution', 'percentage', round(v_contrib_pct * 100, 1));
END LOOP;
END IF;

IF p_group_type = 'clan' THEN
SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'username', m.username)), '[]'::jsonb)
INTO v_non_contrib_members
FROM public.clan_members m
WHERE m.clan_id = p_group_id AND m.user_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM public.clan_wallet_contributions c WHERE c.clan_id = p_group_id AND c.user_id = m.user_id);
ELSE
SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'username', m.username)), '[]'::jsonb)
INTO v_non_contrib_members
FROM public.strike_squad_members m
WHERE m.team_id = p_group_id AND m.user_id IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM public.team_wallet_contributions c WHERE c.team_id = p_group_id AND c.user_id = m.user_id);
END IF;

v_non_contrib_count := jsonb_array_length(v_non_contrib_members);
IF v_non_contrib_count > 0 AND v_non_contrib_pool > 0 THEN
v_per_non_contrib := round(v_non_contrib_pool / v_non_contrib_count, 2);
FOR v_nr IN SELECT * FROM jsonb_array_elements(v_non_contrib_members) LOOP
v_name := COALESCE(v_nr.value->>'username', 'Member');
v_allocations := v_allocations || jsonb_build_object('name', v_name, 'amount', v_per_non_contrib, 'share_type', 'entitlement', 'percentage', round((1.0 / v_non_contrib_count) * 100, 1));
END LOOP;
END IF;
RETURN v_allocations;
END;
$function$;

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
SELECT id INTO v_recipient_id FROM public.player_profiles WHERE lower(username) = lower(v_recipient_name) LIMIT 1;
IF v_recipient_id IS NOT NULL THEN
UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_amount, updated_at = now() WHERE id = v_recipient_id;
INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent)
VALUES ('credit', v_amount, 'Distribution', 'Group wallet distribution', v_occurred, 'green');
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
