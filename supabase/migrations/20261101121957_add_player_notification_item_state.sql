/*
# Per-item notification read and dismiss state

1. New Tables
- `player_notification_item_state`: one row per player per notification item.
  - `user_id` (uuid, references auth.users, part of primary key)
  - `item_key` (text, the notification's stable id such as `message-<id>` or `pn-<id>`)
  - `is_read` (boolean, true once the player has marked this item as read)
  - `is_dismissed` (boolean, true once the player has cleared this item from their list)
  - `updated_at` (timestamptz)

2. Security
- Row level security enabled.
- Grants to `authenticated` only, for select, insert, update and delete.
- Each player can only read and write rows where `user_id = auth.uid()`.
- Four separate policies (select, insert, update, delete), no FOR ALL.

3. Notes
- Nothing is deleted or altered in existing tables.
- Existing notifications keep their current read-state timestamp; this table only overrides them per item.
*/

CREATE TABLE IF NOT EXISTS public.player_notification_item_state (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  is_dismissed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_key)
);

ALTER TABLE public.player_notification_item_state ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_notification_item_state TO authenticated;

DROP POLICY IF EXISTS "Players can read their notification item state" ON public.player_notification_item_state;
CREATE POLICY "Players can read their notification item state"
  ON public.player_notification_item_state FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can add their notification item state" ON public.player_notification_item_state;
CREATE POLICY "Players can add their notification item state"
  ON public.player_notification_item_state FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can update their notification item state" ON public.player_notification_item_state;
CREATE POLICY "Players can update their notification item state"
  ON public.player_notification_item_state FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can delete their notification item state" ON public.player_notification_item_state;
CREATE POLICY "Players can delete their notification item state"
  ON public.player_notification_item_state FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
