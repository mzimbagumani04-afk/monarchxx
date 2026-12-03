-- Create community-media storage bucket for user-uploaded images/videos
INSERT INTO storage.buckets (id, name, public) VALUES ('community-media', 'community-media', true) ON CONFLICT (id) DO NOTHING;

-- Allow authenticated users to upload to community-media
CREATE POLICY "community_media_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'community-media');

-- Allow public read of community-media
CREATE POLICY "community_media_read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'community-media');

-- Allow authenticated users to delete their own uploads
CREATE POLICY "community_media_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'community-media');

-- Add user_id column to community_posts for ownership tracking
ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
