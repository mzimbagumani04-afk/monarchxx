/*
# Add sub-admin role, tournament-scoped access, sub-admin registry and admin chat

1. Plain-English summary
- Adds a `sub_admin` role that can run tournaments they created, but cannot touch money.
- Adds helper checks for "owner", "any staff", "sub-admin" and "can manage this tournament".
- Adds a registry of sub-admin accounts so the main admin can monitor them.
- Adds a chat table so players and staff can message each other from the player Home page.

2. New tables
- `sub_admins`: one row per sub-admin account (user_id, username, created_by, created_at).
- `admin_chat_messages`: one row per chat message (player_id, sender_id, sender_role, body, created_at).

3. Modified tables
- `app_profiles.role`: the allowed values now include `sub_admin`.
- `homepage_tournaments`: new `created_by` column, filled automatically with the account that created the tournament.

4. Modified functions
- New helpers: `current_app_role()`, `is_app_owner()`, `is_sub_admin()`, `is_app_staff()`, `can_manage_tournament(text)`.
- `generate_tournament_bracket`, `set_tournament_match_result`, `review_tournament_screenshot`: now allow a sub-admin only for tournaments they created. Owners and admins keep full access. Prize, wallet and settings functions are unchanged.

5. Security
- RLS enabled on both new tables.
- `sub_admins`: owners can read all rows; a sub-admin can read only their own row. No client writes.
- `admin_chat_messages`: a player reads and writes only their own thread; staff read and write any thread. A sender role must match the real role of the sender.
- `tournament_matches` insert/update/delete and `tournament_screenshot_submissions` read: sub-admins limited to tournaments they created.
- Helper functions are not callable by anonymous visitors.

6. Important notes
- Money tables (admin wallet, prize allocations, settings, transactions) remain owner/admin only.
- Existing open anonymous write policies on `homepage_tournaments`, `tournament_media`, `page_customizations` and `player_profiles` are NOT changed here; they need a separate decision.
*/

-- 1. Role values
ALTER TABLE public.app_profiles DROP CONSTRAINT IF EXISTS app_profiles_role_check;
ALTER TABLE public.app_profiles ADD CONSTRAINT app_profiles_role_check CHECK (role IN ('player', 'admin', 'owner', 'sub_admin'));

-- 2. Tournament ownership
ALTER TABLE public.homepage_tournaments ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid();

-- 3. Helper checks
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.app_profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.is_app_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_app_role() = 'owner'
$$;

CREATE OR REPLACE FUNCTION public.is_sub_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_app_role() = 'sub_admin'
$$;

CREATE OR REPLACE FUNCTION public.is_app_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_app_role() IN ('owner', 'admin', 'sub_admin')
$$;

CREATE OR REPLACE FUNCTION public.can_manage_tournament(p_tournament_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_app_admin() OR (
    public.is_sub_admin() AND EXISTS (
      SELECT 1 FROM public.homepage_tournaments ht
      WHERE ht.id = p_tournament_id AND ht.created_by = auth.uid()
    )
  )
$$;

REVOKE EXECUTE ON FUNCTION public.current_app_role() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_app_owner() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_sub_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_app_staff() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_manage_tournament(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_app_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_sub_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_app_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_tournament(text) TO authenticated;

-- 4. Tournament RPCs: widen the tournament-scoped guard only
DO $$
DECLARE
  fn_def text;
  new_def text;
BEGIN
  SELECT pg_get_functiondef('public.generate_tournament_bracket(text)'::regprocedure) INTO fn_def;
  new_def := replace(fn_def, 'IF NOT public.is_app_admin() THEN', 'IF NOT public.can_manage_tournament(p_tournament_id) THEN');
  IF new_def <> fn_def THEN EXECUTE new_def; END IF;
END $$;

DO $$
DECLARE
  fn_def text;
  new_def text;
BEGIN
  SELECT pg_get_functiondef('public.set_tournament_match_result(uuid, text)'::regprocedure) INTO fn_def;
  new_def := replace(fn_def, 'IF NOT public.is_app_admin() THEN', 'IF NOT public.can_manage_tournament((SELECT tm.tournament_id FROM public.tournament_matches tm WHERE tm.id = p_match_id)) THEN');
  IF new_def <> fn_def THEN EXECUTE new_def; END IF;
END $$;

DO $$
DECLARE
  fn_def text;
  new_def text;
BEGIN
  SELECT pg_get_functiondef('public.review_tournament_screenshot(uuid, text, text)'::regprocedure) INTO fn_def;
  new_def := replace(fn_def, 'IF NOT public.is_app_admin() THEN', 'IF NOT public.can_manage_tournament((SELECT s.tournament_id FROM public.tournament_screenshot_submissions s WHERE s.id = p_submission_id)) THEN');
  IF new_def <> fn_def THEN EXECUTE new_def; END IF;
END $$;

-- 5. Tournament table policies used directly by the live page
DROP POLICY IF EXISTS "insert_tournament_matches_admin" ON public.tournament_matches;
CREATE POLICY "insert_tournament_matches_admin" ON public.tournament_matches FOR INSERT
TO authenticated WITH CHECK (public.can_manage_tournament(tournament_id));

DROP POLICY IF EXISTS "update_tournament_matches_admin" ON public.tournament_matches;
CREATE POLICY "update_tournament_matches_admin" ON public.tournament_matches FOR UPDATE
TO authenticated USING (public.can_manage_tournament(tournament_id)) WITH CHECK (public.can_manage_tournament(tournament_id));

DROP POLICY IF EXISTS "delete_tournament_matches_admin" ON public.tournament_matches;
CREATE POLICY "delete_tournament_matches_admin" ON public.tournament_matches FOR DELETE
TO authenticated USING (public.can_manage_tournament(tournament_id));

DROP POLICY IF EXISTS "players_read_tournament_proof" ON public.tournament_screenshot_submissions;
CREATE POLICY "players_read_tournament_proof" ON public.tournament_screenshot_submissions FOR SELECT
TO authenticated USING (submitted_by = auth.uid() OR public.can_manage_tournament(tournament_id));

-- 6. Sub-admin registry
CREATE TABLE IF NOT EXISTS public.sub_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sub_admins ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.sub_admins TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sub_admins TO service_role;

DROP POLICY IF EXISTS "owner_read_sub_admins" ON public.sub_admins;
CREATE POLICY "owner_read_sub_admins" ON public.sub_admins FOR SELECT
TO authenticated USING (public.is_app_owner() OR user_id = auth.uid());

-- 7. Admin chat
CREATE TABLE IF NOT EXISTS public.admin_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('player', 'owner', 'admin', 'sub_admin')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_chat_messages_player_created_idx ON public.admin_chat_messages (player_id, created_at);

ALTER TABLE public.admin_chat_messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.admin_chat_messages TO authenticated;

DROP POLICY IF EXISTS "read_admin_chat_messages" ON public.admin_chat_messages;
CREATE POLICY "read_admin_chat_messages" ON public.admin_chat_messages FOR SELECT
TO authenticated USING (player_id = auth.uid() OR public.is_app_staff());

DROP POLICY IF EXISTS "send_admin_chat_messages" ON public.admin_chat_messages;
CREATE POLICY "send_admin_chat_messages" ON public.admin_chat_messages FOR INSERT
TO authenticated WITH CHECK (
  sender_id = auth.uid() AND (
    (sender_role = 'player' AND player_id = auth.uid() AND public.current_app_role() = 'player')
    OR (sender_role = public.current_app_role() AND public.is_app_staff())
  )
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'admin_chat_messages') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_chat_messages;
  END IF;
END $$;
