/*
# Reset group contribution rounds after distribution

1. Summary
- Updates the existing group wallet distribution RPC.
- After a successful clan or team wallet distribution, removes that group's contribution rows so the next funding round starts with a clean contribution list.

2. Modified behavior
- `distribute_group_wallet(text, uuid, jsonb)` keeps its existing authorization, payout, retained-balance, and distribution-history behavior.
- For a clan, rows in `clan_wallet_contributions` for the distributed clan are deleted only after recipient payouts and wallet balance updates succeed.
- For a team, rows in `team_wallet_contributions` for the distributed team are deleted only after recipient payouts and wallet balance updates succeed.
- The wallet's retained balance is preserved; only the contribution ledger for the completed round is reset.
- Existing rows in `wallet_distributions` remain available as distribution history.

3. Security
- The function remains `SECURITY DEFINER` with `search_path = public`.
- Only the authenticated group owner may distribute funds.
- Execute access remains limited to the `authenticated` role; `PUBLIC` and `anon` remain revoked.

4. Important notes
- The reset is part of the same database transaction as the distribution. If any payout or validation fails, the contribution rows are not cleared.
- No tables, columns, existing wallet balances, or distribution history are removed.
*/

CREATE OR REPLACE FUNCTION public.distribute_group_wallet(
  p_source_type text,
  p_source_id uuid,
  p_allocations jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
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
  v_distributable := round(v_balance * 0.90, 2);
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
$func$;

REVOKE EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) TO authenticated;