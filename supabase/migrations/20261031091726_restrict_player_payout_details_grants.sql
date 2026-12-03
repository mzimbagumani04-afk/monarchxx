/*
# Restrict player_payout_details grants to signed-in owners

1. Modified Tables
- `player_payout_details`: removed all privileges from `anon` and `PUBLIC`.

2. Security
- `authenticated` keeps only SELECT, INSERT, UPDATE, DELETE. TRUNCATE, REFERENCES and TRIGGER are removed.
- Row level security policies remain owner-only (`auth.uid() = user_id`).
- `service_role` is unchanged.
*/

REVOKE ALL ON public.player_payout_details FROM anon, PUBLIC;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.player_payout_details FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_payout_details TO authenticated;
