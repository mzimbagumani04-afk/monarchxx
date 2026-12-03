/*
# Add admin_reset_player_stats RPC

## Purpose
Allows the admin/owner to reset a player's gameplay stats (level, tier, matches,
wins, kd_ratio, earnings) back to their default starting values. Financial data
(wallet_balance, wallet_balance_usd, currency) and account data (username, bio,
avatar, player_id, leader_code, etc.) are left untouched.

The caller can target a single player by passing their UUID, or pass NULL to
reset stats for every player on the platform.

A hardcoded authorization code is required as a second layer of protection. The
caller must also be an app admin (owner or admin role), enforced by is_app_admin().

## Security
- SECURITY DEFINER; admin-only via `is_app_admin()`.
- search_path = public.
- Requires the exact authorization code `AZWIHANGWISIDZANGAWILSONJADE`.
- Never resets wallet_balance, wallet_balance_usd, currency, or any account field.
- REVOKE EXECUTE from PUBLIC/anon; GRANT to authenticated only.

## Stats columns reset to defaults
- level -> 1
- tier -> 'Bronze Tier'
- matches -> 0
- wins -> 0
- kd_ratio -> 0
- earnings -> 0
*/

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
      updated_at = now()
    WHERE id IN (SELECT id FROM public.app_profiles WHERE role = 'player');

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN jsonb_build_object('success', true, 'reset_count', v_count, 'target', 'all');
  END IF;
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_player_stats(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_player_stats(uuid, text) TO authenticated;
