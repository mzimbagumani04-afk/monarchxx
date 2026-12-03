/*
# Create Strike Squad team roster

1. New Tables
- `strike_squad_members` stores public roster names, roles, online/live presence, K/D ratios, and accent colors.
2. Seed Data
- Adds Phoenix, Viper, Reaper, and Ghost with the supplied roster details.
3. Security
- Enables row-level security on the public roster table.
- Grants the no-auth application public CRUD access with separate policies for every operation.
4. Important Notes
- This is a shared sample team view because the app has no sign-in screen.
- Roster interactions can update the shared presence data without removing member records.
*/

CREATE TABLE IF NOT EXISTS public.strike_squad_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  role text NOT NULL,
  is_online boolean NOT NULL DEFAULT true,
  is_live boolean NOT NULL DEFAULT false,
  kd numeric(4,2) NOT NULL DEFAULT 0 CHECK (kd >= 0),
  accent text NOT NULL DEFAULT 'gold',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.strike_squad_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.strike_squad_members TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_strike_squad_members" ON public.strike_squad_members;
CREATE POLICY "public_read_strike_squad_members" ON public.strike_squad_members FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_strike_squad_members" ON public.strike_squad_members;
CREATE POLICY "public_insert_strike_squad_members" ON public.strike_squad_members FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_strike_squad_members" ON public.strike_squad_members;
CREATE POLICY "public_update_strike_squad_members" ON public.strike_squad_members FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_strike_squad_members" ON public.strike_squad_members;
CREATE POLICY "public_delete_strike_squad_members" ON public.strike_squad_members FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.strike_squad_members (username, role, is_online, is_live, kd, accent)
SELECT seed.username, seed.role, seed.is_online, seed.is_live, seed.kd, seed.accent
FROM (VALUES
  ('Phoenix', 'Captain', true, true, 3.42, 'gold'),
  ('Viper', 'Slayer', true, true, 2.89, 'purple'),
  ('Reaper', 'Support', true, false, 1.74, 'cyan'),
  ('Ghost', 'Sniper', true, false, 2.15, 'green')
) AS seed(username, role, is_online, is_live, kd, accent)
WHERE NOT EXISTS (SELECT 1 FROM public.strike_squad_members WHERE strike_squad_members.username = seed.username);