/*
# Add reward claims table and seed rewards

1. New Tables
- `reward_claims` — tracks when a player claims a reward
  - id (uuid PK)
  - reward_id (uuid FK to rewards.id, ON DELETE CASCADE)
  - user_id (uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE)
  - status (text: 'pending', 'fulfilled', 'declined'; default 'pending')
  - created_at (timestamptz default now())
  - UNIQUE(reward_id, user_id) — one claim per user per reward

2. Seed data
- Inserts 4 default rewards if the rewards table is empty:
  - "Welcome Bonus R50" (gold, 0 coins)
  - "Tournament Champion Skin" (purple, 500 coins)
  - "Squad War Chest" (cyan, 300 coins)
  - "Exclusive Elite Badge" (gold, 1000 coins)

3. Security
- Enable RLS on reward_claims
- Grant SELECT, INSERT to authenticated
- Owner-scoped policies: users can only see/insert their own claims
- SELECT policy: auth.uid() = user_id
- INSERT policy: auth.uid() = user_id
*/

CREATE TABLE IF NOT EXISTS reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id uuid NOT NULL REFERENCES rewards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reward_id, user_id)
);

ALTER TABLE reward_claims ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON reward_claims TO authenticated;

DROP POLICY IF EXISTS "select_own_claims" ON reward_claims;
CREATE POLICY "select_own_claims" ON reward_claims
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_claims" ON reward_claims;
CREATE POLICY "insert_own_claims" ON reward_claims
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Seed default rewards only if table is empty
INSERT INTO rewards (title, description, coins_needed, accent)
SELECT 'Welcome Bonus R50', 'A R50 welcome bonus credited to your wallet when you claim this reward.', 0, 'gold'
WHERE NOT EXISTS (SELECT 1 FROM rewards);

INSERT INTO rewards (title, description, coins_needed, accent)
SELECT 'Tournament Champion Skin', 'Unlock an exclusive in-game skin for winning tournaments.', 500, 'purple'
WHERE NOT EXISTS (SELECT 1 FROM rewards WHERE title = 'Tournament Champion Skin');

INSERT INTO rewards (title, description, coins_needed, accent)
SELECT 'Squad War Chest', 'A shared chest of coins for your squad. Requires 300 coins.', 300, 'cyan'
WHERE NOT EXISTS (SELECT 1 FROM rewards WHERE title = 'Squad War Chest');

INSERT INTO rewards (title, description, coins_needed, accent)
SELECT 'Exclusive Elite Badge', 'Show off your elite status with this exclusive profile badge.', 1000, 'gold'
WHERE NOT EXISTS (SELECT 1 FROM rewards WHERE title = 'Exclusive Elite Badge');
