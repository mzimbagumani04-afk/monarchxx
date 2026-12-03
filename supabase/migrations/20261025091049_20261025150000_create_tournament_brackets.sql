/*
# Create tournament brackets table

1. New Tables
- `tournament_matches` stores real bracket matches for homepage tournaments.
  - tournament_id, round, position, participant_one, participant_two, winner, status.

2. Security
- tournament_matches enables RLS.
- SELECT is public (anon+authenticated) so the player app can render brackets.
- INSERT/UPDATE/DELETE are admin-only via the existing is_app_admin() helper.

3. Important Notes
- Re-running is safe (IF NOT EXISTS on table and index; policies drop-first).
*/

CREATE TABLE IF NOT EXISTS public.tournament_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id text REFERENCES public.homepage_tournaments(id) ON DELETE CASCADE,
  round integer NOT NULL DEFAULT 1,
  position integer NOT NULL DEFAULT 1,
  participant_one text,
  participant_two text,
  winner text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tournament_matches_tournament_round_idx
  ON public.tournament_matches (tournament_id, round, position);

ALTER TABLE public.tournament_matches ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.tournament_matches TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.tournament_matches TO authenticated;

DROP POLICY IF EXISTS "read_tournament_matches" ON public.tournament_matches;
CREATE POLICY "read_tournament_matches"
  ON public.tournament_matches FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "insert_tournament_matches_admin" ON public.tournament_matches;
CREATE POLICY "insert_tournament_matches_admin"
  ON public.tournament_matches FOR INSERT
  TO authenticated
  WITH CHECK (public.is_app_admin());

DROP POLICY IF EXISTS "update_tournament_matches_admin" ON public.tournament_matches;
CREATE POLICY "update_tournament_matches_admin"
  ON public.tournament_matches FOR UPDATE
  TO authenticated
  USING (public.is_app_admin())
  WITH CHECK (public.is_app_admin());

DROP POLICY IF EXISTS "delete_tournament_matches_admin" ON public.tournament_matches;
CREATE POLICY "delete_tournament_matches_admin"
  ON public.tournament_matches FOR DELETE
  TO authenticated
  USING (public.is_app_admin());
