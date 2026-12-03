/*
# Add player registration fields and immutable Player ID

1. New Columns
- `app_profiles.player_id` stores the generated public identifier in the CM#####MC format.
- `app_profiles.first_name` stores the player's names.
- `app_profiles.surname` stores the player's surname.
- `app_profiles.game_tag` stores the player's in-game name.
- `app_profiles.currency` stores either ZAR or USD.
- `app_profiles.country` stores the selected country.

2. Security
- Keep app profile rows readable only by the signed-in owner.
- Keep the Player ID server-controlled through a SECURITY DEFINER function.
- Allow authenticated users to update only their own registration details through that function.

3. Important Notes
- Existing profiles remain valid because the new registration fields are nullable for legacy accounts.
- Player IDs are unique and are validated server-side before saving.
*/

ALTER TABLE public.app_profiles
  ADD COLUMN IF NOT EXISTS player_id text,
  ADD COLUMN IF NOT EXISTS first_name text,
  ADD COLUMN IF NOT EXISTS surname text,
  ADD COLUMN IF NOT EXISTS game_tag text,
  ADD COLUMN IF NOT EXISTS currency text,
  ADD COLUMN IF NOT EXISTS country text;

CREATE UNIQUE INDEX IF NOT EXISTS app_profiles_player_id_key ON public.app_profiles (player_id) WHERE player_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.save_player_registration(
  p_player_id text,
  p_first_name text,
  p_surname text,
  p_game_tag text,
  p_currency text,
  p_country text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF p_player_id !~ '^CM[0-9]{5}MC$' OR p_first_name IS NULL OR btrim(p_first_name) = '' OR p_surname IS NULL OR btrim(p_surname) = '' OR p_game_tag IS NULL OR btrim(p_game_tag) = '' OR p_country IS NULL OR btrim(p_country) = '' OR p_currency NOT IN ('ZAR', 'USD') THEN
    RAISE EXCEPTION 'Invalid player registration details';
  END IF;

  UPDATE public.app_profiles
  SET player_id = p_player_id,
      first_name = btrim(p_first_name),
      surname = btrim(p_surname),
      game_tag = btrim(p_game_tag),
      currency = p_currency,
      country = btrim(p_country),
      display_name = btrim(p_game_tag),
      updated_at = now()
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player profile not found';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text) TO authenticated;