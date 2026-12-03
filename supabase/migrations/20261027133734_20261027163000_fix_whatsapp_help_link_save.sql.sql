/*
# Fix WhatsApp help link saving and validation

1. Changes
- Replace `admin_set_setting` validation so the WhatsApp help setting accepts only a valid HTTPS `wa.me` link with a numeric phone path.
- Trim the stored value before saving so pasted whitespace or line breaks do not create a false validation failure or an unusable player link.
- Keep the existing owner/admin authorization check based on the signed-in profile.

2. Security
- The function remains SECURITY DEFINER with a fixed `public` search path.
- Only authenticated callers retain EXECUTE permission.
- No table permissions or row policies are broadened by this migration.

3. Important Notes
- Accepted examples include `https://wa.me/27799211676` and links with a WhatsApp query string.
- Non-HTTPS links, other domains, missing phone numbers, and non-numeric phone paths are rejected by the database as a final server-side safeguard.
*/

CREATE OR REPLACE FUNCTION public.admin_set_setting(p_key text, p_value text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cleaned_value text := btrim(COALESCE(p_value, ''));
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.app_profiles
    WHERE id = auth.uid() AND role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_key IS NULL OR btrim(p_key) = '' THEN
    RAISE EXCEPTION 'Setting key is required';
  END IF;

  IF cleaned_value = '' THEN
    RAISE EXCEPTION 'Setting value is required';
  END IF;

  IF p_key = 'whatsapp_help_link' AND cleaned_value !~ '^https://wa\.me/[0-9]{7,15}(\?.*)?$' THEN
    RAISE EXCEPTION 'Enter a valid WhatsApp link such as https://wa.me/27799211676';
  END IF;

  INSERT INTO public.admin_settings (key, value, updated_at)
  VALUES (btrim(p_key), cleaned_value, now())
  ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value, updated_at = now();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_setting(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_setting(text, text) TO authenticated;