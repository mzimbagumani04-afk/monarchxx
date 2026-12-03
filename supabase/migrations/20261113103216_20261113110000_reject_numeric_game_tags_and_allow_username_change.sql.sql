/*
# Reject number-only game tags and let players change their username

1. Summary
- Some players signed up with a game tag made only of digits (e.g. "7640215320921833473").
  Because the game tag becomes the username everywhere, those players displayed long
  number strings instead of a name. Two changes fix the root cause:
  - New registrations with a tag containing no letters are rejected with a clear message.
  - `is_game_tag_available` also rejects tags without letters so the signup form and
    `save_player_registration` both enforce the rule.
- Players can now change their own username (game tag) from Profile Settings via the
  new `change_username` RPC. The same rules apply: must contain a letter, must be
  unique (case-insensitive), 3-20 characters. The change also updates the game tag
  and display name in `app_profiles` so everything stays in sync.

2. Modified functions
- `is_game_tag_available(text)`: returns false for tags without at least one letter.
- `save_player_registration(...)`: rejects tags without at least one letter.

3. New function
- `change_username(p_username text)`: updates the signed-in player's
  `player_profiles.username`, and `app_profiles.game_tag` + `display_name`.
  Raises a readable error for empty/numeric/too-short/too-long tags and for a tag
  already taken by another player. Executable by `authenticated` only.

4. Data fix (one-time)
- The three affected players (usernames "7640215320921833473",
  "7449115113079898113", "7483942814793793537") get a readable fallback username
  based on the first part of their email, keeping the unique-name rule intact.
  If a fallback name is taken, a number suffix is added. Their app_profiles
  display_name is updated to match. They can pick a final name via the new
  change-username option in Profile Settings.
*/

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
IF p_game_tag !~ '[A-Za-z]' THEN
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

IF p_game_tag !~ '[A-Za-z]' THEN
RAISE EXCEPTION 'Your game tag must include at least one letter';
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

CREATE OR REPLACE FUNCTION public.change_username(p_username text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
v_name text;
BEGIN
v_name := btrim(p_username);

IF v_name IS NULL OR v_name = '' THEN
RAISE EXCEPTION 'Please enter a username';
END IF;
IF char_length(v_name) < 3 OR char_length(v_name) > 20 THEN
RAISE EXCEPTION 'Username must be 3 to 20 characters';
END IF;
IF v_name !~ '[A-Za-z]' THEN
RAISE EXCEPTION 'Username must include at least one letter';
END IF;

IF NOT EXISTS (
SELECT 1 FROM public.app_profiles ap
WHERE ap.id = auth.uid()
) THEN
RAISE EXCEPTION 'You must be signed in to change your username';
END IF;

BEGIN
UPDATE public.player_profiles
SET username = v_name,
updated_at = now()
WHERE id = auth.uid();
EXCEPTION WHEN unique_violation THEN
RAISE EXCEPTION 'That username is already taken. Choose another.';
END;

UPDATE public.app_profiles
SET game_tag = v_name,
display_name = v_name,
updated_at = now()
WHERE id = auth.uid();
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.change_username(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_username(text) TO authenticated;

-- Data fix: give the three number-only players a readable fallback name.
-- First choice comes from the letters in their email; add a numeric suffix when taken.
DO $fix$
DECLARE
r record;
v_base text;
v_candidate text;
v_suffix int;
v_taken boolean;
BEGIN
FOR r IN
SELECT pp.id, ap.email
FROM public.player_profiles pp
JOIN public.app_profiles ap ON ap.id = pp.id
WHERE pp.username ~ '^[0-9]{6,}$'
LOOP
v_base := regexp_replace(split_part(COALESCE(r.email, ''), '@', 1), '[^A-Za-z]', '', 'g');
IF v_base IS NULL OR char_length(v_base) < 3 THEN
v_base := 'MonarchPlayer';
END IF;
v_base := initcap(v_base);
v_candidate := v_base;
v_suffix := 1;
LOOP
SELECT EXISTS (
SELECT 1 FROM public.player_profiles
WHERE lower(btrim(username)) = lower(v_candidate)
AND id IS DISTINCT FROM r.id
) INTO v_taken;
EXIT WHEN NOT v_taken;
v_suffix := v_suffix + 1;
v_candidate := v_base || v_suffix::text;
END LOOP;

UPDATE public.player_profiles
SET username = v_candidate, updated_at = now()
WHERE id = r.id;

UPDATE public.app_profiles
SET display_name = v_candidate, updated_at = now()
WHERE id = r.id;
END LOOP;
END;
$fix$;
