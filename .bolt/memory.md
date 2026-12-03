# Project memory

## Product intent & audience

- Monarch Gaming: gaming platform with clans/teams, group wallets, tournaments, and prize pools.
- Features weekly prize pools, live tournament cards, and a fixed bottom navigation bar.
- Mobile-first homepage; audience is competitive gamers.
- Multi-currency wallets: players hold USD or ZAR; clans have a base currency.
- Real-time chat on clan and team detail pages.
- Deposit system is manual admin verification (not an automated gateway); players submit deposit requests, admins approve before crediting.

## Brand personality & voice

- Neon gold and lilac visual identity on dark background; pixel-perfect, production-quality, non-cookie-cutter designs.

## Visual design & UX direction

- Homepage: neon gold/lilac palette, compact header, brand strip, welcome panel, search bar, five game tiles, stacked tournament cards, fixed bottom nav.
- Homepage is markup-preserving: visual layer tightened without altering loading, search, filter, registration, or navigation logic.
- Tailwind CSS; Lucide React icons; `@/` path alias; Vite + React, JSX + hooks.

## Decisions, constraints & rationale

- Site entry: login page is now the default (sign-in mode first, not account creation).
- PayPal added as valid deposit method for both ZAR and USD; required database checks (which previously excluded PayPal) updated in both deposit tables; admin setup fields updated; UI shows PayPal email details with copy action; admin approval still required before funds credit.
- Group wallet distribution (clan & team) pays out the full balance instead of holding 10% back.
- Clan payouts: 100% to contributors by contribution percentage (5% non-contributor split removed); team payouts still retain the 5% split.
- Team detail pages show a Chat tab (was clan-only), reusing existing message store/access rules.
- Distribution changes are live/forward-only; earlier payouts unaffected.
- No additional UI packages beyond template defaults.
- **Distribution currency bug (unfixed):** payouts always credit recipient's ZAR column regardless of account currency; USD players' payouts land in hidden ZAR balance. Contributions store payer currency, base currency, and exchange rate per row; fix requires routing by player currency with ZAR→USD conversion.
- Player `mzimbagumani`: USD account, ZAR balance 683.09 (300 welcome bonus + ~383 misrouted payouts), USD balance 0.00.
- Pre-existing type errors remain in admin, profile, wallet, tournament, and arena screens; unrelated to recent work (verified unchanged after PayPal/login changes).

## Open questions & assumptions

- Team payouts only: if no non-contributing members, the reserved 5% stays in wallet — should it go to contributors instead?
- Conversion rate for fixing misrouted USD payouts: live USD/ZAR rate at payout time vs. rate from player's most recent contribution — user must decide.
- Pending go-ahead to migrate existing misrouted balances (moving ~383 ZAR to USD affects real player money).
- Assumption: other USD-account players in ZAR-based clans may also have misrouted balances.
- Team chat builds but is not yet browser-tested with two accounts.
- PayPal deposit flow not yet end-to-end browser-tested (submission + admin approval).