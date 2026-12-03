/*
# Add date of birth to player registration

## Purpose
The Create Account form now asks each new player for their date of birth.
The value is saved with the other registration details on the player's account.

## Changes
1. `app_profiles.date_of_birth` (date, optional): stores the player's date of birth.
   Existing accounts keep this empty.
2. `save_player_registration` now takes a date of birth as a required input.
   It rejects missing values, dates in the future, and dates more than 120 years ago.

## Security
- The function remains SECURITY DEFINER with a fixed search_path.
- EXECUTE is revoked from PUBLIC and anon and granted to authenticated only,
  matching how it was used before this change.
- No existing rows, wallet balances, or other data are changed.
*/

ALTER TABLE public.app_profiles ADD COLUMN IF NOT EXISTS date_of_birth date;

DROP FUNCTION IF EXISTS public.save_player_registration(text, text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.save_player_registration(
  p_player_id text,
  p_first_name text,
  p_surname text,
  p_game_tag text,
  p_currency text,
  p_country text,
  p_date_of_birth date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE v_currency text;
BEGIN
  IF p_player_id !~ '^CM[0-9]{5}MC$'
  OR p_first_name IS NULL OR btrim(p_first_name) = ''
  OR p_surname IS NULL OR btrim(p_surname) = ''
  OR p_game_tag IS NULL OR btrim(p_game_tag) = ''
  OR p_country IS NULL OR btrim(p_country) = ''
  OR p_date_of_birth IS NULL
  OR p_date_of_birth > current_date
  OR p_date_of_birth < (current_date - interval '120 years') THEN
    RAISE EXCEPTION 'Invalid player registration details';
  END IF;

  v_currency := CASE WHEN lower(btrim(p_country)) = 'south africa' THEN 'ZAR' ELSE 'USD' END;

  UPDATE public.app_profiles
  SET player_id = p_player_id,
      first_name = btrim(p_first_name),
      surname = btrim(p_surname),
      game_tag = btrim(p_game_tag),
      currency = v_currency,
      country = btrim(p_country),
      display_name = btrim(p_game_tag),
      date_of_birth = p_date_of_birth,
      updated_at = now()
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player profile not found';
  END IF;

  UPDATE public.player_profiles
  SET currency = v_currency,
      country = btrim(p_country),
      updated_at = now()
  WHERE id = auth.uid();
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text, date) TO authenticated;
