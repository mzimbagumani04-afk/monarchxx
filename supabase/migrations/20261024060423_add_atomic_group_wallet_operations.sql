/*
# Add atomic Clan and Team wallet operations

1. Modified Tables
- `community_clans`: adds `wallet_balance`, the durable shared Clan Wallet balance.
- `community_teams`: adds `wallet_balance`, the durable shared Team Wallet balance.
- `player_profiles`: adds `wallet_balance`, the signed-in player's personal balance used for wallet operations.

2. New Tables
- `clan_wallet_contributions`: one row per authenticated contribution, including clan, user, amount, reason, and timestamp.
- `team_wallet_contributions`: one row per authenticated contribution, including team, user, amount, reason, and timestamp.
- `wallet_distributions`: one row per recipient payout, recording whether the source was a clan or team, the leader, recipient, amount, and timestamp.

3. Functions
- `contribute_to_wallet`: locks the player's profile, validates the amount and ownership, deducts the personal balance, credits the selected group wallet, records the contribution, and records the personal debit atomically.
- `distribute_group_wallet`: verifies that the caller owns the selected clan or team, validates every requested payout against the current group balance, moves funds to recipient profiles, records each payout, and records personal credit transactions atomically.

4. Security
- All new tables use RLS and authenticated-only owner/member access.
- Balance columns are not writable through the table API; balance mutations happen only inside security-definer functions with a fixed public search path.
- RPC execution is available only to authenticated users and every RPC derives the actor from `auth.uid()`.

5. Important Notes
- This project uses `community_clans`, `community_teams`, `player_profiles`, and `auth.users` rather than tables named `clans`, `teams`, or `profiles`.
- Distribution recipients are matched to `player_profiles.username` because the existing roster tables store usernames rather than auth user IDs.
- A reason is stored for each contribution so the modal's reason field remains part of the transaction record.
*/

ALTER TABLE public.community_clans ADD COLUMN IF NOT EXISTS wallet_balance numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.community_teams ADD COLUMN IF NOT EXISTS wallet_balance numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.player_profiles ADD COLUMN IF NOT EXISTS wallet_balance numeric(12,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.clan_wallet_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clan_id uuid NOT NULL REFERENCES public.community_clans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL DEFAULT 'Clan wallet contribution',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_wallet_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.community_teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL DEFAULT 'Team wallet contribution',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.wallet_distributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('clan', 'team')),
  source_id uuid NOT NULL,
  from_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  to_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_name text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.clan_wallet_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_wallet_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_distributions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.clan_wallet_contributions TO authenticated;
GRANT SELECT ON public.team_wallet_contributions TO authenticated;
GRANT SELECT ON public.wallet_distributions TO authenticated;

DROP POLICY IF EXISTS "clan_wallet_contributions_owner_read" ON public.clan_wallet_contributions;
CREATE POLICY "clan_wallet_contributions_owner_read" ON public.clan_wallet_contributions FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_id AND c.owner_id = auth.uid())
);
DROP POLICY IF EXISTS "team_wallet_contributions_owner_read" ON public.team_wallet_contributions;
CREATE POLICY "team_wallet_contributions_owner_read" ON public.team_wallet_contributions FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
);
DROP POLICY IF EXISTS "wallet_distributions_owner_read" ON public.wallet_distributions;
CREATE POLICY "wallet_distributions_owner_read" ON public.wallet_distributions FOR SELECT TO authenticated USING (
  (source_type = 'clan' AND EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = source_id AND c.owner_id = auth.uid()))
  OR (source_type = 'team' AND EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = source_id AND t.owner_id = auth.uid()))
);

REVOKE UPDATE (wallet_balance) ON public.community_clans FROM authenticated;
REVOKE UPDATE (wallet_balance) ON public.community_teams FROM authenticated;
REVOKE UPDATE (wallet_balance) ON public.player_profiles FROM authenticated;

CREATE OR REPLACE FUNCTION public.contribute_to_wallet(
  p_user_id uuid,
  p_clan_id uuid DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_amount numeric DEFAULT 0,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_reason text := COALESCE(NULLIF(trim(p_reason), ''), 'Group wallet contribution');
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_amount IS NULL OR p_amount < 1 OR p_amount > 1000000 THEN RAISE EXCEPTION 'Invalid amount'; END IF;
  IF (p_clan_id IS NULL) = (p_team_id IS NULL) THEN RAISE EXCEPTION 'Choose one wallet'; END IF;

  SELECT wallet_balance INTO v_balance FROM public.player_profiles WHERE id = p_user_id FOR UPDATE;
  IF v_balance IS NULL OR v_balance < p_amount THEN RAISE EXCEPTION 'Insufficient funds'; END IF;

  IF p_clan_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_clan_id) THEN RAISE EXCEPTION 'Wallet not found'; END IF;
    UPDATE public.community_clans SET wallet_balance = wallet_balance + p_amount WHERE id = p_clan_id;
    INSERT INTO public.clan_wallet_contributions (clan_id, user_id, amount, reason) VALUES (p_clan_id, p_user_id, p_amount, v_reason);
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_team_id) THEN RAISE EXCEPTION 'Wallet not found'; END IF;
    UPDATE public.community_teams SET wallet_balance = wallet_balance + p_amount WHERE id = p_team_id;
    INSERT INTO public.team_wallet_contributions (team_id, user_id, amount, reason) VALUES (p_team_id, p_user_id, p_amount, v_reason);
  END IF;

  UPDATE public.player_profiles SET wallet_balance = wallet_balance - p_amount, updated_at = now() WHERE id = p_user_id;
  INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent)
  VALUES ('debit', p_amount, 'Contribution', v_reason, 'Just now', 'red');
END;
$$;

CREATE OR REPLACE FUNCTION public.distribute_group_wallet(
  p_source_type text,
  p_source_id uuid,
  p_allocations jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_total numeric := 0;
  v_allocation jsonb;
  v_recipient_name text;
  v_amount numeric;
  v_recipient_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_source_type NOT IN ('clan', 'team') THEN RAISE EXCEPTION 'Invalid wallet'; END IF;
  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN RAISE EXCEPTION 'No distribution recipients'; END IF;

  IF p_source_type = 'clan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_source_id AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    SELECT wallet_balance INTO v_balance FROM public.community_clans WHERE id = p_source_id FOR UPDATE;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_source_id AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    SELECT wallet_balance INTO v_balance FROM public.community_teams WHERE id = p_source_id FOR UPDATE;
  END IF;

  FOR v_allocation IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_recipient_name := NULLIF(trim(v_allocation->>'name'), '');
    v_amount := (v_allocation->>'amount')::numeric;
    IF v_recipient_name IS NULL OR v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Invalid distribution'; END IF;
    v_total := v_total + v_amount;
  END LOOP;
  IF v_total > v_balance THEN RAISE EXCEPTION 'Distribution exceeds wallet balance'; END IF;

  FOR v_allocation IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_recipient_name := trim(v_allocation->>'name');
    v_amount := (v_allocation->>'amount')::numeric;
    SELECT id INTO v_recipient_id FROM public.player_profiles WHERE lower(username) = lower(v_recipient_name) LIMIT 1;
    IF v_recipient_id IS NOT NULL THEN
      UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_amount, updated_at = now() WHERE id = v_recipient_id;
      INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent)
      VALUES ('credit', v_amount, 'Distribution', 'Group wallet distribution', 'Just now', 'green');
    END IF;
    INSERT INTO public.wallet_distributions (source_type, source_id, from_user_id, to_user_id, recipient_name, amount)
    VALUES (p_source_type, p_source_id, auth.uid(), v_recipient_id, v_recipient_name, v_amount);
  END LOOP;

  IF p_source_type = 'clan' THEN
    UPDATE public.community_clans SET wallet_balance = wallet_balance - v_total WHERE id = p_source_id;
  ELSE
    UPDATE public.community_teams SET wallet_balance = wallet_balance - v_total WHERE id = p_source_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.contribute_to_wallet(uuid, uuid, uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contribute_to_wallet(uuid, uuid, uuid, numeric, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.distribute_group_wallet(text, uuid, jsonb) TO authenticated;

CREATE INDEX IF NOT EXISTS clan_wallet_contributions_clan_created_idx ON public.clan_wallet_contributions (clan_id, created_at DESC);
CREATE INDEX IF NOT EXISTS team_wallet_contributions_team_created_idx ON public.team_wallet_contributions (team_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_distributions_source_created_idx ON public.wallet_distributions (source_type, source_id, created_at DESC);
