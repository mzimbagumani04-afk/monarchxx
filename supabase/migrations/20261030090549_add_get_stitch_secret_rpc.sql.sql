-- SECURITY DEFINER function to read Stitch credentials from vault
-- Only callable by service_role (used by the stitch-deposit edge function)
CREATE OR REPLACE FUNCTION public.get_stitch_secret(p_secret_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  secret_value text;
BEGIN
  SELECT decrypted_secret INTO secret_value
  FROM vault.decrypted_secrets
  WHERE name = p_secret_name
  LIMIT 1;

  RETURN secret_value;
END;
$$;

-- Revoke from all roles except service_role
REVOKE EXECUTE ON FUNCTION public.get_stitch_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_stitch_secret(text) TO service_role;
