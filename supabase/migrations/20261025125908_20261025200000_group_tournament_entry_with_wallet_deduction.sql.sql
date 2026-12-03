/*
# Clan/Team tournament entry with wallet fee deduction

## Purpose
Connects tournament entry to clans/teams and their wallets. Only the
clan leader or team captain can enter their clan/team into a tournament.
On entry, the entry fee is automatically deducted from the clan or team
wallet. Deductions are logged for audit. Insufficient funds are rejected
with an exact message so the frontend can surface it.

## 1. New table: group_tournament_entries
Replaces the loose per-player entry model for clan/team entries. Each
row is one clan or team entered into one tournament by its leader.
- `id` uuid PK
- `tournament_id` text NOT NULL → homepage_tournaments(id) ON DELETE CASCADE
- `group_type` text NOT NULL, CHECK IN ('clan','team')
- `group_id` uuid NOT NULL
- `leader_id` uuid NOT NULL DEFAULT auth.uid() → auth.users(id) ON DELETE CASCADE
- `entry_fee` numeric(12,2) NOT NULL DEFAULT 0
- `status` text NOT NULL DEFAULT 'registered', CHECK IN ('registered','eliminated','won')
- `created_at` timestamptz DEFAULT now()
- UNIQUE(tournament_id, group_type, group_id) — prevents duplicate entry

## 2. New table: tournament_wallet_deductions
Audit log of every wallet deduction attempt (success and failure).
- `id` uuid PK
- `tournament_id` text NOT NULL → homepage_tournaments(id) ON DELETE CASCADE
- `group_type` text NOT NULL, CHECK IN ('clan','team')
- `group_id` uuid NOT NULL
- `leader_id` uuid NOT NULL DEFAULT auth.uid() → auth.users(id) ON DELETE CASCADE
- `amount` numeric(12,2) NOT NULL
- `status` text NOT NULL, CHECK IN ('success','insufficient_funds','not_leader','duplicate','error')
- `message` text
- `created_at` timestamptz DEFAULT now()

## 3. New function: enter_tournament
SECURITY DEFINER, search_path = public. Authenticated only.
Verifies caller owns the clan/team, checks for duplicate entry, reads
the tournament entry_fee, locks the group row, checks wallet balance,
deducts the fee, inserts the entry, and logs the deduction. Raises
'Sorry insufficient, kindly add the funds and try again' on low funds.
Returns jsonb with success/message/fee/group_name.

## 4. Security
- RLS enabled on both new tables; SELECT to authenticated, writes only
  via the RPC (no direct INSERT grant to clients).
- EXECUTE on enter_tournament revoked from PUBLIC/anon, granted to
  authenticated.

## 5. Notes
- The existing player_tournament_entries table is untouched.
- wallet_transactions uses direction/title/description columns (no
  user_id/type), so the RPC inserts accordingly.
*/

CREATE TABLE IF NOT EXISTS group_tournament_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id text NOT NULL REFERENCES homepage_tournaments(id) ON DELETE CASCADE,
  group_type text NOT NULL CHECK (group_type IN ('clan','team')),
  group_id uuid NOT NULL,
  leader_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_fee numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'registered' CHECK (status IN ('registered','eliminated','won')),
  created_at timestamptz DEFAULT now(),
  UNIQUE (tournament_id, group_type, group_id)
);

ALTER TABLE group_tournament_entries ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON group_tournament_entries TO authenticated;

DROP POLICY IF EXISTS "select_group_tournament_entries" ON group_tournament_entries;
CREATE POLICY "select_group_tournament_entries"
  ON group_tournament_entries FOR SELECT
  TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS tournament_wallet_deductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id text NOT NULL REFERENCES homepage_tournaments(id) ON DELETE CASCADE,
  group_type text NOT NULL CHECK (group_type IN ('clan','team')),
  group_id uuid NOT NULL,
  leader_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL,
  status text NOT NULL CHECK (status IN ('success','insufficient_funds','not_leader','duplicate','error')),
  message text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE tournament_wallet_deductions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON tournament_wallet_deductions TO authenticated;

DROP POLICY IF EXISTS "select_tournament_wallet_deductions" ON tournament_wallet_deductions;
CREATE POLICY "select_tournament_wallet_deductions"
  ON tournament_wallet_deductions FOR SELECT
  TO authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_group_tournament_entries_tournament
  ON group_tournament_entries(tournament_id);
CREATE INDEX IF NOT EXISTS idx_tournament_wallet_deductions_group
  ON tournament_wallet_deductions(group_type, group_id);

CREATE OR REPLACE FUNCTION enter_tournament(
  p_tournament_id text,
  p_group_type text,
  p_group_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fee numeric(12,2);
  v_balance numeric(12,2);
  v_group_name text;
  v_owner_id uuid;
  v_existing_id uuid;
  v_entry_id uuid;
BEGIN
  IF p_group_type NOT IN ('clan','team') THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, 0, 'error', 'Invalid group type');
    RETURN jsonb_build_object('success', false, 'message', 'Invalid group type. Use clan or team.');
  END IF;

  IF p_group_type = 'clan' THEN
    SELECT owner_id, name, wallet_balance INTO v_owner_id, v_group_name, v_balance
    FROM community_clans WHERE id = p_group_id FOR UPDATE;
  ELSE
    SELECT owner_id, name, wallet_balance INTO v_owner_id, v_group_name, v_balance
    FROM community_teams WHERE id = p_group_id FOR UPDATE;
  END IF;

  IF v_owner_id IS NULL THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, 0, 'error', 'Clan or team not found');
    RETURN jsonb_build_object('success', false, 'message', 'That clan or team was not found.');
  END IF;

  IF v_owner_id <> auth.uid() THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, 0, 'not_leader', 'Caller is not the leader');
    RETURN jsonb_build_object('success', false, 'message', 'Only the clan leader or team captain can enter a tournament.');
  END IF;

  SELECT entry_fee INTO v_fee FROM homepage_tournaments WHERE id = p_tournament_id;
  IF v_fee IS NULL THEN
    v_fee := 0;
  END IF;

  SELECT id INTO v_existing_id FROM group_tournament_entries
  WHERE tournament_id = p_tournament_id AND group_type = p_group_type AND group_id = p_group_id;
  IF v_existing_id IS NOT NULL THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, v_fee, 'duplicate', 'Already entered');
    RETURN jsonb_build_object('success', false, 'message', 'This clan/team is already entered in this tournament.');
  END IF;

  IF v_balance < v_fee THEN
    INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
    VALUES (p_tournament_id, p_group_type, p_group_id, v_fee, 'insufficient_funds', 'Sorry insufficient, kindly add the funds and try again');
    RAISE EXCEPTION 'Sorry insufficient, kindly add the funds and try again';
  END IF;

  IF p_group_type = 'clan' THEN
    UPDATE community_clans SET wallet_balance = wallet_balance - v_fee WHERE id = p_group_id;
  ELSE
    UPDATE community_teams SET wallet_balance = wallet_balance - v_fee WHERE id = p_group_id;
  END IF;

  INSERT INTO group_tournament_entries (tournament_id, group_type, group_id, leader_id, entry_fee)
  VALUES (p_tournament_id, p_group_type, p_group_id, auth.uid(), v_fee)
  RETURNING id INTO v_entry_id;

  INSERT INTO wallet_transactions (direction, amount, title, description)
  VALUES ('debit', v_fee, 'Tournament Entry', 'Tournament entry fee — ' || v_group_name);

  INSERT INTO tournament_wallet_deductions (tournament_id, group_type, group_id, amount, status, message)
  VALUES (p_tournament_id, p_group_type, p_group_id, v_fee, 'success', 'Entry confirmed, fee deducted');

  RETURN jsonb_build_object(
    'success', true,
    'entry_id', v_entry_id,
    'message', v_group_name || ' entered successfully. ' || v_fee::text || ' deducted from the ' || p_group_type || ' wallet.',
    'fee', v_fee,
    'group_name', v_group_name
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION enter_tournament(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION enter_tournament(text, text, uuid) TO authenticated;
