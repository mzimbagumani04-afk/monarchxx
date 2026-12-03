/*
# Add sub-admin personal details, ID verification and emergency contacts

1. Plain-English summary
- Stores the full details the main admin must fill in before a sub-admin account is created.
- Each sub-admin ID number may only be used once.

2. New tables
- `sub_admin_details`: one row per sub-admin (user_id, first_name, surname, email, residence, id_number, phone, date_of_birth, country, emergency_contact_name, emergency_contact_phone, role_position, notes, created_by, created_at).

3. Security
- RLS enabled.
- Only the main admin (owner) can read these rows. Sub-admins cannot read anyone's details, including their own.
- No client writes. Rows are inserted only by the create-sub-admin server function using the service role.
- `id_number` is unique, so a duplicate ID is rejected even if two requests race.

4. Important notes
- Personal data is restricted to the owner. Do not add broader read access without a decision.
*/

CREATE TABLE IF NOT EXISTS public.sub_admin_details (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name text NOT NULL CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 100),
  surname text NOT NULL CHECK (char_length(btrim(surname)) BETWEEN 1 AND 100),
  email text NOT NULL CHECK (char_length(btrim(email)) BETWEEN 3 AND 254),
  residence text NOT NULL CHECK (char_length(btrim(residence)) BETWEEN 1 AND 300),
  id_number text NOT NULL UNIQUE CHECK (id_number ~ '^[0-9]{13}$'),
  phone text NOT NULL CHECK (char_length(btrim(phone)) BETWEEN 6 AND 30),
  date_of_birth date NOT NULL,
  country text NOT NULL CHECK (char_length(btrim(country)) BETWEEN 1 AND 100),
  emergency_contact_name text NOT NULL CHECK (char_length(btrim(emergency_contact_name)) BETWEEN 1 AND 150),
  emergency_contact_phone text NOT NULL CHECK (char_length(btrim(emergency_contact_phone)) BETWEEN 6 AND 30),
  role_position text CHECK (role_position IS NULL OR char_length(role_position) <= 100),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sub_admin_details ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sub_admin_details TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sub_admin_details TO service_role;

DROP POLICY IF EXISTS "owner_read_sub_admin_details" ON public.sub_admin_details;
CREATE POLICY "owner_read_sub_admin_details" ON public.sub_admin_details FOR SELECT
TO authenticated USING (public.is_app_owner());
