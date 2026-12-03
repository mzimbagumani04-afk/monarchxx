-- Sub-admin read-only player profiles: team affiliation reads the strike squad roster table

CREATE OR REPLACE FUNCTION public.sub_admin_player_profile(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
v_profile jsonb;
BEGIN
IF NOT (public.is_sub_admin() OR public.is_app_admin()) THEN RAISE EXCEPTION 'Not authorized'; END IF;

SELECT to_jsonb(p) INTO v_profile FROM (
  SELECT pp.id, pp.game_tag, pp.username, pp.player_id, pp.level, pp.tier, pp.bio, pp.avatar_url,
         pp.matches, pp.wins, pp.kd_ratio, pp.earnings, pp.wallet_balance, pp.wallet_balance_usd,
         pp.currency, pp.country, ap.status, pp.updated_at
  FROM public.player_profiles pp
  LEFT JOIN public.app_profiles ap ON ap.id = pp.id
  WHERE pp.id = p_user_id
) p;
IF v_profile IS NULL THEN RAISE EXCEPTION 'Player not found'; END IF;

RETURN jsonb_build_object(
  'profile', v_profile,
  'wallet_transactions', (
    SELECT COALESCE(jsonb_agg(to_jsonb(w)), '[]'::jsonb) FROM (
      SELECT id, direction, amount, title, tag, currency, occurred_at, created_at
      FROM public.wallet_transactions WHERE user_id = p_user_id
      ORDER BY created_at DESC LIMIT 100
    ) w
  ),
  'tournament_entries', (
    SELECT COALESCE(jsonb_agg(to_jsonb(e)), '[]'::jsonb) FROM (
      SELECT x.id, x.joined_at, t.title, x.entry_type
      FROM (
        SELECT pte.id, pte.tournament_id, pte.joined_at, 'Solo'::text AS entry_type
        FROM public.player_tournament_entries pte WHERE pte.user_id = p_user_id
        UNION ALL
        SELECT gte.id, gte.tournament_id, gte.created_at, initcap(gte.group_type) || ' (leader)'
        FROM public.group_tournament_entries gte WHERE gte.leader_id = p_user_id
      ) x
      LEFT JOIN public.homepage_tournaments t ON t.id = x.tournament_id
      ORDER BY x.joined_at DESC LIMIT 100
    ) e
  ),
  'posts', (
    SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb) FROM (
      SELECT id, body, media_url, media_type, likes, comments, created_at
      FROM public.community_posts
      WHERE owner_id = p_user_id OR user_id = p_user_id
      ORDER BY created_at DESC LIMIT 20
    ) c
  ),
  'clan', (
    SELECT to_jsonb(k) FROM (
      SELECT c.id, c.name, c.tag, 'Owner'::text AS role FROM public.community_clans c WHERE c.owner_id = p_user_id
      UNION ALL
      SELECT c.id, c.name, c.tag, cm.role FROM public.clan_members cm JOIN public.community_clans c ON c.id = cm.clan_id WHERE cm.user_id = p_user_id
      LIMIT 1
    ) k
  ),
  'team', (
    SELECT to_jsonb(k) FROM (
      SELECT t.id, t.name, 'Owner'::text AS role FROM public.community_teams t WHERE t.owner_id = p_user_id
      UNION ALL
      SELECT t.id, t.name, ssm.role FROM public.strike_squad_members ssm JOIN public.community_teams t ON t.id = ssm.team_id WHERE ssm.user_id = p_user_id
      LIMIT 1
    ) k
  )
);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.sub_admin_player_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sub_admin_player_profile(uuid) TO authenticated;
