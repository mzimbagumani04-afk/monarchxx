/*
# Add player tournament entries

1. New Tables
- `player_tournament_entries` stores a player's joined homepage tournaments.
- `id` uniquely identifies the entry.
- `user_id` identifies the signed-in player and defaults to the current account.
- `tournament_id` references the public homepage tournament text identifier.
- `joined_at` records when the player joined.

2. Security
- Row level security is enabled.
- Authenticated players can read, add, and remove only their own entries.
- The table is granted only to the authenticated role.

3. Important Notes
- Existing tournaments are unchanged.
- A unique constraint prevents duplicate joins for the same player and tournament.
*/

CREATE TABLE IF NOT EXISTS public.player_tournament_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  tournament_id text NOT NULL REFERENCES public.homepage_tournaments(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tournament_id)
);

CREATE INDEX IF NOT EXISTS player_tournament_entries_user_idx ON public.player_tournament_entries(user_id, joined_at DESC);

ALTER TABLE public.player_tournament_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.player_tournament_entries TO authenticated;

DROP POLICY IF EXISTS "select_own_tournament_entries" ON public.player_tournament_entries;
CREATE POLICY "select_own_tournament_entries" ON public.player_tournament_entries FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "insert_own_tournament_entries" ON public.player_tournament_entries;
CREATE POLICY "insert_own_tournament_entries" ON public.player_tournament_entries FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "delete_own_tournament_entries" ON public.player_tournament_entries;
CREATE POLICY "delete_own_tournament_entries" ON public.player_tournament_entries FOR DELETE TO authenticated USING (auth.uid() = user_id);