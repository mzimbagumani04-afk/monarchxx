/*
# Create Stitch deposits ledger and atomic deposit function

1. New Tables
- `transactions`: one row per completed Stitch payment.
  - `id` (uuid, primary key)
  - `user_id` (uuid, references auth.users, the paying player)
  - `amount` (numeric, rand amount, always positive)
  - `type` (text, currently only 'deposit')
  - `status` (text, 'pending', 'succeeded' or 'failed')
  - `stitch_payment_id` (text, unique, the Stitch payment reference)
  - `created_at` (timestamptz)

2. New Functions
- `apply_stitch_deposit(p_user_id, p_amount, p_stitch_payment_id)`: in one step it checks the player exists, records the deposit in `transactions` and adds the amount to the player's `wallet_balance`. It returns 'credited', 'duplicate' (same Stitch payment already recorded) or 'user_not_found'. Duplicate payments are never credited twice.

3. Security
- RLS enabled on `transactions`.
- Players may read only their own transactions (SELECT policy on auth.uid()).
- No client role can insert, update or delete transactions.
- `apply_stitch_deposit` is executable only by `service_role`, so only the server-side webhook can credit wallets.

4. Important Notes
- The deposit function runs with owner rights so it can write the ledger and wallet balance atomically.
- The unique constraint on `stitch_payment_id` makes webhook retries safe.
*/

CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  type text NOT NULL CHECK (type IN ('deposit')),
  status text NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
  stitch_payment_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transactions_user_id_created_at_idx ON public.transactions (user_id, created_at DESC);

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.transactions TO authenticated;
GRANT SELECT, INSERT ON public.transactions TO service_role;

DROP POLICY IF EXISTS "select_own_transactions" ON public.transactions;
CREATE POLICY "select_own_transactions" ON public.transactions FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.apply_stitch_deposit(
  p_user_id uuid,
  p_amount numeric,
  p_stitch_payment_id text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted_id uuid;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid amount';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.player_profiles WHERE id = p_user_id) THEN
    RETURN 'user_not_found';
  END IF;

  INSERT INTO public.transactions (user_id, amount, type, status, stitch_payment_id)
  VALUES (p_user_id, p_amount, 'deposit', 'succeeded', p_stitch_payment_id)
  ON CONFLICT (stitch_payment_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    RETURN 'duplicate';
  END IF;

  UPDATE public.player_profiles
  SET wallet_balance = wallet_balance + p_amount, updated_at = now()
  WHERE id = p_user_id;

  RETURN 'credited';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_stitch_deposit(uuid, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_stitch_deposit(uuid, numeric, text) TO service_role;
