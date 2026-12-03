/*
# Add admin_set_player_role RPC

## Purpose
Allows the admin/owner to promote a player to admin or demote back to player.
The caller's own role can never be changed (self-lockout protection), and the
owner account can never be demoted.

## Security
- SECURITY DEFINER; admin-only via `is_app_admin()`.
- search_path = public.
- Cannot change own role.
- Cannot demote an existing owner.
- Role must be one of: 'player', 'admin'.
*/

CREATE OR REPLACE FUNCTION public.admin_set_player_role(p_target_id uuid, p_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_caller uuid := auth.uid();
  v_target public.app_profiles;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_role NOT IN ('player', 'admin') THEN
    RAISE EXCEPTION 'Invalid role';
  END IF;

  IF p_target_id = v_caller THEN
    RETURN jsonb_build_object('success', false, 'message', 'You cannot change your own role');
  END IF;

  SELECT * INTO v_target FROM public.app_profiles WHERE id = p_target_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player not found';
  END IF;

  IF v_target.role = 'owner' THEN
    RETURN jsonb_build_object('success', false, 'message', 'The owner role cannot be changed');
  END IF;

  UPDATE public.app_profiles
  SET role = p_role, updated_at = now()
  WHERE id = p_target_id;

  RETURN jsonb_build_object('success', true, 'id', p_target_id, 'role', p_role);
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_set_player_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_player_role(uuid, text) TO authenticated;
