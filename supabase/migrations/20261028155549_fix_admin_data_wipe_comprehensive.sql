/*
# Fix admin_data_wipe: clean up ALL player-related tables

## Purpose
The previous version of admin_data_wipe missed several tables that reference
player user IDs, leaving orphaned rows. It also only deleted community_posts
by user_id, missing rows where owner_id is set but user_id is null.

## What this migration does
1. Replaces admin_data_wipe with a comprehensive version that:
   - Deletes from ALL player-related tables before removing auth.users
   - Uses BOTH user_id and owner_id for community_posts
   - Cleans up: player_tournament_entries, comment_likes, post_likes,
     player_notifications, player_notification_read_state, withdrawal_requests,
     clan_wallet_contributions, team_wallet_contributions,
     clan_vote_distribution, team_vote_distribution, group_join_requests,
     player_privacy_settings (id is text, needs text cast), player_notification_settings,
     community_clans (owned), community_teams (owned)
   - Preserves the admin/owner accounts
2. The function remains SECURITY DEFINER with search_path = public
*/

CREATE OR REPLACE FUNCTION public.admin_data_wipe(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_ids uuid[];
  v_id_strings text[];
  v_count integer;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF COALESCE(p_code, '') <> '9808175959086' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Invalid authentication code');
  END IF;

  -- Collect all non-admin user IDs
  SELECT COALESCE(array_agg(u.id), ARRAY[]::uuid[])
  INTO v_ids
  FROM auth.users u
  WHERE u.id NOT IN (
    SELECT ap.id FROM public.app_profiles ap WHERE ap.role IN ('owner','admin')
  );

  v_count := COALESCE(array_length(v_ids, 1), 0);
  IF v_count = 0 THEN
    RETURN jsonb_build_object('success', true, 'deleted', 0, 'message', 'No player accounts to delete');
  END IF;

  -- Build text array for tables where id is text type
  v_id_strings := array_agg(u::text) FROM unnest(v_ids) u;

  -- Social / community content
  DELETE FROM public.community_posts WHERE user_id = ANY(v_ids) OR owner_id = ANY(v_ids);
  DELETE FROM public.community_comments WHERE author_id = ANY(v_ids);
  DELETE FROM public.comment_likes WHERE user_id = ANY(v_ids);
  DELETE FROM public.post_likes WHERE user_id = ANY(v_ids);

  -- Clan / team memberships and ownership
  DELETE FROM public.clan_members WHERE user_id = ANY(v_ids);
  DELETE FROM public.strike_squad_members WHERE user_id = ANY(v_ids);
  DELETE FROM public.community_clans WHERE owner_id = ANY(v_ids);
  DELETE FROM public.community_teams WHERE owner_id = ANY(v_ids);
  DELETE FROM public.group_join_requests WHERE requester_id = ANY(v_ids);

  -- Friend / messaging
  DELETE FROM public.friend_requests WHERE sender_id = ANY(v_ids) OR receiver_id = ANY(v_ids);
  DELETE FROM public.direct_messages WHERE sender_id = ANY(v_ids) OR receiver_id = ANY(v_ids);
  DELETE FROM public.group_chat_messages WHERE sender_id = ANY(v_ids);
  DELETE FROM public.live_chat_messages WHERE sender_id = ANY(v_ids);

  -- Tournament entries
  DELETE FROM public.player_tournament_entries WHERE user_id = ANY(v_ids);

  -- Wallet / financial
  DELETE FROM public.wallet_transactions WHERE user_id = ANY(v_ids);
  DELETE FROM public.withdrawal_requests WHERE user_id = ANY(v_ids);
  DELETE FROM public.clan_wallet_contributions WHERE user_id = ANY(v_ids);
  DELETE FROM public.team_wallet_contributions WHERE user_id = ANY(v_ids);
  DELETE FROM public.clan_vote_distribution WHERE user_id = ANY(v_ids);
  DELETE FROM public.team_vote_distribution WHERE user_id = ANY(v_ids);

  -- Notifications / settings
  DELETE FROM public.player_notifications WHERE user_id = ANY(v_ids);
  DELETE FROM public.player_notification_read_state WHERE user_id = ANY(v_ids);
  DELETE FROM public.player_notification_settings WHERE id = ANY(v_ids);
  DELETE FROM public.player_privacy_settings WHERE id = ANY(v_id_strings);

  -- Player profiles (cascades profile_activity)
  DELETE FROM public.player_profiles WHERE id = ANY(v_ids);

  -- Finally remove the auth users (cascades app_profiles, sessions, identities, etc.)
  DELETE FROM auth.users WHERE id = ANY(v_ids);

  RETURN jsonb_build_object('success', true, 'deleted', v_count, 'message', 'Data wipe complete');
END;
$function$;
