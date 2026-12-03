/*
# Add background media columns to homepage_tournaments

1. Changes
- Adds `background_image_url` (text) to `homepage_tournaments` for an optional background photo per tournament.
- Adds `background_video_url` (text) to `homepage_tournaments` for an optional background video per tournament.
- Both default to empty string so existing tournaments are unaffected.

2. Security
- No new tables. No RLS or policy changes needed — existing policies on `homepage_tournaments` already cover SELECT/INSERT/UPDATE/DELETE.
- The `tournament-media` storage bucket already accepts images (JPEG/PNG/WebP) and videos (MP4) with public read + authenticated write policies.

3. Notes
- Background images and videos are uploaded to the existing `tournament-media` storage bucket and the public URL is stored in these columns.
- The edit tournament page will use these columns to let admins attach a background photo or video to each tournament.
*/

ALTER TABLE public.homepage_tournaments
  ADD COLUMN IF NOT EXISTS background_image_url text NOT NULL DEFAULT '';

ALTER TABLE public.homepage_tournaments
  ADD COLUMN IF NOT EXISTS background_video_url text NOT NULL DEFAULT '';
