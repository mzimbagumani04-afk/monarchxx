/*
# Add admin stop transaction action

1. Functions
- Replace no tables or columns.
- Add `admin_stop_player_transaction(p_request_id uuid)` to cancel a pending or approved withdrawal without changing wallet balances.

2. Security
- The function is SECURITY DEFINER, uses a fixed public search path, verifies the caller is an app admin, and is executable only by authenticated users.

3. Important notes
- Only withdrawal requests in `pending` or `approved` status can be stopped.
- The resulting status is `declined` with an admin cancellation reason, so existing player and admin transaction screens show the final outcome consistently.
*/

CREATE OR REPLACE FUNCTION public.admin_stop_player_transaction(p_request_id uuid)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_request public.withdrawal_requests;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.withdrawal_requests
  SET status = 'declined',
      decline_reason = 'Stopped by admin',
      processed_at = now(),
      updated_at = now()
  WHERE id = p_request_id
    AND status IN ('pending', 'approved')
  RETURNING * INTO v_request;

  IF v_request.id IS NULL THEN
    RAISE EXCEPTION 'Transaction cannot be stopped';
  END IF;

  RETURN v_request;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_stop_player_transaction(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_stop_player_transaction(uuid) TO authenticated;
