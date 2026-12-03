/*
# Create wallet war chest data

1. New Tables
- `wallet_settings` stores the shared sample wallet balance, tournament earnings, referral earnings, and owner-facing display settings.
- `wallet_transactions` stores the wallet activity shown in Recent Transactions, including direction, amount, label, description, and display time.

2. Seed Data
- Adds the screenshot values: R1,850 balance, R1,500 tournament earnings, R350 referrals, and three recent transactions.

3. Security
- Enables RLS on both tables.
- Grants the anonymous and authenticated application roles only the CRUD operations used by this no-login sample wallet.
- Adds separate shared CRUD policies for both tables.

4. Important Notes
- This is a single shared sample wallet until authentication and user ownership are introduced.
- Withdrawal actions update the stored balance and add a withdrawal transaction instead of being browser-only state.
*/

CREATE TABLE IF NOT EXISTS public.wallet_settings (
  id text PRIMARY KEY,
  balance numeric(12,2) NOT NULL DEFAULT 1850,
  tournament_earnings numeric(12,2) NOT NULL DEFAULT 1500,
  referral_earnings numeric(12,2) NOT NULL DEFAULT 350,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  direction text NOT NULL DEFAULT 'credit',
  amount numeric(12,2) NOT NULL DEFAULT 0,
  title text NOT NULL,
  description text NOT NULL,
  occurred_at text NOT NULL,
  accent text NOT NULL DEFAULT 'cyan',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.wallet_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallet_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallet_transactions TO anon, authenticated;

DROP POLICY IF EXISTS "shared_select_wallet_settings" ON public.wallet_settings;
CREATE POLICY "shared_select_wallet_settings" ON public.wallet_settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_wallet_settings" ON public.wallet_settings;
CREATE POLICY "shared_insert_wallet_settings" ON public.wallet_settings FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_wallet_settings" ON public.wallet_settings;
CREATE POLICY "shared_update_wallet_settings" ON public.wallet_settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_wallet_settings" ON public.wallet_settings;
CREATE POLICY "shared_delete_wallet_settings" ON public.wallet_settings FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_wallet_transactions" ON public.wallet_transactions;
CREATE POLICY "shared_select_wallet_transactions" ON public.wallet_transactions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_wallet_transactions" ON public.wallet_transactions;
CREATE POLICY "shared_insert_wallet_transactions" ON public.wallet_transactions FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_wallet_transactions" ON public.wallet_transactions;
CREATE POLICY "shared_update_wallet_transactions" ON public.wallet_transactions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_wallet_transactions" ON public.wallet_transactions;
CREATE POLICY "shared_delete_wallet_transactions" ON public.wallet_transactions FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.wallet_settings (id, balance, tournament_earnings, referral_earnings)
VALUES ('global', 1850, 1500, 350)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent)
SELECT seed.direction, seed.amount, seed.title, seed.description, seed.occurred_at, seed.accent
FROM (VALUES
  ('credit', 400, 'Won PUBG', 'Won PUBG', 'Today • 14:32', 'green'),
  ('debit', 50, 'Entry Fee', 'Entry Fee', 'Today • 12:10', 'red'),
  ('credit', 700, 'Prize Payout', 'Prize Payout', 'Yesterday • 20:45', 'cyan')
) AS seed(direction, amount, title, description, occurred_at, accent)
WHERE NOT EXISTS (SELECT 1 FROM public.wallet_transactions);

CREATE INDEX IF NOT EXISTS wallet_transactions_created_at_idx ON public.wallet_transactions (created_at DESC);
