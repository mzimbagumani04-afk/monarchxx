/*
# Publish sub-admin wallet ledger to realtime

1. Modified Publications
- Adds `sub_admin_wallet_entries` to the `supabase_realtime` publication so sub-admin wallet pages update the moment a commission is credited.

2. Security
- No change to access rules. Row-level security on the table still restricts each sub-admin to their own rows.

3. Important Notes
- Guarded so it is safe to re-run.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sub_admin_wallet_entries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sub_admin_wallet_entries;
  END IF;
END $$;
