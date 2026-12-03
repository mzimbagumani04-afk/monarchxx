-- Adds a distinct "suspended" account status so Suspend can be reversed separately from Block (restricted) and Ban (banned).
CREATE OR REPLACE FUNCTION public.admin_set_player_status(p_target_id uuid, p_status text, p_ban_reason text DEFAULT NULL)
RETURNS public.app_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
result public.app_profiles;
BEGIN
IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
IF p_status NOT IN ('active', 'banned', 'shadow_banned', 'restricted', 'investigating', 'suspended') THEN
RAISE EXCEPTION 'Invalid status';
END IF;

UPDATE public.app_profiles
SET status = p_status,
ban_reason = CASE WHEN p_status = 'active' THEN NULL ELSE p_ban_reason END,
banned_at = CASE WHEN p_status = 'active' THEN NULL ELSE now() END,
updated_at = now()
WHERE id = p_target_id
RETURNING * INTO result;

IF NOT FOUND THEN RAISE EXCEPTION 'Player not found'; END IF;
RETURN result;
END;
$$;
