/*
# Use the game tag as the player's username

1. Summary
- A player's Game Tag entered at registration becomes their username everywhere it is shown.
- Game tags must be unique (case-insensitive). Taken tags are rejected.
- Existing registered players get their username set to their registered Game Tag.

2. Modified objects
- `save_player_registration`: now also sets `player_profiles.username` to the Game Tag, rejects a tag already used by another player, and maps a race-condition duplicate to the same message.
- `create_player_profile` (runs when an account is created): uses the Game Tag supplied at signup instead of the email prefix, so the uniqueness rule can apply from the start.
- Backfill: `player_profiles.username` and `app_profiles.display_name` are set to the Game Tag for every account that has one. Accounts without a Game Tag (admin, sub-admin) are not changed.

3. New objects
- `is_game_tag_available(text)`: returns true when a tag is free. Callable before sign-in so the signup form can warn early.
- Unique index `player_profiles_username_lower_key` on lower(trimmed username).

4. Security
- `is_game_tag_available` is granted to `anon` and `authenticated` only and reveals nothing beyond availability.
- Both functions keep their SECURITY DEFINER setting and fixed search path.

5. Notes
- The index creation fails if two profiles already share a username ignoring case. Duplicate game tags were checked before this migration and none exist.
*/

CREATE OR REPLACE FUNCTION public.create_player_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
INSERT INTO public.player_profiles (id, username, level, tier, bio, matches, wins, kd_ratio, earnings, wallet_balance, welcome_bonus_granted)
VALUES (
NEW.id,
COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'game_tag'), ''), split_part(NEW.email, '@', 1), 'Player'),
1,
'Unranked',
'',
0, 0, 0, 0,
300,
true
)
ON CONFLICT (id) DO NOTHING;
RETURN NEW;
END;
$function$;

UPDATE public.player_profiles pp
SET username = btrim(ap.game_tag),
updated_at = now()
FROM public.app_profiles ap
WHERE ap.id = pp.id
AND ap.game_tag IS NOT NULL
AND btrim(ap.game_tag) <> ''
AND pp.username IS DISTINCT FROM btrim(ap.game_tag);

UPDATE public.app_profiles
SET display_name = btrim(game_tag),
updated_at = now()
WHERE game_tag IS NOT NULL
AND btrim(game_tag) <> ''
AND display_name IS DISTINCT FROM btrim(game_tag);

CREATE UNIQUE INDEX IF NOT EXISTS player_profiles_username_lower_key
ON public.player_profiles ((lower(btrim(username))));

CREATE OR REPLACE FUNCTION public.is_game_tag_available(p_game_tag text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
IF p_game_tag IS NULL OR btrim(p_game_tag) = '' THEN
RETURN false;
END IF;

RETURN NOT EXISTS (
SELECT 1 FROM public.player_profiles
WHERE lower(btrim(username)) = lower(btrim(p_game_tag))
AND id IS DISTINCT FROM auth.uid()
);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.is_game_tag_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_game_tag_available(text) TO anon, authenticated;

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

IF NOT public.is_game_tag_available(p_game_tag) THEN
RAISE EXCEPTION 'That game tag is already taken. Choose another.';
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

BEGIN
UPDATE public.player_profiles
SET username = btrim(p_game_tag),
currency = v_currency,
country = btrim(p_country),
updated_at = now()
WHERE id = auth.uid();
EXCEPTION WHEN unique_violation THEN
RAISE EXCEPTION 'That game tag is already taken. Choose another.';
END;
END;
$function$;
