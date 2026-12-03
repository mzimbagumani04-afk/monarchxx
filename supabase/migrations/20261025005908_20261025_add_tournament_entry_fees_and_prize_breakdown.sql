/*
# Add entry fees and prize breakdown to homepage tournaments + prize pool

1. Modified Tables
- `homepage_tournaments`: adds `entry_fee` (numeric, default 0) — the buy-in cost for a team to register.
- `homepage_tournaments`: adds `prize_first` (numeric, default 0) — payout for 1st place.
- `homepage_tournaments`: adds `prize_second` (numeric, default 0) — payout for 2nd place.
- `homepage_tournaments`: adds `prize_third` (numeric, default 0) — payout for 3rd place.
- `homepage_prize_pool`: adds `prize_first`, `prize_second`, `prize_third` (numeric, default 0) — weekly pool podium breakdown.

2. New Functions
- `tournament_registration_counts()` (SECURITY DEFINER, IMMUTABLE): returns one row per tournament_id with the live count of registered entries from `player_tournament_entries`. Runs as the owner so the anon/authenticated client can read aggregated counts even though the entries table is owner-scoped by RLS.

3. Security
- New columns inherit the existing shared CRUD policies already on `homepage_tournaments` and `homepage_prize_pool` (no new policies needed).
- `tournament_registration_counts()` is SECURITY DEFINER so it bypasses RLS to aggregate rows the caller could not otherwise read. It only returns counts (no user identifiers), so aggregation is safe. EXECUTE is revoked from anon/public and granted to `anon, authenticated` so both the signed-in app and any anon viewer can call it.

4. Important Notes
- No existing data is deleted or altered; columns default to 0 so current rows stay valid.
- The function is marked IMMUTABLE because it reads only a base table and its result for a given snapshot is stable within a query.
*/

ALTER TABLE public.homepage_tournaments
  ADD COLUMN IF NOT EXISTS entry_fee numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_first numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_second numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_third numeric(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.homepage_prize_pool
  ADD COLUMN IF NOT EXISTS prize_first numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_second numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_third numeric(12,2) NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.tournament_registration_counts()
RETURNS TABLE (tournament_id text, registered_count bigint)
LANGUAGE sql
SECURITY DEFINER
IMMUTABLE
SET search_path = public
AS $$
  SELECT tournament_id, count(*)::bigint
  FROM public.player_tournament_entries
  GROUP BY tournament_id
$$;

REVOKE EXECUTE ON FUNCTION public.tournament_registration_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tournament_registration_counts() TO anon, authenticated;
