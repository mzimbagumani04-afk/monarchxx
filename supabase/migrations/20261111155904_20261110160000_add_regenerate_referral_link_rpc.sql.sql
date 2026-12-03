/*
# Add regenerate_referral_link RPC + realtime on referral_links

## Summary

Adds a new admin-only RPC `regenerate_referral_link(p_player_id uuid)` that creates a brand-new
referral code for a player, replacing their existing one. The old code becomes invalid; any
existing `referred_by` links on player_profiles are preserved (they point to the referrer's user id,
not the code). The player's new link is immediately visible to both admin and player.

Also adds the `referral_links` table to the realtime publication so that when the admin activates,
deactivates, or regenerates a link, the player's wallet and profile pages receive a live update
and re-fetch the latest referral details.

## New Functions
- `regenerate_referral_link(p_player_id uuid)`: SECURITY DEFINER, admin-only. Generates a new
  8-character uppercase code, updates the existing `referral_links` row (preserving is_active
  state and activated_at), and returns the new code.

## Security
- `regenerate_referral_link`: REVOKE from PUBLIC/anon, GRANT to authenticated. Checks is_app_admin().
- No new tables or columns. No RLS policy changes.
*/

CREATE OR REPLACE FUNCTION public.regenerate_referral_link(p_player_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_code text;
  v_existing record;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT referral_code, is_active, activated_at INTO v_existing
  FROM public.referral_links WHERE referrer_id = p_player_id;

  IF v_existing IS NULL THEN
    RAISE EXCEPTION 'No referral link exists for this player';
  END IF;

  new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  UPDATE public.referral_links
  SET referral_code = new_code
  WHERE referrer_id = p_player_id;

  RETURN new_code;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.regenerate_referral_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_referral_link(uuid) TO authenticated;

-- Add referral_links to realtime publication so players get live updates
-- when admin activates/deactivates/regenerates their link.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public'
    AND tablename = 'referral_links'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.referral_links;
  END IF;
END
$$;
