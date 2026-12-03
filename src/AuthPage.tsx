import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Check, Coins, Crown, Eye, EyeOff, Gamepad2, Globe2, Link2, LockKeyhole, Mail, Shield, UserRound, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLogo } from '@/lib/logo-context';
import ForgotPasswordCard from '@/components/ForgotPasswordCard';
import { recordSignIn } from '@/lib/login-history';
import { TIMEOUT_NOTICE_KEY, INACTIVITY_LIMIT_MINUTES } from '@/lib/use-inactivity-logout';
import '@/components/auth-recovery.css';
const PENDING_REFERRAL_KEY = 'monarch-pending-referral';
const COUNTRIES = ["Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia", "Cameroon", "Canada", "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros", "Congo", "Costa Rica", "Croatia", "Cuba", "Cyprus", "Czech Republic", "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji", "Finland", "France", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras", "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy", "Ivory Coast", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan", "Palau", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Qatar", "Romania", "Russia", "Rwanda", "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino", "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"];

type AuthPageProps = { onAuthenticated: () => void };
type AuthMode = 'login' | 'signup';
type Currency = 'ZAR' | 'USD';
type AuthError = { code?: string; message: string };

function getBirthdayLimits(): { min: string; max: string } {
  const now = new Date();
  return { min: `${now.getFullYear() - 120}-01-01`, max: now.toLocaleDateString('en-CA') };
}

function describeError(error: AuthError, mode: AuthMode): string {
  if (error.code === 'invalid_credentials' || /invalid login/i.test(error.message)) return 'That email or password is incorrect.';
  if (error.code === 'user_already_exists' || /already registered/i.test(error.message)) return 'An account with this email already exists. Try signing in instead.';
  if (error.code === 'weak_password' || (/password/i.test(error.message) && /weak|short|at least/i.test(error.message))) return 'Password must be at least 6 characters long.';
  if (error.code === 'email_address_invalid' || (/email/i.test(error.message) && /invalid/i.test(error.message))) return 'Please enter a valid email address.';
  if (error.code === 'over_request_rate_limit' || /rate limit/i.test(error.message)) return 'Too many attempts. Please wait a moment and try again.';
  return mode === 'signup' ? 'Could not create your account. Please check your details.' : 'Could not sign you in. Please check your details.';
}

function generatePlayerId(): string {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return `CM${String(values[0] % 100000).padStart(5, '0')}MC`;
}

export default function AuthPage({ onAuthenticated }: AuthPageProps) {
  const logoUrl = useLogo();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [surname, setSurname] = useState('');
  const [gameTag, setGameTag] = useState('');
  const [birthday, setBirthday] = useState('');
  const [currency, setCurrency] = useState<Currency>('ZAR');
  const [country, setCountry] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => (sessionStorage.getItem(TIMEOUT_NOTICE_KEY) ? `You were signed out after ${INACTIVITY_LIMIT_MINUTES} minutes of inactivity. Please sign in again.` : ''));
  const [forgotOpen, setForgotOpen] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [termsText, setTermsText] = useState('');
  const [signupGames, setSignupGames] = useState<Array<{ label: string; value: string }>>([]);
  const [selectedGames, setSelectedGames] = useState<string[]>([]);
  const [referralCode, setReferralCode] = useState('');
  const birthdayLimits = useMemo(getBirthdayLimits, []);
  const signup = mode === 'signup';

  useEffect(() => {
    sessionStorage.removeItem(TIMEOUT_NOTICE_KEY);
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref')?.trim();
    if (ref) {
      localStorage.setItem(PENDING_REFERRAL_KEY, ref.toUpperCase());
    }
    setReferralCode(localStorage.getItem(PENDING_REFERRAL_KEY) ?? '');
  }, []);

  useEffect(() => {
    const load = async () => {
      const result = await supabase.from('signup_games').select('label, value').eq('is_active', true).order('sort_order');
      if (!result.error && result.data) setSignupGames(result.data as Array<{ label: string; value: string }>);
    };
    void load();
    const channel = supabase.channel('signup-games').on('postgres_changes', { event: '*', schema: 'public', table: 'signup_games' }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const toggleGame = (value: string) => setSelectedGames((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);

  useEffect(() => {
    const load = async () => {
      const result = await supabase.from('admin_settings').select('value').eq('key', 'terms_and_conditions').maybeSingle();
      if (!result.error && result.data) {
        const text = (result.data as { value: string }).value;
        if (text) setTermsText(text);
      }
    };
    void load();
    const channel = supabase
      .channel('terms-and-conditions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_settings', filter: 'key=eq.terms_and_conditions' }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const termsSections = termsText.trim().split('\n').reduce<{ heading: string; body: string[] }[]>((sections, line) => {
    const trimmed = line.trim();
    if (/^\d+\./.test(trimmed)) {
      sections.push({ heading: trimmed, body: [] });
    } else if (trimmed && sections.length > 0) {
      sections[sections.length - 1].body.push(trimmed);
    }
    return sections;
  }, []);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setMessage('');
    setPassword('');
    setConfirmPassword('');
  };

  const selectCountry = (next: string) => {
    setCountry(next);
    setCurrency(next === 'South Africa' ? 'ZAR' : 'USD');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');

    if (signup) {
      if (!firstName.trim() || !surname.trim() || !gameTag.trim() || !birthday || !country || !email.trim() || selectedGames.length === 0) {
        setMessage('Please complete every field and select at least one game before creating your account.');
        setBusy(false);
        return;
      }
      if (!/[A-Za-z]/.test(gameTag.trim())) {
        setMessage('Your game tag must include at least one letter.');
        setBusy(false);
        return;
      }
      const eighteenthBirthday = new Date(`${birthday}T00:00:00`);
      eighteenthBirthday.setFullYear(eighteenthBirthday.getFullYear() + 18);
      if (birthday && eighteenthBirthday > new Date()) {
        setMessage('You must be at least 18 years old to create an account.');
        setBusy(false);
        return;
      }
      if (password.length < 6) {
        setMessage('Password must be at least 6 characters long.');
        setBusy(false);
        return;
      }
      if (password !== confirmPassword) {
        setMessage('Passwords do not match.');
        setBusy(false);
        return;
      }
      if (!agreedToTerms) {
        setMessage('You must accept the Terms & Conditions and POPIA Privacy Policy to create an account.');
        setBusy(false);
        return;
      }
      const { data: tagFree, error: tagCheckError } = await supabase.rpc('is_game_tag_available', { p_game_tag: gameTag.trim() });
      if (tagCheckError || typeof tagFree !== 'boolean') {
        setMessage('We could not check that game tag. Please try again.');
        setBusy(false);
        return;
      }
      if (!tagFree) {
        setMessage('That game tag is already taken. Choose another.');
        setBusy(false);
        return;
      }
    }

    const result = signup
      ? await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: gameTag.trim(), first_name: firstName.trim(), surname: surname.trim(), game_tag: gameTag.trim(), currency, country } },
        })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });

    if (result.error) {
      setMessage(describeError(result.error, mode));
      setBusy(false);
      return;
    }

    let userId = result.data.user?.id;
    if (signup && !result.data.session) {
      const loginResult = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (loginResult.error) {
        setMessage('Your account was created. Please sign in with your email and password.');
        switchMode('login');
        setBusy(false);
        return;
      }
      userId = loginResult.data.user?.id;
    }

    if (signup && userId) {
      const registration = await supabase.rpc('save_player_registration', {
        p_player_id: generatePlayerId(),
        p_first_name: firstName,
        p_surname: surname,
        p_game_tag: gameTag,
        p_currency: currency,
        p_country: country,
        p_date_of_birth: birthday,
      });
      if (registration.error) {
        setMessage(registration.error.message.includes('already taken')
          ? 'That game tag was just taken by another player. Choose another and try again.'
          : 'Your account was created, but your player details could not be saved.');
        setBusy(false);
        return;
      }
      if (userId) {
        await supabase.rpc('save_player_games', { p_selected_games: selectedGames });
      }
      if (userId && referralCode.trim()) {
        await supabase.rpc('link_referral_on_signup', { p_referral_code: referralCode.trim().toUpperCase() });
      }
      localStorage.removeItem(PENDING_REFERRAL_KEY);
    }

    await recordSignIn('player');
    setBusy(false);
    onAuthenticated();
  };

  if (forgotOpen) return <ForgotPasswordCard initialEmail={email} onBack={() => setForgotOpen(false)} />;

  return (
    <main className="auth-stage">
      <div className="auth-geometric-lines" aria-hidden="true" />
      <div className="auth-watermark" aria-hidden="true"><img src={logoUrl} alt="" /></div>
      <section className="auth-card">
        <div className="auth-brand-lockup">
          <div className="auth-logo"><img src={logoUrl} alt="Monarch Gaming" /></div>
          <strong>MONARCH</strong>
          <span>GAMING</span>
        </div>
        <div className="auth-heading">
          <h1>{signup ? 'CREATE ACCOUNT' : 'WELCOME BACK'}</h1>
          <div className="auth-title-rule"><i /><b>◆</b><i /></div>
          <p>{signup ? 'Join the Monarch. Play. Compete. Reign.' : 'Sign in to enter the Monarch.'}</p>
        </div>
        <form onSubmit={submit}>
          {signup && <>
            <label>NAMES<div className="auth-control"><UserRound size={22} /><input value={firstName} onChange={(event) => setFirstName(event.target.value)} placeholder="Enter your names" autoComplete="given-name" required /></div></label>
            <label>SURNAME<div className="auth-control"><UserRound size={22} /><input value={surname} onChange={(event) => setSurname(event.target.value)} placeholder="Enter your surname" autoComplete="family-name" required /></div></label>
            <label>GAME TAG<div className="auth-control"><Crown size={22} /><input value={gameTag} onChange={(event) => setGameTag(event.target.value)} placeholder="Enter your game tag (letters and numbers)" maxLength={20} required /></div><small className="auth-hint"><Crown size={16} /> This will be your unique identifier in-game.</small><small className="auth-hint">Your game tag should be exactly the same as that from the game you are playing. e.g. if your CODM name is Kian your game tag for Monarch Tournament should be Kian.</small></label>
            <label>DATE OF BIRTH<div className="auth-control"><CalendarDays size={22} /><input type="date" value={birthday} onChange={(event) => setBirthday(event.target.value)} min={birthdayLimits.min} max={birthdayLimits.max} autoComplete="bday" style={{ colorScheme: 'dark' }} required /></div></label>
            <label>EMAIL<div className="auth-control"><Mail size={22} /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email" autoComplete="email" required /></div></label>
            <label>COUNTRY<div className="auth-control"><Globe2 size={22} /><select value={country} onChange={(event) => selectCountry(event.target.value)} required><option value="">Select your country</option>{COUNTRIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></div></label>
            <label>WALLET CURRENCY<div className="auth-control"><Coins size={22} /><select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)} required><option value="ZAR">ZAR (South African Rand)</option><option value="USD">USD (US Dollars)</option></select></div><small className="auth-hint"><Coins size={16} /> We suggest the currency for your country. Your wallet stays in this currency once your account is created.</small></label>
            <div className="auth-games-section">
              <div className="auth-games-heading"><Gamepad2 size={22} /> SELECT YOUR GAMES</div>
              <small className="auth-hint">Choose at least one game you play. You can change these later.</small>
              <div className="auth-games-grid">{signupGames.length === 0 ? <p className="auth-games-loading">Loading games…</p> : signupGames.map((item) => <button key={item.value} type="button" className={`auth-game-chip ${selectedGames.includes(item.value) ? 'selected' : ''}`} onClick={() => toggleGame(item.value)}><Check size={14} strokeWidth={3} /> {item.label}</button>)}</div>
            </div>
          </>}
          {!signup && <label>EMAIL<div className="auth-control"><Mail size={22} /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email" autoComplete="email" required /></div></label>}
          <label>PASSWORD<div className="auth-control auth-password-control"><LockKeyhole size={22} /><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={signup ? 'Create a password' : 'Enter your password'} minLength={6} autoComplete={signup ? 'new-password' : 'current-password'} required /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={22} /> : <Eye size={22} />}</button></div></label>
          {signup && <label>CONFIRM PASSWORD<div className="auth-control auth-password-control"><LockKeyhole size={22} /><input type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Confirm your password" minLength={6} autoComplete="new-password" required /><button type="button" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>{showConfirmPassword ? <EyeOff size={22} /> : <Eye size={22} />}</button></div></label>}
          {signup && <label>REFERRAL CODE (OPTIONAL)<div className="auth-control"><Link2 size={22} /><input value={referralCode} onChange={(event) => setReferralCode(event.target.value.toUpperCase())} placeholder="Enter a referral code" maxLength={20} autoCapitalize="characters" autoComplete="off" spellCheck={false} /></div><small className="auth-hint"><Link2 size={16} /> Filled in automatically if you came from an invite link.</small></label>}
          {signup && <div className="auth-terms-field">
            <label className={`auth-terms-checkbox ${agreedToTerms ? 'checked' : ''}`}>
              <input type="checkbox" checked={agreedToTerms} onChange={(event) => setAgreedToTerms(event.target.checked)} />
              <span className="auth-terms-box"><Check size={14} strokeWidth={3} /></span>
              <span className="auth-terms-label">I have read and agree to the <button type="button" className="auth-terms-link" onClick={() => setShowTerms(true)}>Terms & Conditions</button> and the <button type="button" className="auth-terms-link" onClick={() => setShowTerms(true)}>POPIA Privacy Policy</button>.</span>
            </label>
          </div>}
          {message && <p className="auth-message" role="alert">{message}</p>}
          {!signup && <button type="button" className="auth-switch auth-forgot-link" onClick={() => setForgotOpen(true)}>FORGOT PASSWORD?</button>}
          <button className="auth-submit" disabled={busy}><Crown size={24} fill="currentColor" /> {busy ? 'PLEASE WAIT…' : signup ? 'CREATE ACCOUNT' : 'SIGN IN'}</button>
        </form>
        <p className="auth-switch-copy">{signup ? 'Already have an account?' : "Don't have an account?"} <button type="button" className="auth-switch" onClick={() => switchMode(signup ? 'login' : 'signup')}>{signup ? 'SIGN IN' : 'CREATE ACCOUNT'}</button></p>
      </section>
      {showTerms && <div className="auth-terms-backdrop" onClick={() => setShowTerms(false)}>
        <div className="auth-terms-modal" onClick={(event) => event.stopPropagation()}>
          <button type="button" className="auth-terms-close" onClick={() => setShowTerms(false)} aria-label="Close"><X size={20} /></button>
          <div className="auth-terms-header"><Shield size={28} /><h2>Terms & POPIA Privacy Policy</h2></div>
          <div className="auth-terms-scroll">
            {termsSections.length > 0 ? termsSections.map((section, index) => (
              <section key={index}>
                <h3>{section.heading}</h3>
                {section.body.map((paragraph, pIndex) => <p key={pIndex}>{paragraph}</p>)}
              </section>
            )) : <section><p>Loading terms…</p></section>}
          </div>
          <div className="auth-terms-actions">
            <button type="button" onClick={() => setShowTerms(false)}>Close</button>
            <button type="button" className="auth-terms-agree" onClick={() => { setAgreedToTerms(true); setShowTerms(false); }}><Check size={16} /> I Agree</button>
          </div>
        </div>
      </div>}
    </main>
  );
}
