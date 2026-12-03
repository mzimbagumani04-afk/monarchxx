/*
Publish admin settings to live updates

1. What changes
- Adds the admin settings table to the live update feed so that players' screens refresh as soon as an admin changes a setting, such as the processing windows.

2. Security
- No access rules change. Who can read or write settings stays the same.

3. Notes
- Safe to re-run: the change is skipped if the table is already published.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'admin_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_settings;
  END IF;
END $$;
