/*
# Clan/team rosters visible to all players + admin can remove tournament entrants

1. Member visibility fix
- The SELECT policy on `clan_members` ("read_own_clan_members") only let each
  player see their OWN membership row, so clan members could never see each
  other and rosters looked empty. Replaced with "read_clan_rosters": any
  signed-in player can read the roster of any clan. Roster rows contain only
  display data (username, role, online flag) already shown on directory pages.
- Same fix applied to `strike_squad_members` (team rosters): replaced
  "read_own_team_members" with "read_team_rosters" for signed-in players.
- Write policies (insert/update/delete) are unchanged: only the clan/team
  owner can modify rosters.

2. Member count re-sync
- The stored `members` number on clans and teams had drifted from the real
  number of member rows. Re-ran the one-time backfill so every clan and team
  shows its true count (owner + member rows). The existing triggers keep it
  in sync going forward.

3. New function: remove_player_from_tournament (admin only)
- Lets an admin remove a player from a tournament, with an automatic refund:
  - Solo entrant: deletes the entry from `player_tournament_entries` and
    refunds the tournament entry fee to the player's wallet in their own
    currency (ZAR or USD column), recording a credit in `wallet_transactions`.
  - Clan/team entry: if the player has no solo entry but is the leader of a
    registered clan/team, deletes the group entry and refunds the fee to the
    clan/team wallet, recording a credit for the leader.
  - Free tournaments (fee 0 or flagged free) refund nothing.
  - Removes any pending tournament-mate rows referencing the removed player
    or group, so the slot can be re-filled.
  - Re-opens registration if the tournament had auto-closed because it was
    full and now has open slots.
- Returns a jsonb result with success flag and message.

4. Security
- `remove_player_from_tournament` is SECURITY DEFINER with a fixed search_path.
- It checks `is_app_admin()` internally and EXECUTE is granted to
  `authenticated` only (revoked from PUBLIC and anon).
- No other grants or policies change.
*/

-- 1. Roster visibility ------------------------------------------------------

DROP POLICY IF EXISTS "read_own_clan_members" ON public.clan_members;
DROP POLICY IF EXISTS "read_clan_rosters" ON public.clan_members;
CREATE POLICY "read_clan_rosters" ON public.clan_members
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "read_own_team_members" ON public.strike_squad_members;
DROP POLICY IF EXISTS "read_team_rosters" ON public.strike_squad_members;
CREATE POLICY "read_team_rosters" ON public.strike_squad_members
  FOR SELECT TO authenticated USING (true);

-- 2. Member count re-sync ---------------------------------------------------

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

-- 3. Admin removal function -------------------------------------------------

CREATE OR REPLACE FUNCTION public.remove_player_from_tournament(
  p_tournament_id text,
  p_player_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fee numeric;
  v_is_free boolean;
  v_team_count integer;
  v_capacity integer;
  v_entry uuid;
  v_currency text;
  v_player_id text;
  v_game_tag text;
  v_group_type text;
  v_group_id uuid;
  v_group_name text;
  v_leader_player text;
  v_open_count integer;
  v_title text;
BEGIN
  IF NOT public.is_app_admin() THEN
    RETURN jsonb_build_object('success', false, 'message', 'Only admins can remove players from tournaments.');
  END IF;

  SELECT entry_fee, is_free, team_count, title INTO v_fee, v_is_free, v_team_count, v_title
  FROM public.homepage_tournaments WHERE id = p_tournament_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Tournament not found.');
  END IF;
  v_fee := CASE WHEN coalesce(v_is_free, false) THEN 0 ELSE coalesce(v_fee, 0) END;

  -- Solo entrant ------------------------------------------------------------
  SELECT id INTO v_entry FROM public.player_tournament_entries
  WHERE user_id = p_player_id AND tournament_id = p_tournament_id;

  IF v_entry IS NOT NULL THEN
    DELETE FROM public.player_tournament_entries WHERE id = v_entry;

    IF v_fee > 0 THEN
      SELECT currency, player_id, game_tag INTO v_currency, v_player_id, v_game_tag
      FROM public.player_profiles WHERE id = p_player_id;
      IF v_currency IS NULL THEN v_currency := 'ZAR'; END IF;

      IF v_currency = 'USD' THEN
        UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + v_fee, updated_at = now()
        WHERE id = p_player_id;
      ELSE
        UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_fee, updated_at = now()
        WHERE id = p_player_id;
      END IF;

      INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency)
      VALUES (p_player_id, v_player_id, v_game_tag, 'credit', v_fee, 'Entry Refund', 'Tournament entry refund',
              'Refund — removed from ' || coalesce(v_title, 'tournament'), 'Just now', 'green', v_currency);
    END IF;

    DELETE FROM public.tournament_entry_mates
    WHERE tournament_id = p_tournament_id AND user_id = p_player_id AND status = 'pending';
  ELSE
    -- Clan/team entry led by this player ------------------------------------
    SELECT group_type, group_id, entry_fee INTO v_group_type, v_group_id, v_fee
    FROM public.group_tournament_entries
    WHERE tournament_id = p_tournament_id AND leader_id = p_player_id;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'message', 'This player is not registered in the tournament.');
    END IF;
    v_fee := coalesce(v_fee, 0);

    DELETE FROM public.group_tournament_entries
    WHERE tournament_id = p_tournament_id AND group_type = v_group_type AND group_id = v_group_id;

    IF v_fee > 0 THEN
      IF v_group_type = 'clan' THEN
        UPDATE public.community_clans SET wallet_balance = wallet_balance + v_fee WHERE id = v_group_id
          RETURNING name INTO v_group_name;
      ELSE
        UPDATE public.community_teams SET wallet_balance = wallet_balance + v_fee WHERE id = v_group_id
          RETURNING name INTO v_group_name;
      END IF;

      SELECT player_id INTO v_leader_player FROM public.player_profiles WHERE id = p_player_id;

      INSERT INTO public.wallet_transactions (user_id, player_id, direction, amount, title, description, occurred_at, accent, currency)
      VALUES (p_player_id, v_leader_player, 'credit', v_fee, 'Entry Refund',
              'Refund — ' || coalesce(v_group_name, 'group') || ' removed from ' || coalesce(v_title, 'tournament'),
              'Just now', 'green', public.group_wallet_currency(v_group_type, v_group_id));
    END IF;

    DELETE FROM public.tournament_entry_mates
    WHERE tournament_id = p_tournament_id AND group_id = v_group_id AND status = 'pending';
  END IF;

  -- Re-open registration if the tournament was auto-closed while full -------
  SELECT count(*) INTO v_open_count FROM public.player_tournament_entries WHERE tournament_id = p_tournament_id;
  SELECT count(*) INTO v_capacity FROM public.group_tournament_entries WHERE tournament_id = p_tournament_id;
  v_open_count := v_open_count + v_capacity;

  IF coalesce(v_team_count, 0) > 0 AND v_open_count < v_team_count THEN
    UPDATE public.homepage_tournaments SET entries_closed = false
    WHERE id = p_tournament_id AND entries_closed = true;
  END IF;

  RETURN jsonb_build_object('success', true, 'message', 'Player removed from the tournament.' || CASE WHEN v_fee > 0 THEN ' The entry fee was refunded.' ELSE '' END);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.remove_player_from_tournament(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_player_from_tournament(text, uuid) TO authenticated;
