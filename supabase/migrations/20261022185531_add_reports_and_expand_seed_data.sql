/*
# Add admin reports, ban metadata, and expanded seed data

1. New Tables
- `admin_reports` stores player-submitted reports: reporter name, reported user, reason, status, and timestamp.

2. Modified Tables
- `admin_users` gets `ban_reason` (text, nullable) and `banned_at` (timestamptz, nullable) to track ban context on the Bans page.

3. Seed Data
- Adds 5 more sample users with varied statuses (Active, Banned, Shadow banned, Restricted, Investigating).
- Adds 4 sample reports with different reasons and statuses.
- Adds 3 more sample transactions.
- Adds 2 more log entries.

4. Security
- New table gets RLS + shared CRUD policies (anon + authenticated, no-login owner workspace).
- Existing tables keep their current grants and policies.
*/

ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS ban_reason text,
  ADD COLUMN IF NOT EXISTS banned_at timestamptz;

CREATE TABLE IF NOT EXISTS public.admin_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter text NOT NULL,
  reported_user text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'Pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_reports ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_reports TO anon, authenticated;

DROP POLICY IF EXISTS "shared_select_admin_reports" ON public.admin_reports;
CREATE POLICY "shared_select_admin_reports" ON public.admin_reports FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_admin_reports" ON public.admin_reports;
CREATE POLICY "shared_insert_admin_reports" ON public.admin_reports FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_admin_reports" ON public.admin_reports;
CREATE POLICY "shared_update_admin_reports" ON public.admin_reports FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_admin_reports" ON public.admin_reports;
CREATE POLICY "shared_delete_admin_reports" ON public.admin_reports FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.admin_users (id, display_name, initials, risk_label, risk_percent, meter_percent, status, ban_reason, banned_at)
VALUES
  ('venomz-99', 'VenomZ_99', 'VZ', 'CHEAT SUSPECT', 88, 90, 'Active', null, null),
  ('silentblade', 'SilentBlade', 'SB', 'REPORTED', 45, 30, 'Banned', 'Aimbot detected in CODM BR match', '2026-10-20T14:30:00Z'),
  ('ragexquit', 'RageX_Quit', 'RX', 'TOXIC BEHAVIOR', 72, 55, 'Shadow banned', 'Repeated toxic chat violations', '2026-10-19T09:15:00Z'),
  ('shadowking', 'ShadowKing_88', 'SK', 'REPORTED', 38, 20, 'Restricted', null, null),
  ('frostbite', 'FrostBite', 'FB', 'NONE', 10, 5, 'Active', null, null)
ON CONFLICT (id) DO NOTHING;

-- Update existing banned/shadow users with ban reasons
UPDATE public.admin_users SET ban_reason = 'Cheating violation flagged by anti-cheat', banned_at = '2026-10-21T18:00:00Z' WHERE id = 'playerx-77' AND status = 'Banned';
UPDATE public.admin_users SET ban_reason = 'Behavior review pending', banned_at = '2026-10-21T12:00:00Z' WHERE id = 'nightops-21' AND status = 'Shadow banned';

INSERT INTO public.admin_reports (reporter, reported_user, reason, status)
SELECT seed.reporter, seed.reported_user, seed.reason, seed.status
FROM (VALUES
  ('FrostBite', 'PlayerX_77', 'Aimbot - tracking through walls in CODM BR', 'Pending'),
  ('VenomZ_99', 'NightOps_21', 'Toxic behavior - harassment in voice chat', 'Investigating'),
  ('ShadowKing_88', 'GhostKiller', 'Suspected wallhack in PUBG Mobile', 'Pending'),
  ('FrostBite', 'RageX_Quit', 'Intentional feeding and griefing teammates', 'Resolved')
) AS seed(reporter, reported_user, reason, status)
WHERE NOT EXISTS (SELECT 1 FROM public.admin_reports);

INSERT INTO public.admin_transactions (transaction_type, subject, amount, status)
SELECT seed.transaction_type, seed.subject, seed.amount, seed.status
FROM (VALUES
  ('Deposit', 'VenomZ_99', 100.00, 'Completed'),
  ('Withdrawal', 'SilentBlade', 75.00, 'Pending'),
  ('Prize Payout', 'CODM MP', 500.00, 'Completed')
) AS seed(transaction_type, subject, amount, status)
WHERE NOT EXISTS (SELECT 1 FROM public.admin_transactions LIMIT 7);

INSERT INTO public.admin_logs (message, detail)
SELECT seed.message, seed.detail
FROM (VALUES
  ('Report filed against PlayerX_77 by FrostBite', 'Report #001'),
  ('User VenomZ_99 joined the platform', 'Welcome')
) AS seed(message, detail)
WHERE NOT EXISTS (SELECT 1 FROM public.admin_logs LIMIT 11);

CREATE INDEX IF NOT EXISTS admin_reports_status_idx ON public.admin_reports (status);
CREATE INDEX IF NOT EXISTS admin_reports_created_at_idx ON public.admin_reports (created_at DESC);
