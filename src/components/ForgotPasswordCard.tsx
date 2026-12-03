import { useState, type FormEvent } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLogo } from '@/lib/logo-context';

type ForgotPasswordCardProps = { initialEmail: string; onBack: () => void };

const RESET_PASSWORD_PATH = '/reset-password';

export default function ForgotPasswordCard({ initialEmail, onBack }: ForgotPasswordCardProps) {
  const logoUrl = useLogo();
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const result = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}${RESET_PASSWORD_PATH}` });
    setBusy(false);
    if (result.error) {
      setMessage(/rate limit/i.test(result.error.message) ? 'Too many requests. Please wait a moment and try again.' : 'We could not send the reset email. Please try again.');
      return;
    }
    setSent(true);
  };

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
          <h1>RESET PASSWORD</h1>
          <div className="auth-title-rule"><i /><b>◆</b><i /></div>
          <p>{sent ? 'Check your inbox for a reset link.' : 'Enter the email on your account and we will send you a reset link.'}</p>
        </div>
        {sent ? (
          <p className="auth-message" role="status">If an account exists for {email.trim()}, a reset link is on its way. The link expires after a short time.</p>
        ) : (
          <form onSubmit={submit}>
            <label>EMAIL<div className="auth-control"><Mail size={22} /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email" autoComplete="email" required /></div></label>
            {message && <p className="auth-message" role="alert">{message}</p>}
            <button className="auth-submit" disabled={busy}>{busy ? 'SENDING…' : 'SEND RESET LINK'}</button>
          </form>
        )}
        <p className="auth-switch-copy"><button type="button" className="auth-switch" onClick={onBack}><ArrowLeft size={14} /> BACK TO SIGN IN</button></p>
      </section>
    </main>
  );
}
