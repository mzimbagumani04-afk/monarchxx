/*
# Add player avatars storage bucket

1. New storage
- `player-avatars` public bucket for player profile photos.
- Each player writes files only under their own user-id folder.

2. Security
- Anyone (anon + authenticated) can read avatar images so they show on every profile icon.
- Only the signed-in owner can insert, update or delete files inside their own folder.
- Existing `player_profiles.avatar_url` column is reused; no table changes.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('player-avatars', 'player-avatars', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "player_avatars_read" ON storage.objects;
CREATE POLICY "player_avatars_read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'player-avatars');

DROP POLICY IF EXISTS "player_avatars_insert_own" ON storage.objects;
CREATE POLICY "player_avatars_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'player-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "player_avatars_update_own" ON storage.objects;
CREATE POLICY "player_avatars_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'player-avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'player-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "player_avatars_delete_own" ON storage.objects;
CREATE POLICY "player_avatars_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'player-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
