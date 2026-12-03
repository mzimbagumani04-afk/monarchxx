/*
# Add clan and team wallet systems

1. New Tables
- `clan_wallets` — stores the balance for each clan's shared wallet (one row per clan).
  Columns: id, clan_id, balance, created_at, updated_at.
- `clan_contributions` — records each contribution to a clan wallet.
  Columns: id, clan_id, contributor_name, contributor_user_id, amount, created_at.
- `clan_distributions` — records each distribution event and its breakdown.
  Columns: id, clan_id, recipient_name, amount, share_type ('contribution' or 'entitlement'), share_percentage, created_at.
- `team_wallets` — stores the balance for each team's shared wallet (one row per team).
  Columns: id, team_id, balance, created_at, updated_at.
- `team_contributions` — records each contribution to a team wallet.
  Columns: id, team_id, contributor_name, contributor_user_id, amount, created_at.
- `team_distributions` — records each distribution event and its breakdown.
  Columns: id, team_id, recipient_name, amount, share_type, share_percentage, created_at.

2. Security
- Enables RLS on all six tables.
- Grants CRUD to anon and authenticated (shared wallet model matching existing wallet_settings).
- Adds separate CRUD policies for both roles on all tables.

3. Important Notes
- Contributions deduct from the shared wallet_settings (global) balance and add to the clan/team wallet.
- Distributions reset the clan/team wallet balance to zero and log each recipient's share.
- Entitlement (5% from each contributor) is calculated for non-contributors who played (marked is_live).
- All tables use uuid PKs with gen_random_uuid() defaults.
*/

CREATE TABLE IF NOT EXISTS public.clan_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clan_id uuid NOT NULL UNIQUE,
  balance numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clan_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clan_id uuid NOT NULL,
  contributor_name text NOT NULL,
  contributor_user_id text,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clan_distributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clan_id uuid NOT NULL,
  recipient_name text NOT NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  share_type text NOT NULL DEFAULT 'contribution',
  share_percentage numeric(5,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL UNIQUE,
  balance numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL,
  contributor_name text NOT NULL,
  contributor_user_id text,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_distributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL,
  recipient_name text NOT NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  share_type text NOT NULL DEFAULT 'contribution',
  share_percentage numeric(5,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.clan_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clan_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clan_distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_distributions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_wallets TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_contributions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_distributions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_wallets TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_contributions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_distributions TO anon, authenticated;

DROP POLICY IF EXISTS "shared_crud_clan_wallets" ON public.clan_wallets;
CREATE POLICY "shared_select_clan_wallets" ON public.clan_wallets FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "shared_insert_clan_wallets" ON public.clan_wallets FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "shared_update_clan_wallets" ON public.clan_wallets FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "shared_delete_clan_wallets" ON public.clan_wallets FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_clan_contributions" ON public.clan_contributions;
CREATE POLICY "shared_select_clan_contributions" ON public.clan_contributions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "shared_insert_clan_contributions" ON public.clan_contributions FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "shared_update_clan_contributions" ON public.clan_contributions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "shared_delete_clan_contributions" ON public.clan_contributions FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_clan_distributions" ON public.clan_distributions;
CREATE POLICY "shared_select_clan_distributions" ON public.clan_distributions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "shared_insert_clan_distributions" ON public.clan_distributions FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "shared_update_clan_distributions" ON public.clan_distributions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "shared_delete_clan_distributions" ON public.clan_distributions FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_team_wallets" ON public.team_wallets;
CREATE POLICY "shared_select_team_wallets" ON public.team_wallets FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "shared_insert_team_wallets" ON public.team_wallets FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "shared_update_team_wallets" ON public.team_wallets FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "shared_delete_team_wallets" ON public.team_wallets FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_team_contributions" ON public.team_contributions;
CREATE POLICY "shared_select_team_contributions" ON public.team_contributions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "shared_insert_team_contributions" ON public.team_contributions FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "shared_update_team_contributions" ON public.team_contributions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "shared_delete_team_contributions" ON public.team_contributions FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_team_distributions" ON public.team_distributions;
CREATE POLICY "shared_select_team_distributions" ON public.team_distributions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "shared_insert_team_distributions" ON public.team_distributions FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "shared_update_team_distributions" ON public.team_distributions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "shared_delete_team_distributions" ON public.team_distributions FOR DELETE TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS clan_contributions_clan_id_idx ON public.clan_contributions (clan_id);
CREATE INDEX IF NOT EXISTS clan_distributions_clan_id_idx ON public.clan_distributions (clan_id);
CREATE INDEX IF NOT EXISTS team_contributions_team_id_idx ON public.team_contributions (team_id);
CREATE INDEX IF NOT EXISTS team_distributions_team_id_idx ON public.team_distributions (team_id);
