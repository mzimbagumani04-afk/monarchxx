/*
# Login history

1. New Tables
- `login_history`
  - `id` (uuid, primary key)
  - `user_id` (uuid, the account that signed in, references auth.users)
  - `signed_in_at` (timestamptz, when the sign-in happened)
  - `portal` (text, either 'player' or 'admin')
  - `user_agent` (text, browser or device description, trimmed to 255 characters)

2. Functions
- `record_login(p_portal, p_user_agent)` writes a row for the signed-in user only. It cannot be used to write rows for other accounts.

3. Security
- Row level security enabled on `login_history`.
- Authenticated users can read only their own sign-in rows.
- No direct insert, update or delete is granted; rows are written only by `record_login`.
- `record_login` is callable by authenticated users only.

4. Notes
- Existing accounts start with an empty history and gain entries from their next sign-in.
*/

CREATE TABLE IF NOT EXISTS login_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signed_in_at timestamptz NOT NULL DEFAULT now(),
  portal text NOT NULL CHECK (portal IN ('player', 'admin')),
  user_agent text
);

CREATE INDEX IF NOT EXISTS login_history_user_signed_in_idx ON login_history (user_id, signed_in_at DESC);

ALTER TABLE login_history ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON login_history TO authenticated;

DROP POLICY IF EXISTS "select_own_login_history" ON login_history;
CREATE POLICY "select_own_login_history" ON login_history FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.record_login(p_portal text, p_user_agent text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  IF p_portal NOT IN ('player', 'admin') THEN
    RAISE EXCEPTION 'Unknown portal';
  END IF;
  INSERT INTO login_history (user_id, portal, user_agent)
  VALUES (auth.uid(), p_portal, left(coalesce(p_user_agent, ''), 255));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_login(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_login(text, text) TO authenticated;
