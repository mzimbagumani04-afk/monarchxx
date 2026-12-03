/*
# Keep clan and team member counts accurate

1. Problem
- The member count shown on clan and team cards, the directory, and the leaderboard was a manually stored number.
- It drifted from reality: clans showed 1 or 2 members while having no member rows, and owners were not counted.

2. Changes
- New function `refresh_group_member_count` that recalculates a group's member count as the distinct set of its owner plus its member rows.
- Triggers on clan members, team members, clans and teams that call the refresh whenever membership or ownership changes.
- One-time backfill that sets every existing clan and team to its real count.

3. Security
- Trigger functions are SECURITY DEFINER with a fixed search_path.
- EXECUTE is revoked from PUBLIC, anon and authenticated; triggers still fire.
- No table policies or grants change.

4. Important Notes
- The count includes the group owner even when the owner has no member row.
- Member rows without a linked player account are ignored.
- Re-running this migration is safe: functions are replaced and triggers are dropped before being recreated.
*/

CREATE OR REPLACE FUNCTION public.refresh_group_member_count(p_group_type text, p_group_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF p_group_type = 'clan' THEN
    SELECT count(*) INTO v_count FROM (
      SELECT owner_id AS uid FROM public.community_clans WHERE id = p_group_id
      UNION
      SELECT user_id FROM public.clan_members WHERE clan_id = p_group_id
    ) s WHERE s.uid IS NOT NULL;
    UPDATE public.community_clans SET members = v_count WHERE id = p_group_id AND members IS DISTINCT FROM v_count;
  ELSE
    SELECT count(*) INTO v_count FROM (
      SELECT owner_id AS uid FROM public.community_teams WHERE id = p_group_id
      UNION
      SELECT user_id FROM public.strike_squad_members WHERE team_id = p_group_id
    ) s WHERE s.uid IS NOT NULL;
    UPDATE public.community_teams SET members = v_count WHERE id = p_group_id AND members IS DISTINCT FROM v_count;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_clan_member_count_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.clan_id IS NOT NULL THEN
    PERFORM public.refresh_group_member_count('clan', NEW.clan_id);
  END IF;
  IF TG_OP IN ('DELETE', 'UPDATE') AND OLD.clan_id IS NOT NULL AND OLD.clan_id IS DISTINCT FROM NEW.clan_id THEN
    PERFORM public.refresh_group_member_count('clan', OLD.clan_id);
  END IF;
  IF TG_OP = 'DELETE' AND OLD.clan_id IS NOT NULL THEN
    PERFORM public.refresh_group_member_count('clan', OLD.clan_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_team_member_count_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.team_id IS NOT NULL THEN
    PERFORM public.refresh_group_member_count('team', NEW.team_id);
  END IF;
  IF TG_OP IN ('DELETE', 'UPDATE') AND OLD.team_id IS NOT NULL AND OLD.team_id IS DISTINCT FROM NEW.team_id THEN
    PERFORM public.refresh_group_member_count('team', OLD.team_id);
  END IF;
  IF TG_OP = 'DELETE' AND OLD.team_id IS NOT NULL THEN
    PERFORM public.refresh_group_member_count('team', OLD.team_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_group_owner_count_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'community_clans' THEN
    PERFORM public.refresh_group_member_count('clan', NEW.id);
  ELSE
    PERFORM public.refresh_group_member_count('team', NEW.id);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.refresh_group_member_count(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_clan_member_count_sync() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_team_member_count_sync() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_group_owner_count_sync() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS clan_members_count_sync ON public.clan_members;
CREATE TRIGGER clan_members_count_sync
AFTER INSERT OR UPDATE OR DELETE ON public.clan_members
FOR EACH ROW EXECUTE FUNCTION public.trg_clan_member_count_sync();

DROP TRIGGER IF EXISTS team_members_count_sync ON public.strike_squad_members;
CREATE TRIGGER team_members_count_sync
AFTER INSERT OR UPDATE OR DELETE ON public.strike_squad_members
FOR EACH ROW EXECUTE FUNCTION public.trg_team_member_count_sync();

DROP TRIGGER IF EXISTS clan_owner_count_sync ON public.community_clans;
CREATE TRIGGER clan_owner_count_sync
AFTER INSERT OR UPDATE OF owner_id ON public.community_clans
FOR EACH ROW EXECUTE FUNCTION public.trg_group_owner_count_sync();

DROP TRIGGER IF EXISTS team_owner_count_sync ON public.community_teams;
CREATE TRIGGER team_owner_count_sync
AFTER INSERT OR UPDATE OF owner_id ON public.community_teams
FOR EACH ROW EXECUTE FUNCTION public.trg_group_owner_count_sync();

UPDATE public.community_clans c SET members = s.cnt
FROM (
  SELECT g.id, count(DISTINCT u.uid) AS cnt FROM public.community_clans g
  LEFT JOIN LATERAL (
    SELECT g.owner_id AS uid
    UNION
    SELECT m.user_id FROM public.clan_members m WHERE m.clan_id = g.id
  ) u ON true
  WHERE u.uid IS NOT NULL
  GROUP BY g.id
) s
WHERE c.id = s.id AND c.members IS DISTINCT FROM s.cnt;

UPDATE public.community_teams t SET members = s.cnt
FROM (
  SELECT g.id, count(DISTINCT u.uid) AS cnt FROM public.community_teams g
  LEFT JOIN LATERAL (
    SELECT g.owner_id AS uid
    UNION
    SELECT m.user_id FROM public.strike_squad_members m WHERE m.team_id = g.id
  ) u ON true
  WHERE u.uid IS NOT NULL
  GROUP BY g.id
) s
WHERE t.id = s.id AND t.members IS DISTINCT FROM s.cnt;
