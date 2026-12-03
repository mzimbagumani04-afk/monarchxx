/*
# Support pending Stitch deposits and wallet crediting on webhook

1. Changes to `transactions` table
- The `status` CHECK constraint already allows 'pending', 'succeeded', 'failed' — no change needed.
- Add UPDATE grant for `service_role` so the webhook can flip pending rows to succeeded.
- Add an index on `stitch_payment_id` for fast webhook lookups (idempotency check).

2. Changes to `apply_stitch_deposit` function
- Now checks for an existing pending row with the same `stitch_payment_id`.
- If found, updates it to 'succeeded' and credits the wallet (handles the pre-created pending deposit flow).
- If not found, inserts a new succeeded row (original behavior for webhooks without a pending row).
- Still returns 'credited', 'duplicate', or 'user_not_found'.

3. Security
- `service_role` already has INSERT; now also gets UPDATE on `transactions`.
- No changes to RLS policies or player grants.
*/

CREATE INDEX IF NOT EXISTS transactions_stitch_payment_id_idx ON public.transactions (stitch_payment_id);

GRANT UPDATE ON public.transactions TO service_role;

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
  v_existing_id uuid;
  v_inserted_id uuid;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Invalid amount';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.player_profiles WHERE id = p_user_id) THEN
    RETURN 'user_not_found';
  END IF;

  -- Check if a row with this stitch_payment_id already exists
  SELECT id INTO v_existing_id
  FROM public.transactions
  WHERE stitch_payment_id = p_stitch_payment_id
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    -- Check if it's already succeeded (duplicate webhook)
    IF EXISTS (
      SELECT 1 FROM public.transactions
      WHERE id = v_existing_id AND status = 'succeeded'
    ) THEN
      RETURN 'duplicate';
    END IF;

    -- It exists but is pending — update to succeeded and credit wallet
    UPDATE public.transactions
    SET status = 'succeeded'
    WHERE id = v_existing_id AND status = 'pending';

    IF NOT FOUND THEN
      RETURN 'duplicate';
    END IF;

    UPDATE public.player_profiles
    SET wallet_balance = wallet_balance + p_amount, updated_at = now()
    WHERE id = p_user_id;

    RETURN 'credited';
  END IF;

  -- No existing row — insert as succeeded (original flow)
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

-- Re-apply grants since CREATE OR REPLACE resets them
REVOKE EXECUTE ON FUNCTION public.apply_stitch_deposit(uuid, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_stitch_deposit(uuid, numeric, text) TO service_role;
