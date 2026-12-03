/*
# Add admin wallet credit and reduce

1. Functions
- `admin_adjust_player_wallet(p_target_id, p_direction, p_amount, p_reason)` adds (`credit`) or deducts (`debit`) an amount from a player's wallet in the player's own currency (ZAR or USD).

2. Recorded transactions
- Every adjustment writes a `wallet_transactions` row with the tag "Admin wallet credit" or "Admin wallet reduction" so it is clearly identifiable in the player's history and the admin review.

3. Realtime
- `player_profiles` and `wallet_transactions` are added to the realtime publication so the player's wallet updates live when an admin changes it.

4. Security
- The function is SECURITY DEFINER with a fixed search path, checks `is_app_admin()` (owners and admins only, not sub-admins), and is executable only by authenticated users.
- Reductions cannot exceed the player's current balance. The player row is locked during the change so concurrent withdrawals or entries cannot overdraw it.
*/

CREATE OR REPLACE FUNCTION public.admin_adjust_player_wallet(
  p_target_id uuid,
  p_direction text,
  p_amount numeric,
  p_reason text
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_currency text;
  v_player_id text;
  v_game_tag text;
  v_balance numeric;
  v_new_balance numeric;
  v_reason text;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_direction NOT IN ('credit', 'debit') OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 THEN
    RAISE EXCEPTION 'Invalid wallet adjustment';
  END IF;

  v_reason := left(trim(coalesce(p_reason, '')), 200);

  SELECT pp.currency, pp.player_id, pp.game_tag,
         CASE WHEN pp.currency = 'USD' THEN pp.wallet_balance_usd ELSE pp.wallet_balance END
    INTO v_currency, v_player_id, v_game_tag, v_balance
  FROM public.player_profiles pp
  WHERE pp.id = p_target_id
  FOR UPDATE;

  IF v_currency IS NULL THEN
    RAISE EXCEPTION 'Player not found';
  END IF;

  IF p_direction = 'debit' AND coalesce(v_balance, 0) < p_amount THEN
    RAISE EXCEPTION 'Cannot reduce more than the current balance';
  END IF;

  IF v_currency = 'USD' THEN
    UPDATE public.player_profiles
    SET wallet_balance_usd = CASE WHEN p_direction = 'credit' THEN wallet_balance_usd + p_amount ELSE wallet_balance_usd - p_amount END,
        updated_at = now()
    WHERE id = p_target_id
    RETURNING wallet_balance_usd INTO v_new_balance;
  ELSE
    UPDATE public.player_profiles
    SET wallet_balance = CASE WHEN p_direction = 'credit' THEN wallet_balance + p_amount ELSE wallet_balance - p_amount END,
        updated_at = now()
    WHERE id = p_target_id
    RETURNING wallet_balance INTO v_new_balance;
  END IF;

  INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency)
  VALUES (
    p_target_id,
    v_player_id,
    v_game_tag,
    p_direction,
    p_amount,
    CASE WHEN p_direction = 'credit' THEN 'Admin credit' ELSE 'Admin reduction' END,
    CASE WHEN p_direction = 'credit' THEN 'Admin wallet credit' ELSE 'Admin wallet reduction' END,
    coalesce(nullif(v_reason, ''), CASE WHEN p_direction = 'credit' THEN 'Credited by admin' ELSE 'Reduced by admin' END),
    'Just now',
    CASE WHEN p_direction = 'credit' THEN 'green' ELSE 'red' END,
    v_currency
  );

  RETURN v_new_balance;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_adjust_player_wallet(uuid, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_player_wallet(uuid, text, numeric, text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'player_profiles') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.player_profiles;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'wallet_transactions') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.wallet_transactions;
  END IF;
END $$;
