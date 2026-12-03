/*
# Add registration close time to homepage tournaments

1. Modified Tables
- `homepage_tournaments`
  - `registration_closes_at` (timestamptz, nullable): the moment player registration closes. When empty, no close countdown is shown on the card.

2. Security
- No changes to RLS or grants. The column is covered by the existing table policies.

3. Important Notes
- Existing tournaments are left untouched (the column is NULL until an admin sets it).
- Adding a nullable column does not affect existing rows or queries.
*/

ALTER TABLE public.homepage_tournaments ADD COLUMN IF NOT EXISTS registration_closes_at timestamptz;
