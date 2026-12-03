/*
# Create secure withdrawal request workflow

## Purpose
Adds a durable withdrawal request record so player withdrawals are not
marked as completed immediately. Players can submit requests and view their
status. Only an owner/admin can approve, complete, or decline a request.

## 1. New table: withdrawal_requests
- `id` uuid primary key
- `user_id` uuid — authenticated player who requested the withdrawal
- `amount` numeric — requested amount, always greater than zero
- `status` text — pending, approved, successful, or declined
- `decline_reason` text — required when status is declined
- `requested_at` timestamptz — request time
- `approved_at` timestamptz — approval time
- `successful_at` timestamptz — successful payment time
- `processed_at` timestamptz — final processing time
- `updated_at` timestamptz — latest status change

## 2. Security
- RLS is enabled.
- Players can insert and read only their own requests.
- Admins can read all requests.
- Status changes are only possible through SECURITY DEFINER functions that
  verify `is_app_admin()` and enforce valid state transitions.
- Direct client updates and deletes are not granted.

## 3. Important workflow rules
1. New requests start as `pending`.
2. Only pending requests can become approved or declined.
3. Only approved requests can become successful.
4. Declined requests require a non-empty reason.
5. No request is deleted when declined or completed, preserving the audit trail.
*/

CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'successful', 'declined')),
  decline_reason text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  successful_at timestamptz,
  processed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE withdrawal_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON withdrawal_requests TO authenticated;

DROP POLICY IF EXISTS "players_select_own_withdrawal_requests" ON withdrawal_requests;
CREATE POLICY "players_select_own_withdrawal_requests"
  ON withdrawal_requests FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "players_insert_own_withdrawal_requests" ON withdrawal_requests;
CREATE POLICY "players_insert_own_withdrawal_requests"
  ON withdrawal_requests FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND status = 'pending');

DROP POLICY IF EXISTS "admins_select_withdrawal_requests" ON withdrawal_requests;
CREATE POLICY "admins_select_withdrawal_requests"
  ON withdrawal_requests FOR SELECT
  TO authenticated
  USING (is_app_admin());

CREATE OR REPLACE FUNCTION request_withdrawal(p_amount numeric)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  created_request withdrawal_requests;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Withdrawal amount must be greater than zero';
  END IF;
  IF EXISTS (
    SELECT 1 FROM withdrawal_requests
    WHERE user_id = auth.uid() AND status IN ('pending', 'approved')
  ) THEN
    RAISE EXCEPTION 'An active withdrawal request already exists';
  END IF;

  INSERT INTO withdrawal_requests (user_id, amount)
  VALUES (auth.uid(), p_amount)
  RETURNING * INTO created_request;
  RETURN created_request;
END;
$$;

CREATE OR REPLACE FUNCTION approve_withdrawal(p_request_id uuid)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_request withdrawal_requests;
BEGIN
  IF NOT is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  UPDATE withdrawal_requests
  SET status = 'approved', approved_at = now(), updated_at = now(), decline_reason = NULL
  WHERE id = p_request_id AND status = 'pending'
  RETURNING * INTO updated_request;
  IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request is not pending'; END IF;
  RETURN updated_request;
END;
$$;

CREATE OR REPLACE FUNCTION complete_withdrawal(p_request_id uuid)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_request withdrawal_requests;
BEGIN
  IF NOT is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  UPDATE withdrawal_requests
  SET status = 'successful', successful_at = now(), processed_at = now(), updated_at = now()
  WHERE id = p_request_id AND status = 'approved'
  RETURNING * INTO updated_request;
  IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request is not approved'; END IF;
  RETURN updated_request;
END;
$$;

CREATE OR REPLACE FUNCTION decline_withdrawal(p_request_id uuid, p_reason text)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_request withdrawal_requests;
  clean_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF NOT is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF length(clean_reason) < 3 THEN RAISE EXCEPTION 'A decline reason is required'; END IF;
  UPDATE withdrawal_requests
  SET status = 'declined', decline_reason = clean_reason, processed_at = now(), updated_at = now()
  WHERE id = p_request_id AND status IN ('pending', 'approved')
  RETURNING * INTO updated_request;
  IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request cannot be declined'; END IF;
  RETURN updated_request;
END;
$$;

REVOKE EXECUTE ON FUNCTION request_withdrawal(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION request_withdrawal(numeric) TO authenticated;
REVOKE EXECUTE ON FUNCTION approve_withdrawal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION approve_withdrawal(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION complete_withdrawal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION complete_withdrawal(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION decline_withdrawal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION decline_withdrawal(uuid, text) TO authenticated;
