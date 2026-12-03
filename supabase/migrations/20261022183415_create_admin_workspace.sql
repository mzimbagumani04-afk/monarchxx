/*
# Create admin workspace data

1. New Tables
- `admin_tournaments` stores tournament names, types, player counts, prizes, and operational status.
- `admin_users` stores the review queue for high-risk players and their moderation state.
- `admin_logs` stores owner actions and other dashboard activity in chronological order.
- `admin_transactions` stores deposits, withdrawals, and prize payouts shown in the investigation panel.

2. Seed Data
- Adds the tournament rows, high-risk users, recent owner logs, and investigation transactions shown in the owner dashboard.
- Seed inserts are idempotent and will not duplicate existing records.

3. Security
- Enables row-level security on every new table.
- Grants the anonymous and authenticated application roles only the CRUD operations used by the dashboard.
- Uses four separate shared-workspace policies per table because this owner dashboard has no sign-in screen yet.

4. Important Notes
- This is a single shared owner workspace until authentication is added.
- Dashboard actions update these durable records instead of relying on browser-only state.
*/

CREATE TABLE IF NOT EXISTS public.admin_tournaments (
  id text PRIMARY KEY,
  name text NOT NULL,
  tournament_type text NOT NULL,
  players_current integer NOT NULL DEFAULT 0,
  players_max integer NOT NULL DEFAULT 0,
  prize numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Scheduled',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_users (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  initials text NOT NULL,
  risk_label text NOT NULL,
  risk_percent integer NOT NULL DEFAULT 0,
  meter_percent integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Under review',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_type text NOT NULL,
  subject text NOT NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_transactions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_tournaments TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_users TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_logs TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_transactions TO anon, authenticated;

DROP POLICY IF EXISTS "shared_select_admin_tournaments" ON public.admin_tournaments;
CREATE POLICY "shared_select_admin_tournaments" ON public.admin_tournaments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_admin_tournaments" ON public.admin_tournaments;
CREATE POLICY "shared_insert_admin_tournaments" ON public.admin_tournaments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_admin_tournaments" ON public.admin_tournaments;
CREATE POLICY "shared_update_admin_tournaments" ON public.admin_tournaments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_admin_tournaments" ON public.admin_tournaments;
CREATE POLICY "shared_delete_admin_tournaments" ON public.admin_tournaments FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_admin_users" ON public.admin_users;
CREATE POLICY "shared_select_admin_users" ON public.admin_users FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_admin_users" ON public.admin_users;
CREATE POLICY "shared_insert_admin_users" ON public.admin_users FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_admin_users" ON public.admin_users;
CREATE POLICY "shared_update_admin_users" ON public.admin_users FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_admin_users" ON public.admin_users;
CREATE POLICY "shared_delete_admin_users" ON public.admin_users FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_admin_logs" ON public.admin_logs;
CREATE POLICY "shared_select_admin_logs" ON public.admin_logs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_admin_logs" ON public.admin_logs;
CREATE POLICY "shared_insert_admin_logs" ON public.admin_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_admin_logs" ON public.admin_logs;
CREATE POLICY "shared_update_admin_logs" ON public.admin_logs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_admin_logs" ON public.admin_logs;
CREATE POLICY "shared_delete_admin_logs" ON public.admin_logs FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_admin_transactions" ON public.admin_transactions;
CREATE POLICY "shared_select_admin_transactions" ON public.admin_transactions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_admin_transactions" ON public.admin_transactions;
CREATE POLICY "shared_insert_admin_transactions" ON public.admin_transactions FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_admin_transactions" ON public.admin_transactions;
CREATE POLICY "shared_update_admin_transactions" ON public.admin_transactions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_admin_transactions" ON public.admin_transactions;
CREATE POLICY "shared_delete_admin_transactions" ON public.admin_transactions FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.admin_tournaments (id, name, tournament_type, players_current, players_max, prize, status)
VALUES
  ('codm-mp', 'CODM MP', 'Official', 32, 40, 500, 'Live'),
  ('codm-br', 'CODM BR', 'Official', 78, 100, 700, 'Live'),
  ('fortnite-friday', 'Fortnite Friday', 'Community', 18, 50, 300, 'Scheduled'),
  ('pubg-mobile', 'PUBG Mobile', 'Official', 6, 8, 400, 'Live')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.admin_users (id, display_name, initials, risk_label, risk_percent, meter_percent, status)
VALUES
  ('playerx-77', 'PlayerX_77', 'PX', 'CHEAT SUSPECT', 92, 92, 'Under review'),
  ('nightops-21', 'NightOps_21', 'N2', 'TOXIC BEHAVIOR', 78, 33, 'Under review'),
  ('ghostkiller', 'GhostKiller', 'GK', 'REPORTED', 65, 85, 'Under review')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.admin_logs (message, detail)
SELECT seed.message, seed.detail
FROM (VALUES
  ('Owner banned user #9832 for cheating', '2min ago'),
  ('Shadow ban applied to user #4410', '15min ago'),
  ('Tournament #112 ended and rewards distributed', NULL),
  ('Prize pool updated to R1,500', '1h ago'),
  ('Prize pool - CODM BR to $500.00', '31% • Payot 61 je / mire 20'),
  ('Prize pool updated to R1,500', '3h ago')
) AS seed(message, detail)
WHERE NOT EXISTS (SELECT 1 FROM public.admin_logs);

INSERT INTO public.admin_transactions (transaction_type, subject, amount, status)
SELECT seed.transaction_type, seed.subject, seed.amount, seed.status
FROM (VALUES
  ('Deposit', 'User #4410', 50.00, 'Pending'),
  ('Withdrawal', 'PlayerX_77', 20.00, 'Pending'),
  ('Withdrawal', 'PlayerX_77', 20.00, 'Pending'),
  ('Prize Payout', 'CODM BR', 500.00, 'Completed')
) AS seed(transaction_type, subject, amount, status)
WHERE NOT EXISTS (SELECT 1 FROM public.admin_transactions);

CREATE INDEX IF NOT EXISTS admin_logs_created_at_idx ON public.admin_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_transactions_created_at_idx ON public.admin_transactions (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_users_status_idx ON public.admin_users (status);
