/*
# Add Home Monarch Admin button control

1. Changes
- Adds one public button-control row for the Monarch Admin chat action.
- The new `home:admin-chat` key is used by the Home bottom navigation.
- The action starts enabled so existing player access is unchanged.

2. New rows
- `app_button_states.button_key = home:admin-chat`
- Label: Monarch Admin
- Page: Home
- Sort order: 5

3. Security
- No table, grant, RLS, or policy changes.
- The existing public SELECT and admin-only update rules continue to protect this setting.

4. Important notes
- Uses `ON CONFLICT DO NOTHING` so the migration is safe to re-run.
- Realtime behavior is inherited from the existing `app_button_states` publication.
*/
INSERT INTO public.app_button_states (button_key, label, page, is_enabled, sort_order)
VALUES ('home:admin-chat', 'Monarch Admin', 'Home', true, 5)
ON CONFLICT (button_key) DO NOTHING;