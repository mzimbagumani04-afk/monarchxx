/*
# Route Battle Royale / Free for All game modes into the tournament mode column

1. Purpose
- Tournaments created with the "Battle Royale (BR)" or "Free for All (FFA)" game mode
  must NOT show an elimination bracket. The app's bracket checks read the `mode`
  column of `homepage_tournaments`, but the create form only stored the game mode
  in `subtitle`, leaving `mode` as 'Solo'/'Team'. This backfills `mode` from
  `subtitle` for existing rows so bracketless modes behave correctly everywhere.

2. Modified Tables
- `homepage_tournaments`: for rows whose `subtitle` matches Battle Royale, BR,
  Free for All, or FFA (case-insensitive), set `mode = subtitle`. All other rows
  are untouched.

3. Security
- No RLS, policy, or grant changes. Data-only migration.

4. Notes
- Idempotent: re-running matches nothing new once applied.
- Forward-going fixes live in the app code (create + edit forms now write the
  game mode into `mode` directly).
*/

UPDATE homepage_tournaments
SET mode = subtitle
WHERE subtitle IS NOT NULL
  AND subtitle ~* 'battle.?royale|\mbr\M|free.?for.?all|\mffa\M'
  AND mode IS DISTINCT FROM subtitle;
