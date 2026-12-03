/*
# Remove the 5% non-contributor share from clan payouts

1. Changed Functions
- `_compute_fair_distribution` now gives clan payouts 100% of the balance to contributors, split by contribution percentage.
- Team payouts are unchanged: 5% is still reserved for non-contributing team members.

2. Behaviour
- Clan members who have not contributed receive nothing from clan payouts.
- If a clan has no contributions, the payout produces no allocations and the balance stays in the wallet.

3. Security
- No table, policy, or grant changes. The function keeps its existing privileges.

4. Important Notes
- Only the calculation changes; `distribute_group_wallet` and the wallet currency routing are not modified.
- This change is forward-only and does not alter past payouts.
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
  v_non_contrib_pool := CASE WHEN p_group_type = 'clan' THEN 0 ELSE round(v_distributable * 0.05, 2) END;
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

  IF v_non_contrib_pool > 0 THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'username', m.username)), '[]'::jsonb)
    INTO v_non_contrib_members
    FROM public.strike_squad_members m
    WHERE m.team_id = p_group_id AND m.user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.team_wallet_contributions c WHERE c.team_id = p_group_id AND c.user_id = m.user_id);

    v_non_contrib_count := jsonb_array_length(v_non_contrib_members);
    IF v_non_contrib_count > 0 THEN
      v_per_non_contrib := round(v_non_contrib_pool / v_non_contrib_count, 2);
      FOR v_nr IN SELECT * FROM jsonb_array_elements(v_non_contrib_members) LOOP
        v_name := COALESCE(v_nr.value->>'username', 'Member');
        v_allocations := v_allocations || jsonb_build_object('name', v_name, 'amount', v_per_non_contrib, 'share_type', 'entitlement', 'percentage', round((1.0 / v_non_contrib_count) * 100, 1));
      END LOOP;
    END IF;
  END IF;

  RETURN v_allocations;
END;
$function$;
