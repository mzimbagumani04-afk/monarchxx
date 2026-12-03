/*
# Add clan/team entry fee, auto-distribution votes, and fair distribution rules

## Summary
Adds a leader-posted entry fee to clans and teams, a voting system that
auto-distributes the group wallet when 60%+ of members vote yes, and updates
the distribution logic so 10% stays in the group wallet, the rest is split by
contribution percentage, and 5% of the distributable pool is reserved for
non-contributing members.

## 1. New Columns (community_clans & community_teams)
- entry_fee_amount numeric (default 0) — the posted entry fee amount.
- entry_fee_currency text (default 'ZAR') — 'ZAR' or 'USD'.
- entry_fee_posted_at timestamptz (nullable) — when the leader last posted.
- entry_fee_posted_by uuid (nullable) — the leader who posted it.

## 2. New Tables
- clan_vote_distribution — one vote per clan member for auto-distribution.
- team_vote_distribution — same structure for teams.

## 3. New / Modified RPCs
- set_group_entry_fee — leader-only, sets the entry fee.
- vote_auto_distribution — member votes; auto-distributes at 60%+ yes.
- get_group_vote_status — returns current tally.
- _compute_fair_distribution — internal helper for fair allocations.
- distribute_group_wallet — REPLACED. Returns jsonb. 10% stays in wallet,
  90% distributed (5% to non-contributors, 95% by contribution share).

## 4. Security
- RLS on both vote tables; members read all votes, insert/update own only.
- Grants to authenticated.
- SECURITY DEFINER RPCs with REVOKE from PUBLIC/anon.
*/

-- Drop old distribute_group_wallet (void return) so we can replace with jsonb return
DROP FUNCTION IF EXISTS public.distribute_group_wallet(text, uuid, jsonb);

-- ============================================================
-- 1. Add entry fee columns to clans and teams
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_clans' AND column_name='entry_fee_amount') THEN
    ALTER TABLE public.community_clans ADD COLUMN entry_fee_amount numeric NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_clans' AND column_name='entry_fee_currency') THEN
    ALTER TABLE public.community_clans ADD COLUMN entry_fee_currency text NOT NULL DEFAULT 'ZAR';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_clans' AND column_name='entry_fee_posted_at') THEN
    ALTER TABLE public.community_clans ADD COLUMN entry_fee_posted_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_clans' AND column_name='entry_fee_posted_by') THEN
    ALTER TABLE public.community_clans ADD COLUMN entry_fee_posted_by uuid;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_teams' AND column_name='entry_fee_amount') THEN
    ALTER TABLE public.community_teams ADD COLUMN entry_fee_amount numeric NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_teams' AND column_name='entry_fee_currency') THEN
    ALTER TABLE public.community_teams ADD COLUMN entry_fee_currency text NOT NULL DEFAULT 'ZAR';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_teams' AND column_name='entry_fee_posted_at') THEN
    ALTER TABLE public.community_teams ADD COLUMN entry_fee_posted_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='community_teams' AND column_name='entry_fee_posted_by') THEN
    ALTER TABLE public.community_teams ADD COLUMN entry_fee_posted_by uuid;
  END IF;
END $$;

-- ============================================================
-- 2. Create vote tables
-- ============================================================
CREATE TABLE IF NOT EXISTS public.clan_vote_distribution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clan_id uuid NOT NULL REFERENCES public.community_clans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  vote text NOT NULL CHECK (vote IN ('yes', 'no')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clan_id, user_id)
);
ALTER TABLE public.clan_vote_distribution ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.team_vote_distribution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.community_teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  vote text NOT NULL CHECK (vote IN ('yes', 'no')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);
ALTER TABLE public.team_vote_distribution ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 3. Grants + RLS policies for vote tables
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_vote_distribution TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_vote_distribution TO authenticated;

DROP POLICY IF EXISTS "clan_vote_select" ON public.clan_vote_distribution;
CREATE POLICY "clan_vote_select" ON public.clan_vote_distribution
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.clan_members m WHERE m.clan_id = clan_vote_distribution.clan_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "clan_vote_insert" ON public.clan_vote_distribution;
CREATE POLICY "clan_vote_insert" ON public.clan_vote_distribution
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.clan_members m WHERE m.clan_id = clan_vote_distribution.clan_id AND m.user_id = auth.uid())
    )
  );
DROP POLICY IF EXISTS "clan_vote_update" ON public.clan_vote_distribution;
CREATE POLICY "clan_vote_update" ON public.clan_vote_distribution
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "clan_vote_delete" ON public.clan_vote_distribution;
CREATE POLICY "clan_vote_delete" ON public.clan_vote_distribution
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "team_vote_select" ON public.team_vote_distribution;
CREATE POLICY "team_vote_select" ON public.team_vote_distribution
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.strike_squad_members m WHERE m.team_id = team_vote_distribution.team_id AND m.user_id = auth.uid())
  );
DROP POLICY IF EXISTS "team_vote_insert" ON public.team_vote_distribution;
CREATE POLICY "team_vote_insert" ON public.team_vote_distribution
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.strike_squad_members m WHERE m.team_id = team_vote_distribution.team_id AND m.user_id = auth.uid())
    )
  );
DROP POLICY IF EXISTS "team_vote_update" ON public.team_vote_distribution;
CREATE POLICY "team_vote_update" ON public.team_vote_distribution
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "team_vote_delete" ON public.team_vote_distribution;
CREATE POLICY "team_vote_delete" ON public.team_vote_distribution
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ============================================================
-- 4. set_group_entry_fee RPC (leader-only)
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_group_entry_fee(
  p_group_type text, p_group_id uuid, p_amount numeric, p_currency text DEFAULT 'ZAR'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $func$
DECLARE v_caller uuid := auth.uid();
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_group_type NOT IN ('clan', 'team') THEN RAISE EXCEPTION 'Invalid group type'; END IF;
  IF p_amount IS NULL OR p_amount < 0 OR p_amount > 10000000 THEN RAISE EXCEPTION 'Invalid amount'; END IF;
  IF p_currency NOT IN ('ZAR', 'USD') THEN RAISE EXCEPTION 'Invalid currency'; END IF;

  IF p_group_type = 'clan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_group_id AND owner_id = v_caller) THEN
      RAISE EXCEPTION 'Only the clan leader can set the entry fee';
    END IF;
    UPDATE public.community_clans
      SET entry_fee_amount = p_amount, entry_fee_currency = p_currency,
          entry_fee_posted_at = now(), entry_fee_posted_by = v_caller
      WHERE id = p_group_id;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_group_id AND owner_id = v_caller) THEN
      RAISE EXCEPTION 'Only the team captain can set the entry fee';
    END IF;
    UPDATE public.community_teams
      SET entry_fee_amount = p_amount, entry_fee_currency = p_currency,
          entry_fee_posted_at = now(), entry_fee_posted_by = v_caller
      WHERE id = p_group_id;
  END IF;
  RETURN jsonb_build_object('success', true, 'amount', p_amount, 'currency', p_currency);
END;
$func$;
REVOKE EXECUTE ON FUNCTION public.set_group_entry_fee(text, uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_group_entry_fee(text, uuid, numeric, text) TO authenticated;

-- ============================================================
-- 5. get_group_vote_status RPC
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_group_vote_status(
  p_group_type text, p_group_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $func$
DECLARE v_yes int; v_no int; v_total_members int; v_pct numeric;
BEGIN
  IF p_group_type NOT IN ('clan', 'team') THEN RAISE EXCEPTION 'Invalid group type'; END IF;
  IF p_group_type = 'clan' THEN
    SELECT count(*) INTO v_yes FROM public.clan_vote_distribution WHERE clan_id = p_group_id AND vote = 'yes';
    SELECT count(*) INTO v_no FROM public.clan_vote_distribution WHERE clan_id = p_group_id AND vote = 'no';
    SELECT count(*) INTO v_total_members FROM public.clan_members WHERE clan_id = p_group_id;
  ELSE
    SELECT count(*) INTO v_yes FROM public.team_vote_distribution WHERE team_id = p_group_id AND vote = 'yes';
    SELECT count(*) INTO v_no FROM public.team_vote_distribution WHERE team_id = p_group_id AND vote = 'no';
    SELECT count(*) INTO v_total_members FROM public.strike_squad_members WHERE team_id = p_group_id;
  END IF;
  v_total_members := GREATEST(v_total_members, 1);
  v_pct := round((v_yes::numeric / v_total_members) * 100, 1);
  RETURN jsonb_build_object('yes_votes', v_yes, 'no_votes', v_no, 'total_members', v_total_members, 'yes_percentage', v_pct, 'threshold_reached', v_pct >= 60);
END;
$func$;
REVOKE EXECUTE ON FUNCTION public.get_group_vote_status(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_vote_status(text, uuid) TO authenticated;

-- ============================================================
-- 6. Internal helper: compute fair distribution allocations
-- ============================================================
CREATE OR REPLACE FUNCTION public._compute_fair_distribution(
  p_group_type text, p_group_id uuid, p_balance numeric
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $func$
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
  v_distributable := round(p_balance * 0.90, 2);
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
$func$;
REVOKE EXECUTE ON FUNCTION public._compute_fair_distribution(text, uuid, numeric) FROM PUBLIC, anon;

-- ============================================================
-- 7. Replace distribute_group_wallet with new rules
-- ============================================================
CREATE OR REPLACE FUNCTION public.distribute_group_wallet(
  p_source_type text, p_source_id uuid, p_allocations jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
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
  ELSE
    UPDATE public.community_teams SET wallet_balance = wallet_balance - v_total WHERE id = p_source_id;
  END IF;
  RETURN jsonb_build_object('success', true, 'distributed', v_total, 'retained', round(v_balance - v_total, 2));
END;
$func$;
REVOKE EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) TO authenticated;

-- ============================================================
-- 8. vote_auto_distribution RPC
-- ============================================================
CREATE OR REPLACE FUNCTION public.vote_auto_distribution(
  p_group_type text, p_group_id uuid, p_vote text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $func$
DECLARE
  v_caller uuid := auth.uid();
  v_yes int; v_no int; v_total_members int; v_pct numeric; v_threshold boolean;
  v_dist_result jsonb;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_group_type NOT IN ('clan', 'team') THEN RAISE EXCEPTION 'Invalid group type'; END IF;
  IF p_vote NOT IN ('yes', 'no') THEN RAISE EXCEPTION 'Invalid vote'; END IF;

  IF p_group_type = 'clan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = p_group_id AND c.owner_id = v_caller)
       AND NOT EXISTS (SELECT 1 FROM public.clan_members m WHERE m.clan_id = p_group_id AND m.user_id = v_caller) THEN
      RAISE EXCEPTION 'Not a clan member';
    END IF;
    INSERT INTO public.clan_vote_distribution (clan_id, user_id, vote)
      VALUES (p_group_id, v_caller, p_vote)
      ON CONFLICT (clan_id, user_id) DO UPDATE SET vote = EXCLUDED.vote, created_at = now();
    SELECT count(*) INTO v_yes FROM public.clan_vote_distribution WHERE clan_id = p_group_id AND vote = 'yes';
    SELECT count(*) INTO v_no FROM public.clan_vote_distribution WHERE clan_id = p_group_id AND vote = 'no';
    SELECT count(*) INTO v_total_members FROM public.clan_members WHERE clan_id = p_group_id;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = p_group_id AND t.owner_id = v_caller)
       AND NOT EXISTS (SELECT 1 FROM public.strike_squad_members m WHERE m.team_id = p_group_id AND m.user_id = v_caller) THEN
      RAISE EXCEPTION 'Not a team member';
    END IF;
    INSERT INTO public.team_vote_distribution (team_id, user_id, vote)
      VALUES (p_group_id, v_caller, p_vote)
      ON CONFLICT (team_id, user_id) DO UPDATE SET vote = EXCLUDED.vote, created_at = now();
    SELECT count(*) INTO v_yes FROM public.team_vote_distribution WHERE team_id = p_group_id AND vote = 'yes';
    SELECT count(*) INTO v_no FROM public.team_vote_distribution WHERE team_id = p_group_id AND vote = 'no';
    SELECT count(*) INTO v_total_members FROM public.strike_squad_members WHERE team_id = p_group_id;
  END IF;

  v_total_members := GREATEST(v_total_members, 1);
  v_pct := round((v_yes::numeric / v_total_members) * 100, 1);
  v_threshold := v_pct >= 60;

  IF v_threshold THEN
    v_dist_result := public.distribute_group_wallet(p_group_type, p_group_id, NULL);
    IF p_group_type = 'clan' THEN
      DELETE FROM public.clan_vote_distribution WHERE clan_id = p_group_id;
    ELSE
      DELETE FROM public.team_vote_distribution WHERE team_id = p_group_id;
    END IF;
  END IF;

  RETURN jsonb_build_object('yes_votes', v_yes, 'no_votes', v_no, 'total_members', v_total_members, 'yes_percentage', v_pct, 'threshold_reached', v_threshold, 'distributed', v_threshold AND v_dist_result IS NOT NULL);
END;
$func$;
REVOKE EXECUTE ON FUNCTION public.vote_auto_distribution(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vote_auto_distribution(text, uuid, text) TO authenticated;
