/*
# Add tournament_type and team_count to homepage_tournaments

## Purpose
Allows the admin to mark each tournament as "Solo" or "Team" and set an
expected number of teams/players so the Prize Calculator can compute
Total Collected = team_count × entry_fee.

## Changes
1. New column `tournament_type` (text, default 'team') on `homepage_tournaments`.
   - Values: 'solo' or 'team'. Frontend uses this to decide which entry page to show.
2. New column `team_count` (integer, default 0) on `homepage_tournaments`.
   - Admin-entered expected number of entrants. Drives the Prize Calculator.

## Security
- No new tables. Existing RLS policies on homepage_tournaments remain unchanged.
- No privilege changes needed — the table is already accessible to the roles that use it.
*/

ALTER TABLE homepage_tournaments
  ADD COLUMN IF NOT EXISTS tournament_type text NOT NULL DEFAULT 'team';

ALTER TABLE homepage_tournaments
  ADD COLUMN IF NOT EXISTS team_count integer NOT NULL DEFAULT 0;