/*
# Make transaction and admin-wallet reset atomic

1. Function
- `admin_reset_transactions_and_wallets(p_save, p_clear_player_history)` combines the existing protected transaction reset and admin-wallet reset.

2. Behavior
- Saving, archiving or discarding live transactions and zeroing both admin wallet currencies now happen in one database transaction.
- If either operation fails, the database rolls back the whole reset.

3. Security
- The combined function checks the authenticated caller is an app admin.
- Anonymous and public execution are revoked; authenticated users still require the internal admin check.
*/

CREATE OR REPLACE FUNCTION public.admin_reset_transactions_and_wallets(
  p_save boolean,
  p_clear_player_history boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_transactions jsonb;
  v_wallets jsonb;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  v_transactions := public.admin_reset_transactions(p_save, p_clear_player_history);
  v_wallets := public.admin_reset_admin_wallets();

  RETURN v_transactions || jsonb_build_object(
    'wallets_reset', coalesce(v_wallets ->> 'currencies_reset', '0')::integer
  );
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_transactions_and_wallets(boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_transactions_and_wallets(boolean, boolean) TO authenticated;
