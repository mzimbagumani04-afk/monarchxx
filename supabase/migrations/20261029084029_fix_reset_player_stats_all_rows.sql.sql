-- Fix admin_reset_player_stats: the "reset all" branch was filtering through
-- app_profiles WHERE role = 'player', but most player_profiles rows have no
-- matching app_profiles row. This caused the UPDATE to affect 0 rows while
-- reporting success. Now resets ALL player_profiles rows unconditionally.

CREATE OR REPLACE FUNCTION public.admin_reset_player_stats(p_target_id uuid, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_reset_code text := 'AZWIHANGWISIDZANGAWILSONJADE';
  v_count integer;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF COALESCE(p_code, '') <> v_reset_code THEN
    RETURN jsonb_build_object('success', false, 'message', 'Incorrect authorization code');
  END IF;

  IF p_target_id IS NOT NULL THEN
    UPDATE public.player_profiles
    SET
      level = 1,
      tier = 'Bronze Tier',
      matches = 0,
      wins = 0,
      kd_ratio = 0,
      earnings = 0,
      updated_at = now()
    WHERE id = p_target_id;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    IF v_count = 0 THEN
      RETURN jsonb_build_object('success', false, 'message', 'Player not found');
    END IF;

    RETURN jsonb_build_object('success', true, 'reset_count', v_count, 'target', p_target_id::text);
  ELSE
    UPDATE public.player_profiles
    SET
      level = 1,
      tier = 'Bronze Tier',
      matches = 0,
      wins = 0,
      kd_ratio = 0,
      earnings = 0,
      updated_at = now();

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN jsonb_build_object('success', true, 'reset_count', v_count, 'target', 'all');
  END IF;
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_player_stats(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_player_stats(uuid, text) TO authenticated;
