/*
# Allow accepted clan members to load their clan and contribution history

1. Purpose
- Accepted clan members currently have a roster row, but the existing read rule only lets clan owners read `clan_members`.
- This prevents a member from discovering the clan they joined on the Create Clan / Clan War Room page.
- The contribution table also only allows owners to read contribution rows, which hides a member's contribution history.

2. Security changes
- Keep clan roster writes restricted to clan owners.
- Allow authenticated players to read their own `clan_members` row so the app can resolve their current clan.
- Allow authenticated players to read their own clan contribution rows, while owners retain access to all contributions for their clan.
- No new tables, columns, or public access are added.

3. Important notes
- Membership is still created only by the existing server-side invite or join-request acceptance functions.
- The contribution operation remains server-authorized by the existing contribution function and still validates membership, balance, currency, and amount.
*/

DROP POLICY IF EXISTS "read_own_clan_members" ON public.clan_members;
CREATE POLICY "read_own_clan_members"
ON public.clan_members
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "clan_members_read_own_contributions" ON public.clan_wallet_contributions;
CREATE POLICY "clan_members_read_own_contributions"
ON public.clan_wallet_contributions
FOR SELECT
TO authenticated
USING (user_id = auth.uid());