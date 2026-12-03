/*
# Player registration: chosen currency and 18+ age check

1. Changes
- save_player_registration now stores the currency the player chose (ZAR or USD) instead of forcing it from the country.
- The currency is locked once a player has registered: later calls cannot change it.
- Players must be at least 18 years old based on their date of birth.

2. Security
- Function stays SECURITY DEFINER, executable by authenticated only.

3. Notes
- Existing players keep their current currency.
*/

CREATE OR REPLACE FUNCTION public.save_player_registration(p_player_id text, p_first_name text, p_surname text, p_game_tag text, p_currency text, p_country text, p_date_of_birth date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_currency text;
  v_existing_currency text;
  v_registered boolean;
BEGIN
  IF p_player_id !~ '^CM[0-9]{5}MC$'
    OR p_first_name IS NULL OR btrim(p_first_name) = ''
    OR p_surname IS NULL OR btrim(p_surname) = ''
    OR p_game_tag IS NULL OR btrim(p_game_tag) = ''
    OR p_country IS NULL OR btrim(p_country) = ''
    OR p_currency IS NULL OR upper(btrim(p_currency)) NOT IN ('ZAR', 'USD')
    OR p_date_of_birth IS NULL
    OR p_date_of_birth > current_date - interval '18 years'
    OR p_date_of_birth < (current_date - interval '120 years') THEN
    RAISE EXCEPTION 'Invalid player registration details';
  END IF;

  v_currency := upper(btrim(p_currency));

  SELECT currency, player_id IS NOT NULL INTO v_existing_currency, v_registered
  FROM public.app_profiles
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player profile not found';
  END IF;

  IF v_registered AND v_existing_currency IS DISTINCT FROM v_currency THEN
    RAISE EXCEPTION 'Wallet currency is locked once your account is registered';
  END IF;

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

  UPDATE public.player_profiles
  SET currency = v_currency,
      country = btrim(p_country),
      updated_at = now()
  WHERE id = auth.uid();
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text, date) TO authenticated;
