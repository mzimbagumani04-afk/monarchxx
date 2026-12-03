import { supabase } from '@/lib/supabase';

export type LoginPortal = 'player' | 'admin';

export async function recordSignIn(portal: LoginPortal): Promise<void> {
  const result = await supabase.rpc('record_login', { p_portal: portal, p_user_agent: navigator.userAgent });
  if (result.error) console.warn('Sign-in could not be added to login history.', result.error.message);
}
