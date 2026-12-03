/*
# Add secure group invite and join-request actions

1. Summary
- Adds server-side accept and decline actions for clan and team invitations.
- Adds server-side accept and decline actions for clan and team join requests.
- Accepting an invite or request inserts the authenticated player into the correct member roster.
- Declining changes the pending record to declined.
- Related notification rows are removed after an action so completed items leave the actionable notification list.

2. Security
- Every function derives the acting player from `auth.uid()`.
- Invite actions can only be performed by the invited player and only while the invite is pending.
- Join-request actions can only be performed by the owning clan/team leader and only while the request is pending.
- Group type, group ownership, membership, and one-group-per-player rules are checked inside the database transaction.
- Functions use a fixed `public` search path and are executable only by authenticated users.

3. Important notes
- The existing invite and request rows are preserved with an accepted or declined status.
- Member roster rows are created only after all authorization and duplicate-membership checks pass.
- No existing players, groups, balances, or notification history unrelated to the action are changed.
*/

CREATE OR REPLACE FUNCTION public.respond_to_group_invite(
  p_invite_id uuid,
  p_decision text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_invite public.group_invites;
  v_username text;
  v_group_name text;
BEGIN
  IF auth.uid() IS NULL OR p_decision NOT IN ('accepted', 'declined') THEN
    RAISE EXCEPTION 'Invalid invitation response';
  END IF;

  SELECT * INTO v_invite
  FROM public.group_invites
  WHERE id = p_invite_id
    AND invitee_id = auth.uid()
    AND status = 'pending'
  FOR UPDATE;

  IF v_invite.id IS NULL THEN RAISE EXCEPTION 'Invitation is no longer available'; END IF;

  IF p_decision = 'declined' THEN
    UPDATE public.group_invites SET status = 'declined', updated_at = now() WHERE id = v_invite.id;
    DELETE FROM public.player_notifications WHERE user_id = auth.uid() AND related_id = 'group-invite:' || v_invite.id::text;
    RETURN jsonb_build_object('success', true, 'status', 'declined');
  END IF;

  SELECT username INTO v_username FROM public.player_profiles WHERE id = auth.uid();
  IF v_username IS NULL OR trim(v_username) = '' THEN RAISE EXCEPTION 'Player profile is not ready'; END IF;

  IF v_invite.group_type = 'clan' THEN
    SELECT name INTO v_group_name FROM public.community_clans WHERE id = v_invite.clan_id FOR UPDATE;
    IF v_group_name IS NULL THEN RAISE EXCEPTION 'Clan is no longer available'; END IF;
    IF EXISTS (SELECT 1 FROM public.community_clans WHERE owner_id = auth.uid()) OR EXISTS (SELECT 1 FROM public.clan_members WHERE user_id = auth.uid()) THEN
      RAISE EXCEPTION 'You already belong to a clan';
    END IF;
    INSERT INTO public.clan_members (clan_id, user_id, username, role, is_online, last_seen, accent)
    VALUES (v_invite.clan_id, auth.uid(), v_username, 'Member', true, 'Online now', 'purple');
    UPDATE public.community_clans SET members = members + 1 WHERE id = v_invite.clan_id;
  ELSE
    SELECT name INTO v_group_name FROM public.community_teams WHERE id = v_invite.team_id FOR UPDATE;
    IF v_group_name IS NULL THEN RAISE EXCEPTION 'Team is no longer available'; END IF;
    IF EXISTS (SELECT 1 FROM public.community_teams WHERE owner_id = auth.uid()) OR EXISTS (SELECT 1 FROM public.strike_squad_members WHERE user_id = auth.uid()) THEN
      RAISE EXCEPTION 'You already belong to a team';
    END IF;
    INSERT INTO public.strike_squad_members (team_id, user_id, username, role, is_online, is_live, kd, accent)
    VALUES (v_invite.team_id, auth.uid(), v_username, 'Member', true, false, 0, 'gold');
    UPDATE public.community_teams SET members = members + 1 WHERE id = v_invite.team_id;
  END IF;

  UPDATE public.group_invites SET status = 'accepted', updated_at = now() WHERE id = v_invite.id;
  DELETE FROM public.player_notifications WHERE user_id = auth.uid() AND related_id = 'group-invite:' || v_invite.id::text;
  RETURN jsonb_build_object('success', true, 'status', 'accepted', 'group_name', v_group_name);
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_to_group_join_request(
  p_request_id uuid,
  p_decision text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_request public.group_join_requests;
  v_username text;
  v_group_name text;
  v_requester_id uuid;
BEGIN
  IF auth.uid() IS NULL OR p_decision NOT IN ('accepted', 'declined') THEN
    RAISE EXCEPTION 'Invalid join-request response';
  END IF;

  SELECT * INTO v_request
  FROM public.group_join_requests
  WHERE id = p_request_id
    AND status = 'pending'
    AND (
      EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = group_join_requests.clan_id AND c.owner_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = group_join_requests.team_id AND t.owner_id = auth.uid())
    )
  FOR UPDATE;

  IF v_request.id IS NULL THEN RAISE EXCEPTION 'Join request is no longer available'; END IF;
  v_requester_id := v_request.requester_id;

  IF p_decision = 'declined' THEN
    UPDATE public.group_join_requests SET status = 'declined', updated_at = now() WHERE id = v_request.id;
    DELETE FROM public.player_notifications WHERE user_id = auth.uid() AND related_id = 'join-request:' || v_request.id::text;
    RETURN jsonb_build_object('success', true, 'status', 'declined');
  END IF;

  SELECT username INTO v_username FROM public.player_profiles WHERE id = v_requester_id;
  IF v_username IS NULL OR trim(v_username) = '' THEN RAISE EXCEPTION 'Player profile is not ready'; END IF;

  IF v_request.clan_id IS NOT NULL THEN
    SELECT name INTO v_group_name FROM public.community_clans WHERE id = v_request.clan_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.community_clans WHERE owner_id = v_requester_id) OR EXISTS (SELECT 1 FROM public.clan_members WHERE user_id = v_requester_id) THEN
      RAISE EXCEPTION 'Player already belongs to a clan';
    END IF;
    INSERT INTO public.clan_members (clan_id, user_id, username, role, is_online, last_seen, accent)
    VALUES (v_request.clan_id, v_requester_id, v_username, 'Member', true, 'Online now', 'purple');
    UPDATE public.community_clans SET members = members + 1 WHERE id = v_request.clan_id;
  ELSE
    SELECT name INTO v_group_name FROM public.community_teams WHERE id = v_request.team_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.community_teams WHERE owner_id = v_requester_id) OR EXISTS (SELECT 1 FROM public.strike_squad_members WHERE user_id = v_requester_id) THEN
      RAISE EXCEPTION 'Player already belongs to a team';
    END IF;
    INSERT INTO public.strike_squad_members (team_id, user_id, username, role, is_online, is_live, kd, accent)
    VALUES (v_request.team_id, v_request.requester_id, v_username, 'Member', true, false, 0, 'gold');
    UPDATE public.community_teams SET members = members + 1 WHERE id = v_request.team_id;
  END IF;

  UPDATE public.group_join_requests SET status = 'accepted', updated_at = now() WHERE id = v_request.id;
  DELETE FROM public.player_notifications WHERE user_id = auth.uid() AND related_id = 'join-request:' || v_request.id::text;
  RETURN jsonb_build_object('success', true, 'status', 'accepted', 'group_name', v_group_name);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.respond_to_group_invite(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_group_invite(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.respond_to_group_join_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_group_join_request(uuid, text) TO authenticated;