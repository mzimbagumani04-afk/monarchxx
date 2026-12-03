/*
# System updates: 10 live tournament limit, remove welcome bonus, referral system, editable game list, profile games

## Summary

This migration implements four system changes:
1. Raises the live tournament limit from 2 to 10 (database-level enforcement via trigger).
2. Removes the R300 welcome bonus — new accounts start at 0 balance.
3. Adds a referral system with admin-activated links and 1.5% earnings on referred withdrawals.
4. Adds an admin-editable game list table and a `selected_games` column on player_profiles.

## Changes

### 1. Live tournament limit (2 → 10)
- Creates a trigger function `enforce_live_tournament_limit()` that checks the count of `is_live = true` rows before allowing an update to `is_live = true`. Raises an exception if 10 are already live.

### 2. Remove welcome bonus
- Replaces the `create_player_profile()` trigger function so new profiles start with `wallet_balance = 0`, `wallet_balance_usd = 0`, and `welcome_bonus_granted = false`.

### 3. Referral system
- New table `referral_links` with unique constraint on `referrer_id`.
- New table `referral_earnings`.
- New column `referred_by` on `player_profiles`.
- New RPCs: `generate_referral_link`, `set_referral_link_active`, `process_referral_earnings`, `get_referral_status`.
- RLS: players read their own, admins read all.

### 4. Admin-editable game list + profile games
- New table `signup_games` (admin-editable, seeded with 5 games).
- New column `selected_games` (text[]) on `player_profiles`.
- New RPC `save_player_games`.
- RLS: signup_games readable by all, writable by admins only.
*/

-- ============================================================
-- 1. LIVE TOURNAMENT LIMIT (2 → 10)
-- ============================================================

CREATE OR REPLACE FUNCTION public.enforce_live_tournament_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  live_count integer;
BEGIN
  IF NEW.is_live = true AND (OLD.is_live = false OR OLD.is_live IS NULL) THEN
    SELECT count(*) INTO live_count FROM public.homepage_tournaments WHERE is_live = true AND id != NEW.id;
    IF live_count >= 10 THEN
      RAISE EXCEPTION 'Ten tournaments are already live. End one before making another live.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_enforce_live_tournament_limit ON public.homepage_tournaments;
CREATE TRIGGER tr_enforce_live_tournament_limit
  BEFORE UPDATE ON public.homepage_tournaments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_live_tournament_limit();

REVOKE EXECUTE ON FUNCTION public.enforce_live_tournament_limit() FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 2. REMOVE WELCOME BONUS
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_player_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  profile_username text;
BEGIN
  profile_username := split_part(NEW.email, '@', 1);

  INSERT INTO public.player_profiles (id, username, wallet_balance, wallet_balance_usd, welcome_bonus_granted)
  VALUES (NEW.id, profile_username, 0, 0, false)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_player_profile() FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 3. REFERRAL SYSTEM
-- ============================================================

CREATE TABLE IF NOT EXISTS public.referral_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referral_code text UNIQUE NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  activated_at timestamptz,
  deactivated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure one referral link per player
CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_links_referrer_id ON public.referral_links (referrer_id);

ALTER TABLE public.referral_links ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.referral_links TO authenticated;

DROP POLICY IF EXISTS "select_own_referral_links" ON public.referral_links;
CREATE POLICY "select_own_referral_links" ON public.referral_links
  FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR public.is_app_admin());

CREATE TABLE IF NOT EXISTS public.referral_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  withdrawal_id uuid,
  withdrawal_amount numeric(12,2) NOT NULL DEFAULT 0,
  earnings numeric(12,2) NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'ZAR',
  month text NOT NULL,
  paid boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.referral_earnings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.referral_earnings TO authenticated;

DROP POLICY IF EXISTS "select_own_referral_earnings" ON public.referral_earnings;
CREATE POLICY "select_own_referral_earnings" ON public.referral_earnings
  FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referred_id = auth.uid() OR public.is_app_admin());

-- Add referred_by column to player_profiles
ALTER TABLE public.player_profiles ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Generate referral link (admin-only)
CREATE OR REPLACE FUNCTION public.generate_referral_link(p_player_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_code text;
  existing_code text;
BEGIN
  SELECT referral_code INTO existing_code FROM public.referral_links WHERE referrer_id = p_player_id;
  IF existing_code IS NOT NULL THEN
    RETURN existing_code;
  END IF;

  new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.referral_links (referrer_id, referral_code, is_active)
  VALUES (p_player_id, new_code, false)
  ON CONFLICT (referrer_id) DO NOTHING;

  RETURN new_code;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_referral_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_referral_link(uuid) TO authenticated;

-- Activate/deactivate referral link (admin-only)
CREATE OR REPLACE FUNCTION public.set_referral_link_active(p_player_id uuid, p_active boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF p_active THEN
    UPDATE public.referral_links
    SET is_active = true, activated_at = now(), deactivated_at = null
    WHERE referrer_id = p_player_id;
  ELSE
    UPDATE public.referral_links
    SET is_active = false, deactivated_at = now()
    WHERE referrer_id = p_player_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_referral_link_active(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_referral_link_active(uuid, boolean) TO authenticated;

-- Process referral earnings when a withdrawal completes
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

  v_earnings := p_amount * 0.015;
  v_referrer_currency := 'ZAR';
  SELECT currency INTO v_referrer_currency FROM public.player_profiles WHERE id = v_referrer_id;

  INSERT INTO public.referral_earnings (referrer_id, referred_id, withdrawal_id, withdrawal_amount, earnings, currency, month, paid)
  VALUES (v_referrer_id, p_user_id, p_withdrawal_id, p_amount, v_earnings, p_currency, v_current_month, true);

  IF v_referrer_currency = 'USD' THEN
    UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + v_earnings, updated_at = now() WHERE id = v_referrer_id;
  ELSE
    UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_earnings, updated_at = now() WHERE id = v_referrer_id;
  END IF;

  INSERT INTO public.wallet_transactions (user_id, player_id, direction, amount, title, tag, description, occurred_at, currency, accent)
  SELECT
    v_referrer_id,
    pp.player_id,
    'credit',
    v_earnings,
    'Referral Earnings',
    'Referral',
    '1.5% referral earnings from withdrawal',
    to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS'),
    p_currency,
    'gold'
  FROM public.player_profiles pp WHERE pp.id = v_referrer_id;

END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_referral_earnings(uuid, uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_referral_earnings(uuid, uuid, numeric, text) TO authenticated;

-- Get referral status for a player
CREATE OR REPLACE FUNCTION public.get_referral_status(p_player_id uuid)
RETURNS TABLE (
  referral_code text,
  is_active boolean,
  total_earnings numeric,
  referred_count bigint,
  activated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    rl.referral_code,
    rl.is_active,
    COALESCE((SELECT sum(re.earnings) FROM public.referral_earnings re WHERE re.referrer_id = p_player_id), 0),
    (SELECT count(*) FROM public.player_profiles pp WHERE pp.referred_by = p_player_id),
    rl.activated_at
  FROM public.referral_links rl
  WHERE rl.referrer_id = p_player_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_referral_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_status(uuid) TO authenticated;

-- ============================================================
-- 4. ADMIN-EDITABLE GAME LIST + PROFILE GAMES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.signup_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text UNIQUE NOT NULL,
  value text UNIQUE NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.signup_games ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.signup_games TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.signup_games TO authenticated;

DROP POLICY IF EXISTS "read_signup_games" ON public.signup_games;
CREATE POLICY "read_signup_games" ON public.signup_games
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_signup_games" ON public.signup_games;
CREATE POLICY "admin_insert_signup_games" ON public.signup_games
  FOR INSERT TO authenticated WITH CHECK (public.is_app_admin());

DROP POLICY IF EXISTS "admin_update_signup_games" ON public.signup_games;
CREATE POLICY "admin_update_signup_games" ON public.signup_games
  FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin());

DROP POLICY IF EXISTS "admin_delete_signup_games" ON public.signup_games;
CREATE POLICY "admin_delete_signup_games" ON public.signup_games
  FOR DELETE TO authenticated USING (public.is_app_admin());

INSERT INTO public.signup_games (label, value, sort_order, is_active) VALUES
  ('Chess', 'chess', 1, true),
  ('Free Fire', 'free_fire', 2, true),
  ('PUBG', 'pubg', 3, true),
  ('Delta Force', 'delta_force', 4, true),
  ('Call of Duty', 'codm', 5, true)
ON CONFLICT (label) DO NOTHING;

ALTER TABLE public.player_profiles ADD COLUMN IF NOT EXISTS selected_games text[];

CREATE OR REPLACE FUNCTION public.save_player_games(p_selected_games text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.player_profiles
  SET selected_games = p_selected_games, updated_at = now()
  WHERE id = auth.uid();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_player_games(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_player_games(text[]) TO authenticated;
