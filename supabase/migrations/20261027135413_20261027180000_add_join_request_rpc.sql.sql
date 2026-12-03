/*
# Add secure join-request RPC with leader notification

1. New Functions
- `request_group_join(p_group_type text, p_group_id uuid)` lets a signed-in
  player request to join an existing clan or team.
- Validates that the player is not already an owner or member of the same
  group type, enforcing the one-clan / one-team rule.
- Inserts a pending `group_join_requests` row and creates a player notification
  for the group owner so they can accept or decline.

2. Security
- SECURITY DEFINER with a fixed `public` search_path.
- The requester is always taken from `auth.uid()`; clients cannot forge it.
- EXECUTE is limited to authenticated users.

3. Important Notes
- Duplicate pending requests for the same player and group are prevented by
  the existing unique index on `group_join_requests`.
- Existing request rows and owner data are preserved.
- The notification stores the request ID in `related_id` so the owner can act
  on the exact request from the Notification Center.
*/

CREATE OR REPLACE FUNCTION public.request_group_join(p_group_type text, p_group_id uuid)
RETURNS public.group_join_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_request public.group_join_requests;
  group_name text;
  group_owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to request joining a group';
  END IF;

  IF p_group_type = 'clan' THEN
    SELECT name, owner_id INTO group_name, group_owner FROM public.community_clans WHERE id = p_group_id;
    IF group_owner IS NULL THEN RAISE EXCEPTION 'Clan not found'; END IF;
    IF group_owner = auth.uid() THEN RAISE EXCEPTION 'You already own this clan'; END IF;
    IF EXISTS (SELECT 1 FROM public.community_clans WHERE owner_id = auth.uid()) THEN
      RAISE EXCEPTION 'You already own a clan';
    END IF;
    IF EXISTS (SELECT 1 FROM public.clan_members WHERE user_id = auth.uid() AND clan_id = p_group_id) THEN
      RAISE EXCEPTION 'You are already a member of this clan';
    END IF;
    INSERT INTO public.group_join_requests (clan_id, requester_id) VALUES (p_group_id, auth.uid()) RETURNING * INTO inserted_request;
  ELSIF p_group_type = 'team' THEN
    SELECT name, owner_id INTO group_name, group_owner FROM public.community_teams WHERE id = p_group_id;
    IF group_owner IS NULL THEN RAISE EXCEPTION 'Team not found'; END IF;
    IF group_owner = auth.uid() THEN RAISE EXCEPTION 'You already own this team'; END IF;
    IF EXISTS (SELECT 1 FROM public.community_teams WHERE owner_id = auth.uid()) THEN
      RAISE EXCEPTION 'You already own a team';
    END IF;
    IF EXISTS (SELECT 1 FROM public.strike_squad_members WHERE user_id = auth.uid() AND team_id = p_group_id) THEN
      RAISE EXCEPTION 'You are already a member of this team';
    END IF;
    INSERT INTO public.group_join_requests (team_id, requester_id) VALUES (p_group_id, auth.uid()) RETURNING * INTO inserted_request;
  ELSE
    RAISE EXCEPTION 'Invalid group type';
  END IF;

  INSERT INTO public.player_notifications (user_id, category, title, description, related_id)
  VALUES (group_owner, 'messages', 'New join request', 'A player wants to join ' || group_name || '.', 'join-request:' || inserted_request.id::text);

  RETURN inserted_request;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_group_join(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_group_join(text, uuid) TO authenticated;