/*
# Grant R300 one-time welcome bonus to every player wallet

## Purpose
Every player with an open account receives a one-time R300 dummy starting balance
in their personal wallet. This applies to all existing profiles and any new accounts
created going forward. The bonus is never added twice to the same account.

## 1. Schema changes
- `player_profiles`: adds `welcome_bonus_granted boolean NOT NULL DEFAULT false`.
  This flag is the single source of truth for whether the R300 welcome bonus has
  already been credited, so re-running this migration or the trigger never double-pays.

## 2. Backfill (existing accounts)
- Credits R300 to `wallet_balance` for every `player_profiles` row where
  `welcome_bonus_granted` is false, then marks the flag true.
- Covers all existing real auth-user profiles plus the seeded roster players so
  every player on the app has the starting balance available.

## 3. New accounts (going forward)
- Replaces `create_player_profile()` so that immediately after inserting a new
  profile it credits R300 and sets `welcome_bonus_granted = true`.
- The trigger remains `AFTER INSERT ON auth.users`, so every signup gets the bonus
  exactly once, atomically with profile creation.

## 4. Security
- `wallet_balance` is already non-writable through the table API by authenticated
  users (UPDATE was revoked in an earlier migration). The new column inherits that
  protection: no extra grant is added, so players cannot flip the flag or alter
  balances directly.
- The trigger function is SECURITY DEFINER with a fixed public search_path and is
  not callable by anon/authenticated (EXECUTE revoked).

## 5. Notes
- R300 is a dummy/starting balance. Players can spend it on clan/team wallet
  contributions, tournament entries, or other in-app actions.
- The bonus is tracked by the boolean flag, not by transaction history, to avoid
  flooding the shared wallet_transactions feed with one row per player.
*/

ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS welcome_bonus_granted boolean NOT NULL DEFAULT false;

-- Backfill the R300 welcome bonus for every existing profile that has not received it.
UPDATE public.player_profiles
SET wallet_balance = wallet_balance + 300,
    welcome_bonus_granted = true,
    updated_at = now()
WHERE welcome_bonus_granted = false;

-- Replace the profile-creation function so new signups get the R300 bonus automatically.
CREATE OR REPLACE FUNCTION public.create_player_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.player_profiles (id, username, level, tier, bio, matches, wins, kd_ratio, earnings, wallet_balance, welcome_bonus_granted)
  VALUES (
    NEW.id,
    COALESCE(split_part(NEW.email, '@', 1), 'Player'),
    1,
    'Unranked',
    '',
    0, 0, 0, 0,
    300,
    true
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_player_profile() FROM PUBLIC, anon, authenticated;