/*
# Make sub_admin_details.id_number optional

1. Changes
- ALTER TABLE sub_admin_details: id_number column changes from NOT NULL to nullable.
  This allows sub-admin accounts to be created without requiring a South African ID number.

2. Security
- No access rules change. RLS policies and grants on sub_admin_details are unaffected.
- The column simply becomes nullable so the edge function can omit it when the admin
  leaves the ID number field blank.

3. Notes
- Existing rows with id_number values are not affected.
- Safe to re-run: ALTER COLUMN DROP NOT NULL is idempotent.
*/

ALTER TABLE public.sub_admin_details ALTER COLUMN id_number DROP NOT NULL;