import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLogo } from '@/lib/logo-context';
import { isAdminRole, type AdminRole } from '@/admin/roles';
import { recordSignIn } from '@/lib/login-history';
import { TIMEOUT_NOTICE_KEY, INACTIVITY_LIMIT_MINUTES } from '@/lib/use-inactivity-logout';

type LoginVariant = 'admin' | 'sub-admin';
type AdminAuthPageProps = { variant?: LoginVariant; onAuthenticated: (role: AdminRole) => void; onBack: () => void };

const ADMIN_EMAIL = 'Monarch@admin.app';
const SUB_ADMIN_USERNAME_PATTERN = /^AR\d{6}DJW$/i;
const SUB_ADMIN_EMAIL_DOMAIN = 'sub-admin.monarch.app';

const resolveLoginEmail = (input: string, variant: LoginVariant): string | null => {
  if (SUB_ADMIN_USERNAME_PATTERN.test(input)) return `${input.toLowerCase()}@${SUB_ADMIN_EMAIL_DOMAIN}`;
  if (variant === 'admin' && input.toLowerCase() === ADMIN_EMAIL.toLowerCase()) return ADMIN_EMAIL;
  return null;
};

export default function AdminAuthPage({ variant = 'admin', onAuthenticated, onBack }: AdminAuthPageProps) {
  const logoUrl = useLogo();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => (sessionStorage.getItem(TIMEOUT_NOTICE_KEY) ? `You were signed out after ${INACTIVITY_LIMIT_MINUTES} minutes of inactivity. Please sign in again.` : ''));

  useEffect(() => {
    sessionStorage.removeItem(TIMEOUT_NOTICE_KEY);
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');

    const loginEmail = resolveLoginEmail(login.trim(), variant);
    if (!loginEmail) {
      setMessage(variant === 'sub-admin' ? 'Enter your sub-admin username as it was given to you.' : 'These credentials are not recognised. Enter your admin email or sub-admin username.');
      setBusy(false);
      return;
    }

    const result = await supabase.auth.signInWithPassword({ email: loginEmail, password });
    if (result.error) {
      const code = result.error.code ?? '';
      if (code === 'invalid_credentials' || /invalid login/i.test(result.error.message)) {
        setMessage('That email or password is incorrect. Please try again.');
      } else if (/rate limit/i.test(result.error.message)) {
        setMessage('Too many attempts. Please wait a moment and try again.');
      } else {
        setMessage('Could not sign you in. Please check your email and password.');
      }
      setBusy(false);
      return;
    }

    const profile = await supabase.from('app_profiles').select('role').eq('id', result.data.user.id).maybeSingle();
    const role = profile.data?.role;
    if (!isAdminRole(role) || (variant === 'sub-admin' && role !== 'sub_admin')) {
      await supabase.auth.signOut();
      setMessage(variant === 'sub-admin' ? 'This login is for sub-admin accounts only.' : 'This account is not authorised for the admin workspace.');
      setBusy(false);
      return;
    }

    await recordSignIn('admin');
    onAuthenticated(role);
    setBusy(false);
  };

  return (
    <main className="auth-stage admin-auth-stage">
      <div className="auth-ambient" aria-hidden="true">
        <div className="auth-rays" />
        <div className="auth-emblem admin-emblem"><img src={logoUrl} alt="Monarch Gaming" /></div>
        <i className="auth-spark spark-one" /><i className="auth-spark spark-two" /><i className="auth-spark spark-three" />
      </div>
      <button className="admin-auth-back" onClick={onBack} aria-label="Back to player app"><X size={20} /></button>
      <div className="auth-card admin-auth-card">
        <div className="auth-kicker admin-kicker"><ShieldCheck size={18} /> {variant === 'sub-admin' ? 'Sub-admin login' : 'Secure admin login'}</div>
        <h1>{variant === 'sub-admin' ? 'Monarch Sub-Admin' : 'Monarch Admin'}</h1>
        <p className="auth-copy">{variant === 'sub-admin' ? 'Enter the username and password your admin gave you to open the tournament desk.' : 'Authorised personnel only. Enter your admin credentials to open Monarch Command.'}</p>
        <form onSubmit={submit}>
          <label>{variant === 'sub-admin' ? 'Username' : 'Email or username'}
            <input type="text" value={login} onChange={(event) => setLogin(event.target.value)} placeholder={variant === 'sub-admin' ? 'Your sub-admin username' : 'Admin email or sub-admin username'} autoComplete="username" required />
          </label>
          <label>Password
            <div className="auth-password">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" minLength={6} autoComplete="current-password" required />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </div>
          </label>
          {message && <p className="auth-message" role="alert">{message}</p>}
          <button className="auth-submit admin-submit" disabled={busy}>
            <Lock size={16} /> {busy ? 'Opening secure session…' : 'Login'}
          </button>
        </form>
        <p className="admin-auth-foot">Restricted workspace • Monarch Gaming</p>
      </div>
    </main>
  );
}
