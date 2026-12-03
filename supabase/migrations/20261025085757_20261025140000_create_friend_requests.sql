/*
# Create friend requests system

1. New Tables
- `friend_requests` stores a friendship request between two signed-in players.
  - `sender_id` (uuid, references auth.users, defaults to the authenticated user) is the player who sent the request.
  - `receiver_id` (uuid, references auth.users) is the player who receives the request.
  - `status` (text) is `pending`, `accepted`, or `declined`; defaults to `pending`.
  - `created_at` and `updated_at` timestamps.
  - A unique index on the unordered pair of players prevents duplicate requests between the same two players.

2. Security
- Enables row-level security.
- Grants authenticated players CRUD only on rows where they are the sender or receiver.
- Four separate owner-scoped policies for select/insert/update/delete.
- Only the sender can insert (create) a request; only the receiver can update (accept/decline) it; either party can delete it.

3. Important Notes
- Existing players are not affected; a request row is created only when a player taps "Send Friend Request".
- Accepted requests remain in the table with `status = 'accepted'` and represent an active friendship for both players.
- Declined requests stay as `declined` so the receiver is not re-prompted; the sender can delete a declined request to retry later.
*/

CREATE TABLE IF NOT EXISTS public.friend_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS friend_requests_pair_unique
  ON public.friend_requests (least(sender_id, receiver_id), greatest(sender_id, receiver_id));

ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.friend_requests TO authenticated;

DROP POLICY IF EXISTS "select_own_friend_requests" ON public.friend_requests;
CREATE POLICY "select_own_friend_requests"
  ON public.friend_requests FOR SELECT
  TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "insert_own_friend_requests" ON public.friend_requests;
CREATE POLICY "insert_own_friend_requests"
  ON public.friend_requests FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "update_own_friend_requests" ON public.friend_requests;
CREATE POLICY "update_own_friend_requests"
  ON public.friend_requests FOR UPDATE
  TO authenticated
  USING (auth.uid() = receiver_id)
  WITH CHECK (auth.uid() = receiver_id);

DROP POLICY IF EXISTS "delete_own_friend_requests" ON public.friend_requests;
CREATE POLICY "delete_own_friend_requests"
  ON public.friend_requests FOR DELETE
  TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
