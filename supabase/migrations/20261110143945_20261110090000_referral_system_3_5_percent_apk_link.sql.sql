/*
# Referral System: 3.5% earnings, APK download link, live updates

## Summary

Upgrades the existing referral system from 1.5% to 3.5% commission on referred users' withdrawals.
Adds automatic referral linking on signup via URL query parameter.
Hooks referral earnings processing into the withdrawal completion flow.
Adds detailed referral status RPC returning referred users list.
Publishes referral_earnings to realtime for live updates.

## Changes

### 1. Update referral rate from 1.5% to 3.5%
- Replaces `process_referral_earnings`: now calculates 3.5% of withdrawal amount.

### 2. Hook into withdrawal completion
- Modifies `complete_withdrawal` to call `process_referral_earnings` after a successful withdrawal.

### 3. Link referral on signup
- New RPC `link_referral_on_signup(p_referral_code text)`: called during registration.
  Verifies referral code is active, prevents self-referral, sets `referred_by` on profile.

### 4. Detailed referral status with referred users
- New RPC `get_referral_details(p_player_id uuid)`: returns code, active status, total earnings,
  referred count, and list of referred users with earnings and withdrawal counts.

### 5. Realtime on referral_earnings
- Adds `referral_earnings` to the realtime publication for live updates.

### Security
- `link_referral_on_signup`: authenticated only.
- `get_referral_details`: authenticated only (player sees own, admin sees all).
- `process_referral_earnings`: SECURITY DEFINER, authenticated only.
*/

-- ============================================================
-- 1. UPDATE REFERRAL RATE TO 3.5%
-- ============================================================

CREATE OR REPLACE FUNCTION public.process_referral_earnings(
  p_withdrawal_id uuid,
  p_user_id uuid,
  p_amount numeric,
  p_currency text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referrer_id uuid;
  v_referral_link_active boolean;
  v_tournament_count integer;
  v_current_month text;
  v_earnings numeric(12,2);
  v_profile_status text;
  v_referrer_currency text;
  v_player_id text;
BEGIN
  SELECT referred_by INTO v_referrer_id FROM public.player_profiles WHERE id = p_user_id;
  IF v_referrer_id IS NULL THEN
    RETURN;
  END IF;

  SELECT is_active INTO v_referral_link_active FROM public.referral_links WHERE referrer_id = v_referrer_id;
  IF v_referral_link_active IS NULL OR v_referral_link_active = false THEN
    RETURN;
  END IF;

  SELECT status INTO v_profile_status FROM public.app_profiles WHERE id = v_referrer_id;
  IF v_profile_status IS NULL OR v_profile_status = 'suspended' OR v_profile_status = 'banned' THEN
    RETURN;
  END IF;

  v_current_month := to_char(now(), 'YYYY-MM');
  SELECT count(*) INTO v_tournament_count FROM public.player_tournament_entries pe
  WHERE pe.player_id = v_referrer_id
    AND to_char(pe.created_at, 'YYYY-MM') = v_current_month;

  IF v_tournament_count < 4 THEN
    SELECT count(*) INTO v_tournament_count FROM public.group_tournament_entries ge
    WHERE ge.leader_id = v_referrer_id
      AND to_char(ge.created_at, 'YYYY-MM') = v_current_month;

    IF v_tournament_count < 4 THEN
      RETURN;
    END IF;
  END IF;

  v_earnings := p_amount * 0.035;
  v_referrer_currency := 'ZAR';
  SELECT currency INTO v_referrer_currency FROM public.player_profiles WHERE id = v_referrer_id;

  INSERT INTO public.referral_earnings (referrer_id, referred_id, withdrawal_id, withdrawal_amount, earnings, currency, month, paid)
  VALUES (v_referrer_id, p_user_id, p_withdrawal_id, p_amount, v_earnings, p_currency, v_current_month, true);

  IF v_referrer_currency = 'USD' THEN
    UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + v_earnings, updated_at = now() WHERE id = v_referrer_id;
  ELSE
    UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_earnings, updated_at = now() WHERE id = v_referrer_id;
  END IF;

  SELECT player_id INTO v_player_id FROM public.player_profiles WHERE id = v_referrer_id;

  INSERT INTO public.wallet_transactions (user_id, player_id, direction, amount, title, tag, description, occurred_at, currency, accent)
  VALUES (
    v_referrer_id,
    v_player_id,
    'credit',
    v_earnings,
    'Referral Earnings',
    'Referral',
    '3.5% referral earnings from withdrawal',
    to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS'),
    p_currency,
    'gold'
  );

END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_referral_earnings(uuid, uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_referral_earnings(uuid, uuid, numeric, text) TO authenticated;

-- ============================================================
-- 2. HOOK INTO COMPLETE_WITHDRAWAL
-- ============================================================

CREATE OR REPLACE FUNCTION public.complete_withdrawal(p_request_id uuid)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
  updated_request public.withdrawal_requests;
  v_balance numeric;
  v_currency text;
  v_player_id text;
  v_game_tag text;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT wr.currency, pp.player_id, pp.game_tag,
    CASE WHEN wr.currency = 'USD' THEN pp.wallet_balance_usd ELSE pp.wallet_balance END
  INTO v_currency, v_player_id, v_game_tag, v_balance
  FROM public.withdrawal_requests wr
  JOIN public.player_profiles pp ON pp.id = wr.user_id
  WHERE wr.id = p_request_id
  FOR UPDATE;

  UPDATE public.withdrawal_requests
  SET status = 'successful', successful_at = now(), processed_at = now(), updated_at = now()
  WHERE id = p_request_id AND status = 'approved'
  RETURNING * INTO updated_request;

  IF updated_request.id IS NULL THEN
    RAISE EXCEPTION 'Request is not approved';
  END IF;

  IF v_balance IS NULL OR v_balance < updated_request.amount THEN
    RAISE EXCEPTION 'Insufficient balance for withdrawal';
  END IF;

  IF updated_request.currency = 'USD' THEN
    UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd - updated_request.amount, updated_at = now()
    WHERE id = updated_request.user_id;
  ELSE
    UPDATE public.player_profiles SET wallet_balance = wallet_balance - updated_request.amount, updated_at = now()
    WHERE id = updated_request.user_id;
  END IF;

  INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency)
  VALUES (updated_request.user_id, v_player_id, v_game_tag, 'debit', updated_request.amount, 'Withdrawal', 'Withdrawal', 'Successful withdrawal', 'Just now', 'red', updated_request.currency);

  PERFORM public.add_admin_wallet_fee(updated_request.currency, updated_request.fee_amount, 'Withdrawal fee', updated_request.id::text);

  -- Process referral earnings (3.5% of withdrawal amount)
  PERFORM public.process_referral_earnings(
    updated_request.id,
    updated_request.user_id,
    updated_request.amount,
    updated_request.currency
  );

  RETURN updated_request;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.complete_withdrawal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_withdrawal(uuid) TO authenticated;

-- ============================================================
-- 3. LINK REFERRAL ON SIGNUP
-- ============================================================

CREATE OR REPLACE FUNCTION public.link_referral_on_signup(p_referral_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referrer_id uuid;
  v_is_active boolean;
  v_current_uid uuid;
BEGIN
  v_current_uid := auth.uid();
  IF v_current_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT referrer_id, is_active INTO v_referrer_id, v_is_active
  FROM public.referral_links
  WHERE referral_code = upper(p_referral_code);

  IF v_referrer_id IS NULL THEN
    RETURN false;
  END IF;

  -- Prevent self-referral
  IF v_referrer_id = v_current_uid THEN
    RETURN false;
  END IF;

  -- Only link if referral link is active
  IF v_is_active = false THEN
    RETURN false;
  END IF;

  -- Set referred_by only if not already set
  UPDATE public.player_profiles
  SET referred_by = v_referrer_id
  WHERE id = v_current_uid AND referred_by IS NULL;

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.link_referral_on_signup(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_referral_on_signup(text) TO authenticated;

-- ============================================================
-- 4. DETAILED REFERRAL STATUS WITH REFERRED USERS
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_referral_details(p_player_id uuid)
RETURNS TABLE (
  referral_code text,
  is_active boolean,
  total_earnings numeric,
  referred_count bigint,
  activated_at timestamptz,
  referred_users json
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  v_is_admin := public.is_app_admin();
  IF p_player_id != auth.uid() AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT
    rl.referral_code,
    rl.is_active,
    COALESCE((SELECT sum(re.earnings) FROM public.referral_earnings re WHERE re.referrer_id = p_player_id), 0),
    (SELECT count(*) FROM public.player_profiles pp WHERE pp.referred_by = p_player_id),
    rl.activated_at,
    COALESCE((
      SELECT json_agg(json_build_object(
        'username', pp.username,
        'player_id', pp.player_id,
        'earnings', COALESCE((SELECT sum(re.earnings) FROM public.referral_earnings re WHERE re.referred_id = pp.id), 0),
        'joined_at', pp.updated_at,
        'withdrawal_count', (SELECT count(*) FROM public.withdrawal_requests wr WHERE wr.user_id = pp.id AND wr.status = 'successful')
      ))
      FROM public.player_profiles pp
      WHERE pp.referred_by = p_player_id
    ), '[]'::json)
  FROM public.referral_links rl
  WHERE rl.referrer_id = p_player_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_referral_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_details(uuid) TO authenticated;

-- ============================================================
-- 5. REALTIME ON REFERRAL_EARNINGS
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public'
    AND tablename = 'referral_earnings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.referral_earnings;
  END IF;
END
$$;
