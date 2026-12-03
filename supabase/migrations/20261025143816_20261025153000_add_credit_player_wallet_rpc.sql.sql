/*
# Add credit_player_wallet RPC for personal deposits

## Purpose
The wallet page deposit flow needs to credit the signed-in player's personal
`player_profiles.wallet_balance` (the same balance tournament entries and
clan/team contributions spend against). That column is not writable through
the table API by authenticated users (UPDATE was revoked earlier), so deposits
must go through a SECURITY DEFINER function.

## 1. Function
- `credit_player_wallet(p_amount numeric, p_description text)` returns the
  player's new `wallet_balance` as a numeric.
- Validates that the caller is authenticated, the amount is positive, and the
  amount is within a sane ceiling (R1,000,000) to protect against malformed input.
- Credits the amount to `player_profiles.wallet_balance` for `auth.uid()`.
- If no profile exists for the caller, raises an exception.

## 2. Security
- SECURITY DEFINER with a fixed `public` search_path.
- EXECUTE revoked from PUBLIC/anon; granted only to authenticated.
- Balance mutations happen only inside this function; the column itself remains
  non-writable through the table API.

## 3. Notes
- The R300 welcome bonus is granted separately at profile creation time by the
  existing `create_player_profile()` trigger. This function is for manual
  deposits a player initiates from the wallet page.
*/

CREATE OR REPLACE FUNCTION public.credit_player_wallet(
  p_amount numeric,
  p_description text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_new_balance numeric;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 THEN RAISE EXCEPTION 'Invalid amount'; END IF;

  UPDATE public.player_profiles
  SET wallet_balance = wallet_balance + p_amount, updated_at = now()
  WHERE id = auth.uid()
  RETURNING wallet_balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN RAISE EXCEPTION 'Player profile not found'; END IF;

  RETURN v_new_balance;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.credit_player_wallet(numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.credit_player_wallet(numeric, text) TO authenticated;