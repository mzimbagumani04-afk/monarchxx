/*
# Add Free Tournament support to homepage_tournaments

1. Modified Tables
- `homepage_tournaments`
  - `is_free` (boolean, not null, default false): marks the tournament as a free-entry tournament. When true, entry_fee is 0 and prizes are custom item descriptions instead of cash amounts.
  - `custom_prizes` (text, not null, default ''): newline-separated custom prize descriptions (e.g. "1000 COD Points", "Gaming Tablet", "Legendary Skin") shown to players instead of currency amounts.

2. Security
- No RLS or grant changes: columns inherit the table's existing grants and policies.

3. Notes
- Idempotent via IF NOT EXISTS. Paid tournaments keep is_free = false and empty custom_prizes, so existing behaviour is unchanged.
*/

ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS is_free boolean NOT NULL DEFAULT false;
ALTER TABLE homepage_tournaments ADD COLUMN IF NOT EXISTS custom_prizes text NOT NULL DEFAULT '';