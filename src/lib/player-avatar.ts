import { supabase } from '@/lib/supabase';

const AVATAR_BUCKET = 'player-avatars';
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_TYPES[file.type]) return 'Please choose a JPG, PNG or WEBP image.';
  if (file.size > MAX_AVATAR_BYTES) return 'That photo is too large. Please choose one under 2 MB.';
  return null;
}

export async function uploadPlayerAvatar(file: File): Promise<string> {
  const validationError = validateAvatarFile(file);
  if (validationError) throw new Error(validationError);

  const { data: userData, error: userError } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (userError || !userId) throw new Error('You need to be signed in to change your photo.');

  const extension = ALLOWED_TYPES[file.type];
  const path = `${userId}/avatar-${Date.now()}.${extension}`;
  const upload = await supabase.storage.from(AVATAR_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (upload.error) throw new Error('The photo could not be uploaded. Please try again.');

  const publicUrl = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
  const update = await supabase.from('player_profiles').update({ avatar_url: publicUrl, updated_at: new Date().toISOString() }).eq('id', userId);
  if (update.error) throw new Error('Your photo was uploaded but could not be saved to your profile.');

  return publicUrl;
}
