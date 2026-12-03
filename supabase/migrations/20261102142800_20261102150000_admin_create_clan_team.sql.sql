/*
# Admin create clan or team for a player

1. Functions
- `admin_create_clan(p_target_id uuid, p_name text, p_tag text)` lets an admin create a clan on behalf of a player who does not already own one. Inserts into community_clans with owner_id = target, adds the player as a clan_member, and returns the new clan id.
- `admin_create_team(p_target_id uuid, p_name text, p_tag text)` lets an admin create a team on behalf of a player who does not already own one. Inserts into community_teams with owner_id = target, adds the player as a strike_squad_member, and returns the new team id.

2. Security
- Both functions are SECURITY DEFINER, search_path = public.
- Caller must be an admin or owner (checked via is_app_admin()).
- Target must not already own a clan/team (unique constraint also enforces this).
- EXECUTE revoked from PUBLIC and anon, granted to authenticated.

3. Notes
- Name and tag are trimmed; tag is optional.
- The player is added as a member row with role 'Owner'.
- These functions bypass the player-side RLS so an admin can create groups for players who have not done so themselves.
*/

CREATE OR REPLACE FUNCTION public.admin_create_clan(p_target_id uuid, p_name text, p_tag text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clan_id uuid;
  v_name text := trim(p_name);
  v_tag text := trim(coalesce(p_tag, ''));
  v_game_tag text;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Only admins can create clans for players';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'Clan name is required';
  END IF;
  IF EXISTS (SELECT 1 FROM public.community_clans WHERE owner_id = p_target_id) THEN
    RAISE EXCEPTION 'This player already owns a clan';
  END IF;
  SELECT game_tag INTO v_game_tag FROM public.player_profiles WHERE id = p_target_id;

  INSERT INTO public.community_clans (name, tag, owner_id, members, wallet_balance, accent, is_live, joined, is_approved)
  VALUES (v_name, NULLIF(v_tag, ''), p_target_id, 1, 0, 'purple', true, true, true)
  RETURNING id INTO v_clan_id;

  INSERT INTO public.clan_members (username, role, is_online, accent, clan_id, user_id)
  VALUES (coalesce(v_game_tag, 'Leader'), 'Owner', true, 'purple', v_clan_id, p_target_id);

  RETURN v_clan_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_clan(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_clan(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_team(p_target_id uuid, p_name text, p_tag text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team_id uuid;
  v_name text := trim(p_name);
  v_tag text := trim(coalesce(p_tag, ''));
  v_game_tag text;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Only admins can create teams for players';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'Team name is required';
  END IF;
  IF EXISTS (SELECT 1 FROM public.community_teams WHERE owner_id = p_target_id) THEN
    RAISE EXCEPTION 'This player already owns a team';
  END IF;
  SELECT game_tag INTO v_game_tag FROM public.player_profiles WHERE id = p_target_id;

  INSERT INTO public.community_teams (name, game_focus, captain, owner_id, members, accent, wallet_balance)
  VALUES (v_name, 'Call of Duty Mobile', coalesce(v_game_tag, 'Captain'), p_target_id, 1, 'cyan', 0)
  RETURNING id INTO v_team_id;

  INSERT INTO public.strike_squad_members (username, role, is_online, accent, team_id, user_id)
  VALUES (coalesce(v_game_tag, 'Captain'), 'Owner', true, 'gold', v_team_id, p_target_id);

  RETURN v_team_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_team(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_team(uuid, text, text) TO authenticated;
