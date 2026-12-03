/*
# Allow homepage background image uploads

1. Storage Update
- Extends the existing `tournament-media` bucket to accept only MP4 videos and JPEG, PNG, or WebP images.
- Keeps the 50 MB object size limit and public playback behavior unchanged.

2. Security
- Storage policies remain scoped to the `tournament-media` bucket and are unchanged.
*/

UPDATE storage.buckets
SET allowed_mime_types = ARRAY['video/mp4', 'image/jpeg', 'image/png', 'image/webp']::text[],
    file_size_limit = 52428800
WHERE id = 'tournament-media';
