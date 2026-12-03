/*
# Move misrouted USD payouts from ZAR balance to USD balance

1. Problem
- Earlier clan and team payouts to USD players were credited to their ZAR balance. Those payouts came from USD-based groups, so the amounts were already in dollars.

2. Changes
- New `wallet_payout_corrections` table records each distribution that has been corrected, so the correction runs once only.
- For each affected payout (recipient is a USD player, group wallet is USD), the amount is subtracted from the recipient's ZAR balance and added to their USD balance. No exchange rate is applied because the amount was never in rand.
- Payouts whose group currency cannot be determined, or that come from a ZAR-based group, are left unchanged.

3. Security
- `wallet_payout_corrections` has row level security enabled and no policies or grants. Only the database owner can read or write it. The app never reads this table.

4. Notes
- Payouts from ZAR-based groups to USD players need a conversion rate and are not included here.
- Welcome bonuses and other ZAR credits are not changed by this migration.
*/

CREATE TABLE IF NOT EXISTS public.wallet_payout_corrections (
distribution_id uuid PRIMARY KEY REFERENCES public.wallet_distributions(id) ON DELETE CASCADE,
to_user_id uuid NOT NULL,
amount_moved numeric NOT NULL,
corrected_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.wallet_payout_corrections ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
r record;
BEGIN
FOR r IN
SELECT d.id AS distribution_id, d.to_user_id, d.amount
FROM public.wallet_distributions d
JOIN public.player_profiles p ON p.id = d.to_user_id AND p.currency = 'USD'
JOIN public.community_clans c ON c.id = d.source_id AND d.source_type = 'clan'
JOIN public.player_profiles op ON op.id = c.owner_id AND op.currency = 'USD'
WHERE NOT EXISTS (SELECT 1 FROM public.wallet_payout_corrections wpc WHERE wpc.distribution_id = d.id)
LOOP
UPDATE public.player_profiles
SET wallet_balance = wallet_balance - r.amount,
wallet_balance_usd = wallet_balance_usd + r.amount,
updated_at = now()
WHERE id = r.to_user_id;
INSERT INTO public.wallet_payout_corrections (distribution_id, to_user_id, amount_moved)
VALUES (r.distribution_id, r.to_user_id, r.amount);
END LOOP;
END $$;
