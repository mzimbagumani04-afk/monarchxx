/*
# Add game column to homepage tournaments

1. Modified Tables
- `homepage_tournaments`: new nullable `game` column.

2. Allowed values
- `chess`, `codm`, `free_fire`, `pubg`, `delta_force`.
- Existing tournaments keep `game` empty until an admin sets it; they do not appear on game pages until then.

3. Security
- No RLS or grant changes. The column inherits the table's existing policies.
*/

ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS game text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'homepage_tournaments_game_check'
  ) THEN
    ALTER TABLE homepage_tournaments
      ADD CONSTRAINT homepage_tournaments_game_check
      CHECK (game IS NULL OR game IN ('chess', 'codm', 'free_fire', 'pubg', 'delta_force'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS homepage_tournaments_game_idx ON homepage_tournaments (game);
