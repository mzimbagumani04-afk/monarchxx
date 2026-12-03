/*
# Sub-admin tournament approval and 15% commission routing

1. New Tables
- `sub_admin_wallets`: one row per sub-admin with a ZAR balance and a USD balance.
- `sub_admin_wallet_entries`: immutable ledger of every credit to a sub-admin wallet.

2. Modified Tables
- `homepage_tournaments.approval_status`: 'pending', 'approved' or 'rejected'. Existing tournaments are approved.
- Tournaments created by a sub-admin are forced to 'pending' by a database trigger, and `created_by` is set to that sub-admin.

3. Commission routing (every paid entry)
- Each paid entry (solo or team/clan) routes 15% of the entry fee.
- Tournaments created by an admin: the full 15% goes to the admin wallet.
- Tournaments created by a sub-admin: 9% goes to the sub-admin wallet and 6% goes to the admin wallet.

4. Functions
- `set_tournament_approval(text, text)`: admin-only RPC to approve or reject a tournament.
- Internal trigger functions gate entries to approved tournaments and route commission.

5. Security
- RLS enabled on both wallet tables. Sub-admins read only their own rows; admins read all rows. No browser write access.
- Pending tournaments are visible only to their creator and admins.
- Only admins can change approval status.
- Internal functions are not callable by anon or authenticated.

6. Important Notes
- Entries to a pending or rejected tournament are rejected by the database.
- Commission is recorded at entry time, in the currency of the entry.
*/

CREATE TABLE IF NOT EXISTS public.sub_admin_wallets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance_zar numeric(12,2) NOT NULL DEFAULT 0,
  balance_usd numeric(12,2) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sub_admin_wallet_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  currency text NOT NULL CHECK (currency IN ('ZAR', 'USD')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  tag text NOT NULL,
  source_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sub_admin_wallet_entries_user_idx ON public.sub_admin_wallet_entries (user_id, created_at DESC);

ALTER TABLE public.sub_admin_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sub_admin_wallet_entries ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sub_admin_wallets TO authenticated;
GRANT SELECT ON public.sub_admin_wallet_entries TO authenticated;

DROP POLICY IF EXISTS "select_own_or_admin_sub_admin_wallets" ON public.sub_admin_wallets;
CREATE POLICY "select_own_or_admin_sub_admin_wallets" ON public.sub_admin_wallets FOR SELECT
  TO authenticated USING (user_id = auth.uid() OR public.is_app_admin());

DROP POLICY IF EXISTS "select_own_or_admin_sub_admin_wallet_entries" ON public.sub_admin_wallet_entries;
CREATE POLICY "select_own_or_admin_sub_admin_wallet_entries" ON public.sub_admin_wallet_entries FOR SELECT
  TO authenticated USING (user_id = auth.uid() OR public.is_app_admin());

ALTER TABLE public.homepage_tournaments ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved';
ALTER TABLE public.homepage_tournaments DROP CONSTRAINT IF EXISTS homepage_tournaments_approval_status_check;
ALTER TABLE public.homepage_tournaments ADD CONSTRAINT homepage_tournaments_approval_status_check CHECK (approval_status IN ('pending', 'approved', 'rejected'));

DROP POLICY IF EXISTS "shared_select_homepage_tournaments" ON public.homepage_tournaments;
DROP POLICY IF EXISTS "anon_select_approved_homepage_tournaments" ON public.homepage_tournaments;
CREATE POLICY "anon_select_approved_homepage_tournaments" ON public.homepage_tournaments FOR SELECT
  TO anon USING (approval_status = 'approved');
DROP POLICY IF EXISTS "auth_select_visible_homepage_tournaments" ON public.homepage_tournaments;
CREATE POLICY "auth_select_visible_homepage_tournaments" ON public.homepage_tournaments FOR SELECT
  TO authenticated USING (approval_status = 'approved' OR created_by = auth.uid() OR public.is_app_admin());

CREATE OR REPLACE FUNCTION public.guard_homepage_tournament_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF public.is_sub_admin() THEN
      NEW.approval_status := 'pending';
      NEW.created_by := auth.uid();
    ELSE
      NEW.approval_status := 'approved';
    END IF;
  ELSIF NEW.approval_status IS DISTINCT FROM OLD.approval_status AND NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Only admins can change tournament approval';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_homepage_tournament_approval() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_homepage_tournament_approval ON public.homepage_tournaments;
CREATE TRIGGER guard_homepage_tournament_approval
  BEFORE INSERT OR UPDATE ON public.homepage_tournaments
  FOR EACH ROW EXECUTE FUNCTION public.guard_homepage_tournament_approval();

CREATE OR REPLACE FUNCTION public.route_tournament_commission(p_tournament_id text, p_entry_id text, p_fee numeric, p_currency text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_creator uuid;
  v_is_sub boolean := false;
  v_sub_share numeric := 0;
  v_admin_share numeric;
BEGIN
  IF coalesce(p_fee, 0) <= 0 THEN RETURN; END IF;

  SELECT created_by INTO v_creator FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF v_creator IS NOT NULL THEN
    v_is_sub := EXISTS (SELECT 1 FROM public.sub_admins WHERE user_id = v_creator);
  END IF;

  v_admin_share := round(p_fee * 0.15, 2);

  IF v_is_sub THEN
    v_sub_share := round(p_fee * 0.09, 2);
    v_admin_share := v_admin_share - v_sub_share;

    INSERT INTO public.sub_admin_wallets (user_id) VALUES (v_creator) ON CONFLICT (user_id) DO NOTHING;
    IF p_currency = 'USD' THEN
      UPDATE public.sub_admin_wallets SET balance_usd = balance_usd + v_sub_share, updated_at = now() WHERE user_id = v_creator;
    ELSE
      UPDATE public.sub_admin_wallets SET balance_zar = balance_zar + v_sub_share, updated_at = now() WHERE user_id = v_creator;
    END IF;
    INSERT INTO public.sub_admin_wallet_entries (user_id, currency, amount, tag, source_id)
    VALUES (v_creator, CASE WHEN p_currency = 'USD' THEN 'USD' ELSE 'ZAR' END, v_sub_share, 'Tournament commission (9%)', p_entry_id);
  END IF;

  PERFORM public.add_admin_wallet_fee(
    CASE WHEN p_currency = 'USD' THEN 'USD' ELSE 'ZAR' END,
    v_admin_share,
    CASE WHEN v_is_sub THEN 'Sub-admin tournament commission (6%)' ELSE 'Tournament commission (15%)' END,
    p_entry_id
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.route_tournament_commission(text, text, numeric, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.gate_and_route_solo_entry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_fee numeric;
  v_status text;
  v_currency text;
BEGIN
  SELECT entry_fee, approval_status INTO v_fee, v_status FROM public.homepage_tournaments WHERE id = NEW.tournament_id;
  IF v_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'This tournament is not open for entries.';
  END IF;
  SELECT coalesce(currency, 'ZAR') INTO v_currency FROM public.player_profiles WHERE id = NEW.user_id;
  PERFORM public.route_tournament_commission(NEW.tournament_id, NEW.id::text, coalesce(v_fee, 0), v_currency);
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.gate_and_route_solo_entry() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gate_and_route_solo_entry ON public.player_tournament_entries;
CREATE TRIGGER gate_and_route_solo_entry
  AFTER INSERT ON public.player_tournament_entries
  FOR EACH ROW EXECUTE FUNCTION public.gate_and_route_solo_entry();

CREATE OR REPLACE FUNCTION public.gate_and_route_group_entry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_fee numeric;
  v_status text;
BEGIN
  SELECT entry_fee, approval_status INTO v_fee, v_status FROM public.homepage_tournaments WHERE id = NEW.tournament_id;
  IF v_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'This tournament is not open for entries.';
  END IF;
  PERFORM public.route_tournament_commission(NEW.tournament_id, NEW.id::text, coalesce(v_fee, 0), 'ZAR');
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.gate_and_route_group_entry() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gate_and_route_group_entry ON public.group_tournament_entries;
CREATE TRIGGER gate_and_route_group_entry
  AFTER INSERT ON public.group_tournament_entries
  FOR EACH ROW EXECUTE FUNCTION public.gate_and_route_group_entry();

CREATE OR REPLACE FUNCTION public.set_tournament_approval(p_tournament_id text, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_status NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'Status must be approved or rejected'; END IF;
  UPDATE public.homepage_tournaments SET approval_status = p_status WHERE id = p_tournament_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_tournament_approval(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_tournament_approval(text, text) TO authenticated;
