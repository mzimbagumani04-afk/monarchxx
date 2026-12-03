/*
# Add create-account profile fields

## Purpose
Stores the information collected by the cinematic Create Account form and
makes the selected wallet currency available to the player profile.

## Changes
1. Adds `first_name` for the player's given name.
2. Adds `surname` for the player's family name.
3. Adds `game_tag` for the player's in-game tag.
4. Adds `currency` with a safe default of `ZAR`; supported values are `ZAR` and `USD`.
5. Adds `country` for the player's selected country.

## Security
- No new tables or policies are introduced.
- Existing player_profiles access rules remain in effect.
- Existing rows receive safe defaults for the new fields.
*/

ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS first_name text NOT NULL DEFAULT '';
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS surname text NOT NULL DEFAULT '';
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS game_tag text NOT NULL DEFAULT '';
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'ZAR';
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT '';