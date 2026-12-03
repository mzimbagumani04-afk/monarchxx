/*
# Lock owner workspace access

1. Security Changes
- Adds `is_app_admin()` for server-side owner/admin checks.
- Removes anonymous access to owner workspace records.
- Restricts owner dashboard reads and writes to authenticated profiles whose role is `owner` or `admin`.
2. Modified Tables
- `admin_tournaments`, `admin_users`, `admin_logs`, `admin_transactions`, and `admin_reports` keep their data but no longer allow public API access.
3. Important Notes
- The frontend route guard is supported by these database policies; direct API calls are protected too.
- Public homepage data remains public and is not changed here.
*/

CREATE OR REPLACE FUNCTION public.is_app_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.app_profiles WHERE id = auth.uid() AND role IN ('owner', 'admin')); $$;
REVOKE EXECUTE ON FUNCTION public.is_app_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_app_admin() TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_tournaments, public.admin_users, public.admin_logs, public.admin_transactions, public.admin_reports TO authenticated;

ALTER TABLE public.admin_tournaments ENABLE ROW LEVEL SECURITY; ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY; ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY; ALTER TABLE public.admin_transactions ENABLE ROW LEVEL SECURITY; ALTER TABLE public.admin_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "shared_select_admin_tournaments" ON public.admin_tournaments; DROP POLICY IF EXISTS "shared_insert_admin_tournaments" ON public.admin_tournaments; DROP POLICY IF EXISTS "shared_update_admin_tournaments" ON public.admin_tournaments; DROP POLICY IF EXISTS "shared_delete_admin_tournaments" ON public.admin_tournaments;
CREATE POLICY "admin_select_admin_tournaments" ON public.admin_tournaments FOR SELECT TO authenticated USING (public.is_app_admin()); CREATE POLICY "admin_insert_admin_tournaments" ON public.admin_tournaments FOR INSERT TO authenticated WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_update_admin_tournaments" ON public.admin_tournaments FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_delete_admin_tournaments" ON public.admin_tournaments FOR DELETE TO authenticated USING (public.is_app_admin());

DROP POLICY IF EXISTS "shared_select_admin_users" ON public.admin_users; DROP POLICY IF EXISTS "shared_insert_admin_users" ON public.admin_users; DROP POLICY IF EXISTS "shared_update_admin_users" ON public.admin_users; DROP POLICY IF EXISTS "shared_delete_admin_users" ON public.admin_users;
CREATE POLICY "admin_select_admin_users" ON public.admin_users FOR SELECT TO authenticated USING (public.is_app_admin()); CREATE POLICY "admin_insert_admin_users" ON public.admin_users FOR INSERT TO authenticated WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_update_admin_users" ON public.admin_users FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_delete_admin_users" ON public.admin_users FOR DELETE TO authenticated USING (public.is_app_admin());

DROP POLICY IF EXISTS "shared_select_admin_logs" ON public.admin_logs; DROP POLICY IF EXISTS "shared_insert_admin_logs" ON public.admin_logs; DROP POLICY IF EXISTS "shared_update_admin_logs" ON public.admin_logs; DROP POLICY IF EXISTS "shared_delete_admin_logs" ON public.admin_logs;
CREATE POLICY "admin_select_admin_logs" ON public.admin_logs FOR SELECT TO authenticated USING (public.is_app_admin()); CREATE POLICY "admin_insert_admin_logs" ON public.admin_logs FOR INSERT TO authenticated WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_update_admin_logs" ON public.admin_logs FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_delete_admin_logs" ON public.admin_logs FOR DELETE TO authenticated USING (public.is_app_admin());

DROP POLICY IF EXISTS "shared_select_admin_transactions" ON public.admin_transactions; DROP POLICY IF EXISTS "shared_insert_admin_transactions" ON public.admin_transactions; DROP POLICY IF EXISTS "shared_update_admin_transactions" ON public.admin_transactions; DROP POLICY IF EXISTS "shared_delete_admin_transactions" ON public.admin_transactions;
CREATE POLICY "admin_select_admin_transactions" ON public.admin_transactions FOR SELECT TO authenticated USING (public.is_app_admin()); CREATE POLICY "admin_insert_admin_transactions" ON public.admin_transactions FOR INSERT TO authenticated WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_update_admin_transactions" ON public.admin_transactions FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_delete_admin_transactions" ON public.admin_transactions FOR DELETE TO authenticated USING (public.is_app_admin());

DROP POLICY IF EXISTS "shared_select_admin_reports" ON public.admin_reports; DROP POLICY IF EXISTS "shared_insert_admin_reports" ON public.admin_reports; DROP POLICY IF EXISTS "shared_update_admin_reports" ON public.admin_reports; DROP POLICY IF EXISTS "shared_delete_admin_reports" ON public.admin_reports;
CREATE POLICY "admin_select_admin_reports" ON public.admin_reports FOR SELECT TO authenticated USING (public.is_app_admin()); CREATE POLICY "admin_insert_admin_reports" ON public.admin_reports FOR INSERT TO authenticated WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_update_admin_reports" ON public.admin_reports FOR UPDATE TO authenticated USING (public.is_app_admin()) WITH CHECK (public.is_app_admin()); CREATE POLICY "admin_delete_admin_reports" ON public.admin_reports FOR DELETE TO authenticated USING (public.is_app_admin());