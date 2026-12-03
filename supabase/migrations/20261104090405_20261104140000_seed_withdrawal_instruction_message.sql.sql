/*
# Seed withdrawal instruction message

1. Changes
- Inserts a default `withdrawal_instruction_message` row into `admin_settings`
  so the player Withdraw panel has a real value to display before the admin
  edits it.
- Default text: "Withdrawals are processed within 24–48 hours. Make sure your
  payout details are correct before submitting."

2. Security
- No access rules change. `admin_settings` SELECT is already granted to
  anon + authenticated. Writes go through `admin_set_setting` (admin only).
- Realtime publication already includes `admin_settings`.

3. Notes
- Safe to re-run: uses ON CONFLICT DO NOTHING.
*/
INSERT INTO public.admin_settings (key, value, updated_at)
VALUES (
  'withdrawal_instruction_message',
  'Withdrawals are processed within 24 to 48 hours. Make sure your payout details are correct before submitting.',
  now()
)
ON CONFLICT (key) DO NOTHING;
