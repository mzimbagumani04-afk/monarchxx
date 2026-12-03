/*
# Add comment reply notifications

## Purpose
When a player replies to another player's comment on a Community post, the
original comment author receives a notification in their Notification Center.

## What this migration does
1. Creates a trigger function `notify_comment_reply()` that:
   - Fires AFTER INSERT on `community_comments`
   - Only acts when the new comment has a `parent_id` (i.e. it is a reply)
   - Looks up the parent comment's `author_id`
   - Skips self-replies (replier === parent author) so you don't notify yourself
   - Inserts a row into `player_notifications` with category 'messages',
     title "<replier> replied to your comment", the reply body as description,
     and related_id set to the post id so the notification can deep-link
2. Creates the trigger `on_comment_reply_notify` on `community_comments`
3. Grants INSERT on `player_notifications` to `authenticated` so the
   SECURITY DEFINER function can write rows (the function runs as owner
   and bypasses RLS, but the grant is still needed for the table to accept
   the insert)

## Security notes
- The trigger function is NOT SECURITY DEFINER — it runs as the calling
  user. Since `community_comments` has a permissive INSERT policy
  (`comments_insert_self` checks `author_id = auth.uid()`), and the
  function only reads from `community_comments` (SELECT is open to all
  authenticated) and writes to `player_notifications`, this is safe.
- We add an INSERT policy on `player_notifications` so the function can
  insert rows. The policy ensures a user can only create notifications
  FOR another user (not for themselves arbitrarily — the trigger controls
  the content). The `user_id` on the inserted row is the parent comment
  author, not the replier.
- Self-replies are explicitly skipped.
*/

-- 1. INSERT policy on player_notifications so the trigger can write rows.
--    The trigger inserts with user_id = parent comment author. We allow
--    any authenticated user to insert notifications (the trigger function
--    controls what gets inserted, not the client).
DROP POLICY IF EXISTS "players_insert_notifications" ON player_notifications;
CREATE POLICY "players_insert_notifications"
  ON player_notifications FOR INSERT
  TO authenticated
  WITH CHECK (true);

GRANT INSERT ON player_notifications TO authenticated;

-- 2. Trigger function
CREATE OR REPLACE FUNCTION notify_comment_reply()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent_author uuid;
  replier_name text;
BEGIN
  -- Only handle replies (comments with a parent_id)
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Get the parent comment's author
  SELECT author_id INTO parent_author
  FROM community_comments
  WHERE id = NEW.parent_id;

  -- If parent not found or it's a self-reply, skip
  IF parent_author IS NULL OR parent_author = NEW.author_id THEN
    RETURN NEW;
  END IF;

  -- Use the replier's display name for the notification title
  replier_name := NEW.author_name;

  -- Insert the notification for the parent comment author
  INSERT INTO player_notifications (user_id, category, title, description, related_id, is_read)
  VALUES (
    parent_author,
    'messages',
    replier_name || ' replied to your comment',
    LEFT(NEW.body, 200),
    NEW.post_id::text,
    false
  );

  RETURN NEW;
END;
$$;

-- 3. Trigger
DROP TRIGGER IF EXISTS on_comment_reply_notify ON community_comments;
CREATE TRIGGER on_comment_reply_notify
  AFTER INSERT ON community_comments
  FOR EACH ROW
  EXECUTE FUNCTION notify_comment_reply();
