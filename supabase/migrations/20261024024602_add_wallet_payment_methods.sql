/*
# Add wallet payment methods table

1. New Tables
- `wallet_payment_methods` stores per-player saved payment details for each payment provider.
  Columns: id, provider_name, account_detail, created_at, updated_at.
  The `provider_name` identifies which method (Capitec, PayPal, Ozow, Violet.com).
  The `account_detail` stores the player's saved payment info (account number, email, phone, etc.).

2. Security
- Enables RLS on the new table.
- Grants CRUD to anon and authenticated (shared wallet model matching existing wallet_settings and wallet_transactions).
- Adds separate CRUD policies for both roles.

3. Important Notes
- This table allows players to save and later edit their payment details for each provider.
- No sensitive financial data is stored beyond what the player enters themselves.
*/

CREATE TABLE IF NOT EXISTS public.wallet_payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_name text NOT NULL,
  account_detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.wallet_payment_methods ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallet_payment_methods TO anon, authenticated;

DROP POLICY IF EXISTS "shared_select_wallet_payment_methods" ON public.wallet_payment_methods;
CREATE POLICY "shared_select_wallet_payment_methods" ON public.wallet_payment_methods
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_insert_wallet_payment_methods" ON public.wallet_payment_methods;
CREATE POLICY "shared_insert_wallet_payment_methods" ON public.wallet_payment_methods
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "shared_update_wallet_payment_methods" ON public.wallet_payment_methods;
CREATE POLICY "shared_update_wallet_payment_methods" ON public.wallet_payment_methods
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "shared_delete_wallet_payment_methods" ON public.wallet_payment_methods;
CREATE POLICY "shared_delete_wallet_payment_methods" ON public.wallet_payment_methods
  FOR DELETE TO anon, authenticated USING (true);
