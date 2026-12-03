/*
# Add player notification read state

1. New Tables
- `player_notification_read_state`
- `user_id` (uuid, primary key): the signed-in player whose read marker is stored.
- `last_read_at` (timestamptz): the point through which the notification pad has been read.
- `updated_at` (timestamptz): when the marker was last changed.

2. Security
- Enable row-level security.
- Grant authenticated players only the CRUD operations needed for their own marker.
- Policies require `auth.uid()` to match `user_id` for every operation.

3. Notes
- The app derives notification rows from existing direct messages, group messages, friend requests, and tournament entries.
- This table stores only the player's read position and does not duplicate or delete any existing activity.
*/

CREATE TABLE IF NOT EXISTS public.player_notification_read_state (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT '1970-01-01T00:00:00Z',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.player_notification_read_state ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_notification_read_state TO authenticated;

DROP POLICY IF EXISTS "Players can read their notification marker" ON public.player_notification_read_state;
CREATE POLICY "Players can read their notification marker"
  ON public.player_notification_read_state FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can create their notification marker" ON public.player_notification_read_state;
CREATE POLICY "Players can create their notification marker"
  ON public.player_notification_read_state FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can update their notification marker" ON public.player_notification_read_state;
CREATE POLICY "Players can update their notification marker"
  ON public.player_notification_read_state FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Players can delete their notification marker" ON public.player_notification_read_state;
CREATE POLICY "Players can delete their notification marker"
  ON public.player_notification_read_state FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);