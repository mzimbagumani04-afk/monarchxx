/*
# Tighten group chat table access for clan and team chat

1. Existing Table
- `group_chat_messages` already stores chat messages for clans and teams, with a sender, a name, a body, and a timestamp.
- Its row rules already limit reading and posting to the group's owner and members.

2. Changes
- Removes all table privileges from the anonymous role. Visitors who are not signed in cannot read or write group chat.
- Limits signed-in players to reading and posting messages only. They cannot edit or delete messages through the app.

3. Security
- Row rules are unchanged: members and owners can read a group's messages and post only as themselves.
- Admins keep read access through the existing admin rule.
- Service role access is unchanged.

4. Important Notes
- Re-running this migration is safe: revoking and granting the same privileges again has no effect.
*/

REVOKE ALL ON public.group_chat_messages FROM anon;
REVOKE ALL ON public.group_chat_messages FROM authenticated;
GRANT SELECT, INSERT ON public.group_chat_messages TO authenticated;
