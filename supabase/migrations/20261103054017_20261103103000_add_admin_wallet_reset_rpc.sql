/*
# Reset admin wallet balances with transaction resets

1. Function
- `admin_reset_admin_wallets()` sets the ZAR and USD admin wallet balances to zero and refreshes their timestamps.

2. Security
- The function is SECURITY DEFINER with a fixed public search path.
- Only app admins can call it; anonymous users are denied.
- This keeps direct wallet-balance writes out of the browser.

3. Behavior
- The dashboard calls this immediately after the protected transaction reset succeeds.
- Both currencies are reset together by the database function.
*/

CREATE OR REPLACE FUNCTION public.admin_reset_admin_wallets()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_updated integer;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.admin_wallet
  SET balance = 0, updated_at = now()
  WHERE currency IN ('ZAR', 'USD');
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'currencies_reset', v_updated);
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_admin_wallets() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_admin_wallets() TO authenticated;
