/*
# Add authenticated app profiles

1. New Tables
- `app_profiles` stores the signed-in player's display name and immutable app role.
2. Security
- RLS is enabled and authenticated users can only read or edit their own profile.
- The role column is not client-writable through the table API.
- A database trigger creates a profile whenever a new auth account is created.
3. Important Notes
- The first registered account becomes the initial owner for this single-owner app bootstrap.
- Later accounts are regular players and cannot open the owner workspace.
*/

CREATE TABLE IF NOT EXISTS public.app_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin', 'owner')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.app_profiles TO authenticated;
GRANT INSERT ON public.app_profiles TO authenticated;
REVOKE UPDATE ON public.app_profiles FROM authenticated;
GRANT UPDATE (display_name) ON public.app_profiles TO authenticated;

DROP POLICY IF EXISTS "app_profile_select_self" ON public.app_profiles;
CREATE POLICY "app_profile_select_self" ON public.app_profiles FOR SELECT TO authenticated USING (id = auth.uid());
DROP POLICY IF EXISTS "app_profile_insert_self" ON public.app_profiles;
CREATE POLICY "app_profile_insert_self" ON public.app_profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
DROP POLICY IF EXISTS "app_profile_update_self" ON public.app_profiles;
CREATE POLICY "app_profile_update_self" ON public.app_profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.create_app_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.app_profiles (id, email, display_name, role)
  VALUES (NEW.id, NEW.email, split_part(NEW.email, '@', 1), CASE WHEN NOT EXISTS (SELECT 1 FROM public.app_profiles) THEN 'owner' ELSE 'player' END)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_app_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_app_profile AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_app_profile();
REVOKE EXECUTE ON FUNCTION public.create_app_profile() FROM PUBLIC, anon, authenticated;