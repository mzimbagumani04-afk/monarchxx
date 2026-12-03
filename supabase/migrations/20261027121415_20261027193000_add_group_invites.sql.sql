/*
# Add secure clan and team invitations

1. New Tables
- `group_invites` stores invitations sent by a clan or team owner to an
  authenticated player.
- `id` identifies the invitation.
- `group_type` is `clan` or `team`.
- `clan_id` or `team_id` identifies exactly one real player-created group.
- `inviter_id` is filled from the signed-in account.
- `invitee_id` identifies the friend receiving the invitation.
- `status` is pending, accepted, or declined.
- `created_at` and `updated_at` record invitation timing.
2. Security
- RLS is enabled and authenticated players can only read invitations they
  sent or received.
- A SECURITY DEFINER RPC authorizes the caller as the selected clan/team owner
  and validates the invitee before inserting an invitation.
- The client cannot forge the inviter identity or send an invite for a group it
  does not own.
3. Important Notes
- Duplicate pending invitations for the same group and player are prevented.
- Existing join-request data is preserved and unchanged.
*/

CREATE TABLE IF NOT EXISTS public.group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_type text NOT NULL CHECK (group_type IN ('clan', 'team')),
  clan_id uuid REFERENCES public.community_clans(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.community_teams(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((group_type = 'clan' AND clan_id IS NOT NULL AND team_id IS NULL) OR (group_type = 'team' AND team_id IS NOT NULL AND clan_id IS NULL)),
  CHECK (inviter_id <> invitee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS group_invites_pending_clan_key ON public.group_invites (clan_id, invitee_id) WHERE status = 'pending' AND clan_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS group_invites_pending_team_key ON public.group_invites (team_id, invitee_id) WHERE status = 'pending' AND team_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS group_invites_invitee_idx ON public.group_invites (invitee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS group_invites_inviter_idx ON public.group_invites (inviter_id, created_at DESC);

ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.group_invites TO authenticated;

DROP POLICY IF EXISTS "group_invites_select_participant" ON public.group_invites;
CREATE POLICY "group_invites_select_participant" ON public.group_invites FOR SELECT TO authenticated USING (inviter_id = auth.uid() OR invitee_id = auth.uid());

DROP POLICY IF EXISTS "group_invites_update_recipient" ON public.group_invites;
CREATE POLICY "group_invites_update_recipient" ON public.group_invites FOR UPDATE TO authenticated USING (invitee_id = auth.uid()) WITH CHECK (invitee_id = auth.uid() AND status IN ('accepted', 'declined'));

CREATE OR REPLACE FUNCTION public.send_group_invite(p_group_type text, p_group_id uuid, p_invitee_id uuid)
RETURNS public.group_invites
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_invite public.group_invites;
BEGIN
  IF auth.uid() IS NULL OR p_invitee_id IS NULL OR p_invitee_id = auth.uid() THEN
    RAISE EXCEPTION 'Invalid invitation';
  END IF;
  IF p_group_type = 'clan' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_clans WHERE id = p_group_id AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    INSERT INTO public.group_invites (group_type, clan_id, inviter_id, invitee_id) VALUES ('clan', p_group_id, auth.uid(), p_invitee_id) RETURNING * INTO inserted_invite;
  ELSIF p_group_type = 'team' THEN
    IF NOT EXISTS (SELECT 1 FROM public.community_teams WHERE id = p_group_id AND owner_id = auth.uid()) THEN RAISE EXCEPTION 'Not authorized'; END IF;
    INSERT INTO public.group_invites (group_type, team_id, inviter_id, invitee_id) VALUES ('team', p_group_id, auth.uid(), p_invitee_id) RETURNING * INTO inserted_invite;
  ELSE
    RAISE EXCEPTION 'Invalid group type';
  END IF;
  RETURN inserted_invite;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.send_group_invite(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_group_invite(text, uuid, uuid) TO authenticated;
