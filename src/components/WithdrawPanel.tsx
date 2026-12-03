import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowDownToLine, Info, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { emptyPayoutDetails, payoutDetailsProblem, type PayoutDetails, type PayoutMethod } from '@/lib/payout-details';
import ProcessingWindowsNotice from '@/components/ProcessingWindowsNotice';
import './withdraw-panel.css';

type Props = {
  currency: 'ZAR' | 'USD';
  amount: number;
  amountLabel: string;
  onSubmitted: () => void;
};

type DailyLimit = { limit: number | null; used_today: number };

const METHOD_LABELS: Record<PayoutMethod, string> = {
  bank: 'Bank Transfer',
  paypal_or_volet: 'PayPal / Volet',
  crypto: 'Crypto',
};

export default function WithdrawPanel({ currency, amount, amountLabel, onSubmitted }: Props) {
  const [details, setDetails] = useState<PayoutDetails>(emptyPayoutDetails);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [withdrawalAmount, setWithdrawalAmount] = useState(amount > 0 ? String(amount) : '');
  const [dailyLimit, setDailyLimit] = useState<DailyLimit | null>(null);
  const [withdrawalMessage, setWithdrawalMessage] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>(currency === 'ZAR' ? 'bank' : 'paypal_or_volet');

  useEffect(() => {
    setWithdrawalAmount(amount > 0 ? String(amount) : '');
  }, [amount]);

  useEffect(() => {
    setPayoutMethod(currency === 'ZAR' ? 'bank' : 'paypal_or_volet');
  }, [currency]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await supabase.rpc('get_withdrawal_limits');
      if (cancelled || result.error || !result.data) return;
      const limits = result.data as Record<string, DailyLimit | undefined>;
      setDailyLimit(limits[currency] ?? null);
    })();
    return () => { cancelled = true; };
  }, [currency]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const session = await supabase.auth.getSession();
      const uid = session.data.session?.user.id;
      if (!uid) {
        if (!cancelled) { setError('Sign in to request a withdrawal.'); setLoading(false); }
        return;
      }
      const result = await supabase
        .from('player_payout_details')
        .select('bank_name, account_holder, account_number, paypal_email, volet_id, crypto_address')
        .eq('user_id', uid)
        .maybeSingle();
      if (cancelled) return;
      if (result.error) setError('Your saved details could not be loaded. Please try again.');
      else if (result.data) setDetails({ ...emptyPayoutDetails, ...(result.data as Partial<PayoutDetails>) });
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await supabase.from('admin_settings').select('value').eq('key', 'withdrawal_instruction_message').maybeSingle();
      if (!cancelled && res.data) setWithdrawalMessage((res.data as { value: string }).value);
    })();
    const channel = supabase.channel('withdrawal-instruction-msg')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_settings', filter: 'key=eq.withdrawal_instruction_message' }, (payload) => {
        const row = payload.new as { value: string } | null;
        if (row?.value) setWithdrawalMessage(row.value);
      })
      .subscribe();
    return () => { cancelled = true; void supabase.removeChannel(channel); };
  }, []);

  const symbol = currency === 'USD' ? '$' : 'R';
  const formatAmount = (value: number) => `${symbol}${value.toFixed(2)}`;
  const remainingToday = dailyLimit?.limit != null ? Math.max(0, dailyLimit.limit - dailyLimit.used_today) : null;

  const parsedAmount = Number(withdrawalAmount);
  const amountProblem = !withdrawalAmount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0
    ? 'Enter a valid withdrawal amount.'
    : parsedAmount > amount
      ? `Enter an amount up to ${amountLabel}.`
      : remainingToday !== null && parsedAmount > remainingToday
        ? `Your daily limit allows ${formatAmount(remainingToday)} more today.`
        : null;
  const problem = amountProblem ?? payoutDetailsProblem(currency, details, payoutMethod) ?? (playerId.trim() ? null : 'Enter your Player ID.');

  const parsedCents = Math.round(parsedAmount * 100);
  const feeCents = Math.floor((parsedCents * 25 + 500) / 1000);
  const feeAmount = feeCents / 100;
  const netAmount = (parsedCents - feeCents) / 100;

  const setField = (key: keyof PayoutDetails) => (event: ChangeEvent<HTMLInputElement>) => {
    setDetails((current) => ({ ...current, [key]: event.target.value }));
  };

  const availableMethods: PayoutMethod[] = currency === 'ZAR'
    ? ['bank', 'crypto']
    : ['paypal_or_volet', 'crypto'];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (problem || busy) return;
    setBusy(true);
    setError('');
    const session = await supabase.auth.getSession();
    const uid = session.data.session?.user.id;
    if (!uid) { setBusy(false); setError('Sign in to request a withdrawal.'); return; }

    const saved = await supabase.from('player_payout_details').upsert({
      user_id: uid,
      bank_name: details.bank_name.trim(),
      account_holder: details.account_holder.trim(),
      account_number: details.account_number.trim(),
      paypal_email: details.paypal_email.trim(),
      volet_id: details.volet_id.trim(),
      crypto_address: details.crypto_address.trim(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
    if (saved.error) { setBusy(false); setError('Your details could not be saved. Please try again.'); return; }

    const result = await supabase.rpc('request_withdrawal', { p_amount: parsedAmount, p_currency: currency, p_player_id: playerId.trim(), p_payout_method: payoutMethod });
    setBusy(false);
    if (result.error?.message.includes('Player ID')) { setError('That Player ID does not match your account.'); return; }
    if (result.error?.message.includes('Daily withdrawal limit')) { setError('This would go over your daily withdrawal limit. Try a smaller amount or come back tomorrow.'); return; }
    if (result.error?.message.includes('Crypto wallet')) { setError('Enter your crypto wallet address before submitting.'); return; }
    if (result.error || !result.data) { setError('Your withdrawal request could not be submitted. Please check your details and try again.'); return; }
    onSubmitted();
  };

  if (loading) return <div className="withdraw-panel-loading"><Loader2 size={20} className="withdraw-spin" /> Loading your details…</div>;

  return <form className="withdraw-panel" onSubmit={(event) => void submit(event)}>
    <ProcessingWindowsNotice action="withdrawal" />
    <p className="withdraw-panel-amount">Available balance: <b>{amountLabel}</b></p>

    {dailyLimit?.limit != null && <p className="withdraw-panel-amount">Daily limit: <b>{formatAmount(dailyLimit.limit)}</b> · Remaining today: <b>{formatAmount(remainingToday ?? 0)}</b></p>}

    <div className="withdraw-panel-method-tabs" role="tablist">
      {availableMethods.map((m) => (
        <button key={m} type="button" role="tab" aria-selected={payoutMethod === m} className={`withdraw-panel-method-tab${payoutMethod === m ? ' active' : ''}`} onClick={() => setPayoutMethod(m)}>
          {METHOD_LABELS[m]}
        </button>
      ))}
    </div>

    <label>Amount to withdraw ({currency})
      <input type="number" min="0.01" max={amount} step="0.01" value={withdrawalAmount} onChange={(event) => setWithdrawalAmount(event.target.value)} placeholder="Enter amount" inputMode="decimal" />
    </label>

    {!amountProblem && <div className="withdraw-panel-breakdown">
      <div><span>Withdrawal amount</span><b>{formatAmount(parsedAmount)}</b></div>
      <div><span>Processing fee (2.5%)</span><b>-{formatAmount(feeAmount)}</b></div>
      <div className="withdraw-panel-net"><span>You will receive</span><b>{formatAmount(netAmount)}</b></div>
    </div>}

    <label>Your Player ID
      <input value={playerId} onChange={(event) => setPlayerId(event.target.value)} placeholder="e.g. CM25434MC" autoCapitalize="characters" maxLength={40} />
    </label>

    {payoutMethod === 'bank' && <>
      <label>Bank name
        <input value={details.bank_name} onChange={setField('bank_name')} placeholder="e.g. Capitec" maxLength={100} />
      </label>
      <label>Account holder name
        <input value={details.account_holder} onChange={setField('account_holder')} placeholder="Full name on the account" maxLength={150} />
      </label>
      <label>Bank account number
        <input value={details.account_number} onChange={setField('account_number')} placeholder="e.g. 1234567890" inputMode="numeric" maxLength={60} />
      </label>
    </>}

    {payoutMethod === 'paypal_or_volet' && <>
      <label>PayPal email
        <input type="email" value={details.paypal_email} onChange={setField('paypal_email')} placeholder="name@example.com" maxLength={254} />
      </label>
      <label>Volet ID
        <input value={details.volet_id} onChange={setField('volet_id')} placeholder="Your Volet account ID" maxLength={120} />
      </label>
      <p className="withdraw-panel-hint">Fill in PayPal, Volet, or both.</p>
    </>}

    {payoutMethod === 'crypto' && <>
      <label>Crypto wallet address
        <input value={details.crypto_address} onChange={setField('crypto_address')} placeholder="Your crypto wallet address (USDT, BTC, etc.)" maxLength={200} />
      </label>
      <p className="withdraw-panel-hint">Enter the wallet address where you want to receive your payout.</p>
    </>}

    {error && <p className="withdraw-panel-error" role="alert">{error}</p>}
    {!error && problem && <p className="withdraw-panel-hint">{problem}</p>}

    <button type="submit" className="withdraw-panel-submit" disabled={Boolean(problem) || busy}>
      <ArrowDownToLine size={18} /> {busy ? 'Submitting…' : 'Submit withdrawal request'}
    </button>
    {withdrawalMessage && <p className="withdraw-panel-instructions"><Info size={15} /> {withdrawalMessage}</p>}
  </form>;
}
