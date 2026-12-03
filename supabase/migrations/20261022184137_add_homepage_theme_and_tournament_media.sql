/*
# Add homepage customization and tournament media

1. New Tables
- `homepage_theme_settings` stores the single public homepage theme: background preset or uploaded background, primary and secondary accents, border style, glow intensity, text color, and overall theme.
- `tournament_media` stores one optional MP4 video per tournament, including the storage path, public playback URL, and duration.

2. Storage
- Creates the public `tournament-media` bucket for owner-managed public tournament videos and backgrounds.
- Restricts bucket uploads to MP4 files and a 50 MB maximum object size.
- Allows public playback and shared dashboard management for the no-login owner workspace.

3. Security
- Enables row-level security on both tables.
- Grants the anonymous and authenticated application roles only the CRUD operations used by the current no-login owner workspace.
- Adds separate CRUD policies for both tables and storage object policies scoped to the named bucket.

4. Important Notes
- `homepage_theme_settings` is a singleton row identified by `global`.
- `tournament_media.tournament_id` references the existing tournament record and replaces older media on the same tournament through the unique constraint.
- Authentication can later replace the shared owner policies without changing the stored data model.
*/

CREATE TABLE IF NOT EXISTS public.homepage_theme_settings (
  id text PRIMARY KEY,
  background_preset text NOT NULL DEFAULT 'war-city',
  background_url text,
  primary_accent text NOT NULL DEFAULT '#F5C518',
  secondary_accent text NOT NULL DEFAULT '#E8B923',
  border_style text NOT NULL DEFAULT 'gold',
  glow_intensity integer NOT NULL DEFAULT 55,
  text_color text NOT NULL DEFAULT '#F7F4EE',
  overall_theme text NOT NULL DEFAULT 'dark-war',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tournament_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id text NOT NULL UNIQUE REFERENCES public.admin_tournaments(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  video_url text NOT NULL,
  duration_seconds integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.homepage_theme_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_media ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.homepage_theme_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tournament_media TO anon, authenticated;

DROP POLICY IF EXISTS "shared_select_homepage_theme_settings" ON public.homepage_theme_settings;
CREATE POLICY "shared_select_homepage_theme_settings" ON public.homepage_theme_settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_homepage_theme_settings" ON public.homepage_theme_settings;
CREATE POLICY "shared_insert_homepage_theme_settings" ON public.homepage_theme_settings FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_homepage_theme_settings" ON public.homepage_theme_settings;
CREATE POLICY "shared_update_homepage_theme_settings" ON public.homepage_theme_settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_homepage_theme_settings" ON public.homepage_theme_settings;
CREATE POLICY "shared_delete_homepage_theme_settings" ON public.homepage_theme_settings FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_tournament_media" ON public.tournament_media;
CREATE POLICY "shared_select_tournament_media" ON public.tournament_media FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_tournament_media" ON public.tournament_media;
CREATE POLICY "shared_insert_tournament_media" ON public.tournament_media FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_tournament_media" ON public.tournament_media;
CREATE POLICY "shared_update_tournament_media" ON public.tournament_media FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_tournament_media" ON public.tournament_media;
CREATE POLICY "shared_delete_tournament_media" ON public.tournament_media FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.homepage_theme_settings (id)
VALUES ('global')
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tournament-media', 'tournament-media', true, 52428800, ARRAY['video/mp4']::text[])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 52428800, allowed_mime_types = ARRAY['video/mp4']::text[];

DROP POLICY IF EXISTS "public_read_tournament_media_objects" ON storage.objects;
CREATE POLICY "public_read_tournament_media_objects" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'tournament-media');
DROP POLICY IF EXISTS "shared_insert_tournament_media_objects" ON storage.objects;
CREATE POLICY "shared_insert_tournament_media_objects" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'tournament-media');
DROP POLICY IF EXISTS "shared_update_tournament_media_objects" ON storage.objects;
CREATE POLICY "shared_update_tournament_media_objects" ON storage.objects FOR UPDATE TO anon, authenticated USING (bucket_id = 'tournament-media') WITH CHECK (bucket_id = 'tournament-media');
DROP POLICY IF EXISTS "shared_delete_tournament_media_objects" ON storage.objects;
CREATE POLICY "shared_delete_tournament_media_objects" ON storage.objects FOR DELETE TO anon, authenticated USING (bucket_id = 'tournament-media');
