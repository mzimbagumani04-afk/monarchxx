/*
# Add admin data wipe RPC (revised)

## Purpose
Admin-only function that deletes every player account on the platform
along with all associated player data, while preserving the admin/owner
account that called it.

## Security
- SECURITY DEFINER; admin-only via `is_app_admin()`.
- Hardcoded 13-digit wipe code checked inside the function.
- search_path = public.
*/

CREATE OR REPLACE FUNCTION public.admin_data_wipe(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_ids uuid[];
  v_count integer;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF COALESCE(p_code, '') <> '9808175959086' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Invalid authentication code');
  END IF;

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

  -- Player-owned community content and memberships (SET NULL / standalone)
  DELETE FROM public.community_posts WHERE user_id = ANY(v_ids);
  DELETE FROM public.community_comments WHERE author_id = ANY(v_ids);
  DELETE FROM public.clan_members WHERE user_id = ANY(v_ids);
  DELETE FROM public.strike_squad_members WHERE user_id = ANY(v_ids);
  DELETE FROM public.friend_requests WHERE sender_id = ANY(v_ids) OR receiver_id = ANY(v_ids);
  DELETE FROM public.direct_messages WHERE sender_id = ANY(v_ids) OR receiver_id = ANY(v_ids);
  DELETE FROM public.group_chat_messages WHERE sender_id = ANY(v_ids);
  DELETE FROM public.live_chat_messages WHERE sender_id = ANY(v_ids);
  DELETE FROM public.wallet_transactions WHERE user_id = ANY(v_ids);

  -- Player profiles (cascades profile_activity)
  DELETE FROM public.player_profiles WHERE id = ANY(v_ids);

  -- Finally remove the auth users (cascades remaining CASCADE fk data)
  DELETE FROM auth.users WHERE id = ANY(v_ids);

  RETURN jsonb_build_object('success', true, 'deleted', v_count, 'message', 'Data wipe complete');
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_data_wipe(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_data_wipe(text) TO authenticated;
