/*
# Enable member group invitations and notifications

1. Modified Functions
- Update `send_group_invite` so any current clan member or team roster member may invite friends, not only the owner.
- Validate that the invited player is an accepted friend of the inviter.
- Create a player notification for every successfully sent invite.

2. Security
- Keep the existing SECURITY DEFINER function with a fixed `public` search path.
- Keep EXECUTE limited to authenticated users.
- The database checks group membership and friendship server-side; clients cannot forge an inviter or invite unrelated accounts.

3. Important Notes
- Existing pending-invite uniqueness rules remain unchanged.
- Existing invite rows and member data are preserved.
- The notification stores the invitation ID in `related_id` so the player can act on the exact invite.
*/

CREATE OR REPLACE FUNCTION public.send_group_invite(p_group_type text, p_group_id uuid, p_invitee_id uuid)
RETURNS public.group_invites
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_invite public.group_invites;
  group_name text;
BEGIN
  IF auth.uid() IS NULL OR p_invitee_id IS NULL OR p_invitee_id = auth.uid() THEN
    RAISE EXCEPTION 'Invalid invitation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.friend_requests
    WHERE status = 'accepted'
      AND ((sender_id = auth.uid() AND receiver_id = p_invitee_id) OR (sender_id = p_invitee_id AND receiver_id = auth.uid()))
  ) THEN
    RAISE EXCEPTION 'You can only invite accepted friends';
  END IF;

  IF p_group_type = 'clan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_group_id AND (owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.clan_members WHERE clan_id = p_group_id AND user_id = auth.uid()))) THEN
      RAISE EXCEPTION 'Not authorized';
    END IF;
    SELECT name INTO group_name FROM public.community_clans WHERE id = p_group_id;
    INSERT INTO public.group_invites (group_type, clan_id, inviter_id, invitee_id) VALUES ('clan', p_group_id, auth.uid(), p_invitee_id) RETURNING * INTO inserted_invite;
  ELSIF p_group_type = 'team' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_group_id AND (owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.strike_squad_members WHERE team_id = p_group_id AND user_id = auth.uid()))) THEN
      RAISE EXCEPTION 'Not authorized';
    END IF;
    SELECT name INTO group_name FROM public.community_teams WHERE id = p_group_id;
    INSERT INTO public.group_invites (group_type, team_id, inviter_id, invitee_id) VALUES ('team', p_group_id, auth.uid(), p_invitee_id) RETURNING * INTO inserted_invite;
  ELSE
    RAISE EXCEPTION 'Invalid group type';
  END IF;

  INSERT INTO public.player_notifications (user_id, category, title, description, related_id)
  VALUES (p_invitee_id, 'messages', 'New group invitation', 'You were invited to join ' || group_name || '.', 'group-invite:' || inserted_invite.id::text);

  RETURN inserted_invite;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.send_group_invite(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_group_invite(text, uuid, uuid) TO authenticated;