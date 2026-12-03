/*
# Fix admin_data_wipe: remove every player account and all linked data

## Purpose
The previous Data Wipe only looked at auth accounts. Seeded player profiles
without a sign-in account were never removed, and when no sign-in accounts
other than admins existed the function returned early and deleted nothing.
This version removes every non-admin player and their data so they must
create a new account to rejoin.

## 1. Who is removed
- Every row in player_profiles and every auth account, except owner/admin
  accounts listed in app_profiles.
- Admin and owner accounts and their profiles are never touched.

## 2. Data removed for those players
- Social: community posts, comments, likes, clan/team ownership and membership,
  join requests, friend requests, direct and group messages, live chat messages.
- Tournaments: entries, group tournament entries, wallet deductions, screenshot
  submissions made by players, group invites.
- Money: wallet transactions (by account and by player ID), withdrawal requests,
  wallet distributions, clan/team contributions and vote distributions.
- Reports and notifications: comment reports, player notifications, read state,
  notification and privacy settings.
- Profiles and sign-in accounts are deleted last, so old details cannot log in.

## 3. Admin records kept, references cleared
- Screenshot reviewer and prize payer fields are cleared (set to empty) when they
  point to a removed player, so the tournament records themselves remain.

## 4. Security
- SECURITY DEFINER, admin-only via is_app_admin(), fixed authorization code.
- EXECUTE revoked from PUBLIC and anon; granted to authenticated only.
- The whole wipe runs in one transaction: if any step fails, nothing is deleted.

## 5. Notes
- New players created after the wipe receive new Player IDs from generate_player_id().
- Returns the number of player accounts removed.
*/

CREATE OR REPLACE FUNCTION public.admin_data_wipe(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_ids uuid[];
  v_id_strings text[];
  v_player_codes text[];
  v_count integer;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF COALESCE(p_code, '') <> '9808175959086' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Invalid authentication code');
  END IF;

  SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[])
  INTO v_ids
  FROM (
    SELECT pp.id FROM public.player_profiles pp
    UNION
    SELECT u.id FROM auth.users u
  ) x
  WHERE x.id NOT IN (
    SELECT ap.id FROM public.app_profiles ap WHERE ap.role IN ('owner', 'admin')
  );

  v_count := COALESCE(array_length(v_ids, 1), 0);
  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', true, 'deleted', 0, 'message', 'No player accounts to delete');
  END IF;

  v_id_strings := ARRAY(SELECT x::text FROM unnest(v_ids) x);
  v_player_codes := ARRAY(
    SELECT pp.player_id FROM public.player_profiles pp
    WHERE pp.id = ANY(v_ids) AND pp.player_id IS NOT NULL
  );

  -- Social / community content
  DELETE FROM public.community_posts WHERE user_id = ANY(v_ids) OR owner_id = ANY(v_ids);
  DELETE FROM public.community_comments WHERE author_id = ANY(v_ids);
  DELETE FROM public.comment_likes WHERE user_id = ANY(v_ids);
  DELETE FROM public.post_likes WHERE user_id = ANY(v_ids);
  DELETE FROM public.comment_reports WHERE reporter_id = ANY(v_ids);

  -- Clan / team memberships and ownership
  DELETE FROM public.clan_members WHERE user_id = ANY(v_ids);
  DELETE FROM public.strike_squad_members WHERE user_id = ANY(v_ids);
  DELETE FROM public.community_clans WHERE owner_id = ANY(v_ids);
  DELETE FROM public.community_teams WHERE owner_id = ANY(v_ids);
  DELETE FROM public.group_join_requests WHERE requester_id = ANY(v_ids);
  DELETE FROM public.group_invites WHERE inviter_id = ANY(v_ids) OR invitee_id = ANY(v_ids);

  -- Friend / messaging
  DELETE FROM public.friend_requests WHERE sender_id = ANY(v_ids) OR receiver_id = ANY(v_ids);
  DELETE FROM public.direct_messages WHERE sender_id = ANY(v_ids) OR receiver_id = ANY(v_ids);
  DELETE FROM public.group_chat_messages WHERE sender_id = ANY(v_ids);
  DELETE FROM public.live_chat_messages WHERE sender_id = ANY(v_ids);

  -- Tournaments
  DELETE FROM public.player_tournament_entries WHERE user_id = ANY(v_ids);
  DELETE FROM public.group_tournament_entries WHERE leader_id = ANY(v_ids);
  DELETE FROM public.tournament_wallet_deductions WHERE leader_id = ANY(v_ids);
  DELETE FROM public.tournament_screenshot_submissions WHERE submitted_by = ANY(v_ids);
  UPDATE public.tournament_screenshot_submissions SET reviewer_id = NULL WHERE reviewer_id = ANY(v_ids);
  UPDATE public.tournament_prize_allocations SET paid_by = NULL WHERE paid_by = ANY(v_ids);

  -- Wallet / financial
  DELETE FROM public.wallet_transactions
    WHERE user_id = ANY(v_ids) OR player_id = ANY(v_player_codes) OR player_id = ANY(v_id_strings);
  DELETE FROM public.withdrawal_requests WHERE user_id = ANY(v_ids);
  DELETE FROM public.wallet_distributions WHERE from_user_id = ANY(v_ids) OR to_user_id = ANY(v_ids);
  DELETE FROM public.clan_wallet_contributions WHERE user_id = ANY(v_ids);
  DELETE FROM public.team_wallet_contributions WHERE user_id = ANY(v_ids);
  DELETE FROM public.clan_contributions WHERE contributor_user_id = ANY(v_id_strings);
  DELETE FROM public.team_contributions WHERE contributor_user_id = ANY(v_id_strings);
  DELETE FROM public.clan_vote_distribution WHERE user_id = ANY(v_ids);
  DELETE FROM public.team_vote_distribution WHERE user_id = ANY(v_ids);

  -- Notifications / settings / reports
  DELETE FROM public.player_notifications WHERE user_id = ANY(v_ids);
  DELETE FROM public.player_notification_read_state WHERE user_id = ANY(v_ids);
  DELETE FROM public.player_notification_settings WHERE id = ANY(v_ids);
  DELETE FROM public.player_privacy_settings WHERE id = ANY(v_id_strings);

  -- Player profiles (cascades profile_activity), then sign-in accounts
  DELETE FROM public.player_profiles WHERE id = ANY(v_ids);
  DELETE FROM auth.users WHERE id = ANY(v_ids);

  RETURN jsonb_build_object('success', true, 'deleted', v_count, 'message', 'Data wipe complete');
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_data_wipe(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_data_wipe(text) TO authenticated;
