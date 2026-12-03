/*
# Seed default deposit instruction message

1. Changes
- Inserts a default `deposit_instruction_message` row into `admin_settings` so the player Deposit page
  has a real value to display before the admin ever opens the editor.
- The default text is the exact message currently hardcoded in DepositPanel.tsx:
  "Send/transfer/deposit funds into the account number above. Use your username plus ID as reference.
   Deposit verification takes about 10 minutes."

2. Security
- No access rules change. `admin_settings` SELECT is already granted to anon + authenticated.
- Writes still go through `admin_set_setting` (owner/admin only).
- Realtime publication already includes `admin_settings`, so player screens update live when the admin edits the message.

3. Notes
- Safe to re-run: uses ON CONFLICT to avoid duplicating the row if this migration is applied again.
*/

INSERT INTO public.admin_settings (key, value, updated_at)
VALUES (
  'deposit_instruction_message',
  'Send/transfer/deposit funds into the account number above. Use your username plus ID as reference. Deposit verification takes about 10 minutes.',
  now()
)
ON CONFLICT (key) DO NOTHING;