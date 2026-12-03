/*
# Store community post media type

1. Modified Tables
- `community_posts` gains `media_type`, recording whether an attached file is an image or video.

2. Security
- No access rules change; existing authenticated player ownership policies continue to protect posts.

3. Important Notes
- Existing posts remain valid because the new field is optional.
- The field lets the Community page render uploaded player media with the correct viewer.
*/

ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS media_type text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'community_posts_media_type_check'
      AND conrelid = 'public.community_posts'::regclass
  ) THEN
    ALTER TABLE public.community_posts
      ADD CONSTRAINT community_posts_media_type_check
      CHECK (media_type IS NULL OR media_type IN ('image', 'video'));
  END IF;
END $$;
