/*
# Add admin data wipe RPC

## Purpose
Provides an admin-only function that deletes every player account on the
platform along with all associated player data (profiles, wallets,
tournament entries, posts, comments, likes, chats, notifications, friend
requests, withdrawals, etc.) while preserving the admin/owner account
that called it.

## How it works
1. Verifies the caller is an app admin (`is_app_admin()`).
2. Verifies `p_code` exactly equals the required 13-digit wipe code.
3. Collects every `auth.users` id that is NOT a member of `app_profiles`
   with role owner/admin (i.e. every player account). The admin keeps
   their account and workspace.
4. Deletes the auth.users rows. Because every player-related table has
   `ON DELETE CASCADE` foreign keys pointing at `auth.users(id)` (or
   `player_profiles(id)`), deleting the auth row cascades through all
   dependent player data automatically.
5. Returns a summary of how many player accounts were removed.

## Security
- SECURITY DEFINER so it can delete from `auth.users` (not writable by
  the anon/authenticated roles directly).
- Admin-only via `is_app_admin()`.
- Hardcoded wipe code checked inside the function.
- `search_path = public` to prevent path injection.
- Existing grants on player tables are unchanged; this function is the
  only way to perform the wipe.
*/

CREATE OR REPLACE FUNCTION public.admin_data_wipe(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_admin_uid uuid := auth.uid();
  v_ids uuid[];
  v_count integer;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF COALESCE(p_code, '') <> '9808175959086' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Invalid authentication code');
  END IF;

  -- Collect every player auth uid (exclude owner/admin app_profiles)
  SELECT COALESCE(array_agg(u.id), ARRAY[]::uuid[])
  INTO v_ids
  FROM auth.users u
  WHERE u.id NOT IN (
    SELECT ap.id FROM public.app_profiles ap WHERE ap.role IN ('owner','admin')
  );

  v_count := COALESCE(array_length(v_ids, 1), 0);
  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', true, 'deleted', 0, 'message', 'No player accounts to delete');
  END IF;

  -- Delete player profiles first (cascades to player-owned rows)
  DELETE FROM public.player_profiles WHERE id = ANY(v_ids);

  -- Delete the auth users (cascades remaining player-scoped data)
  DELETE FROM auth.users WHERE id = ANY(v_ids);

  RETURN jsonb_build_object('success', true, 'deleted', v_count, 'message', 'Data wipe complete');
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_data_wipe(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_data_wipe(text) TO authenticated;
