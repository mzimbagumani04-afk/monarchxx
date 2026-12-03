import { useEffect, useState, type FormEvent } from 'react';
import { LockKeyhole } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLogo } from '@/lib/logo-context';

type RecoveryState = 'checking' | 'ready' | 'expired' | 'done';

export default function ResetPasswordPage() {
  const logoUrl = useLogo();
  const [recovery, setRecovery] = useState<RecoveryState>('checking');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const check = async () => {
      const result = await supabase.auth.getSession();
      setRecovery(result.data.session ? 'ready' : 'expired');
    };
    void check();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');
    if (password.length < 6) {
      setMessage('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setMessage('Passwords do not match.');
      return;
    }
    setBusy(true);
    const result = await supabase.auth.updateUser({ password });
    if (result.error) {
      setBusy(false);
      setMessage('Your password could not be updated. Request a new reset link and try again.');
      return;
    }
    await supabase.auth.signOut();
    setBusy(false);
    setRecovery('done');
  };

  const backToSignIn = () => { window.location.pathname = '/'; };

  return (
    <main className="auth-stage">
      <div className="auth-geometric-lines" aria-hidden="true" />
      <section className="auth-card">
        <div className="auth-brand-lockup">
          <div className="auth-logo"><img src={logoUrl} alt="Monarch Gaming" /></div>
          <strong>MONARCH</strong>
          <span>GAMING</span>
        </div>
        <div className="auth-heading">
          <h1>NEW PASSWORD</h1>
          <div className="auth-title-rule"><i /><b>◆</b><i /></div>
        </div>

        {recovery === 'checking' && <p className="auth-message">Checking your reset link…</p>}

        {recovery === 'expired' && <>
          <p className="auth-message" role="alert">This reset link is invalid or has expired. Request a new one from the sign-in page.</p>
          <button className="auth-submit" onClick={backToSignIn}>BACK TO SIGN IN</button>
        </>}

        {recovery === 'done' && <>
          <p className="auth-message" role="status">Your password has been updated. Sign in with your new password.</p>
          <button className="auth-submit" onClick={backToSignIn}>SIGN IN</button>
        </>}

        {recovery === 'ready' && <form onSubmit={submit}>
          <label>NEW PASSWORD<div className="auth-control auth-password-control"><LockKeyhole size={22} /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Create a new password" minLength={6} autoComplete="new-password" required /></div></label>
          <label>CONFIRM PASSWORD<div className="auth-control auth-password-control"><LockKeyhole size={22} /><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Confirm your new password" minLength={6} autoComplete="new-password" required /></div></label>
          {message && <p className="auth-message" role="alert">{message}</p>}
          <button className="auth-submit" disabled={busy}>{busy ? 'SAVING…' : 'SET NEW PASSWORD'}</button>
        </form>}
      </section>
    </main>
  );
}
