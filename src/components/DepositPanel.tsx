import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Landmark, Clock, CircleCheck, CircleX } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { DEPOSIT_METHODS_BY_CURRENCY, DEPOSIT_METHOD_LABELS, type DepositAccount, type DepositCurrency, type DepositMethod, type DepositRequest } from '@/lib/deposits';
import ProcessingWindowsNotice from '@/components/ProcessingWindowsNotice';
import './deposit-panel.css';

type Props = {
  currency: DepositCurrency;
  onBalanceChanged: () => void;
  onNotice: (message: string) => void;
};

const DEFAULT_DEPOSIT_MESSAGE = 'Send/transfer/deposit funds into the account number above. Use your username plus ID as reference. Deposit verification takes about 10 minutes.';

export default function DepositPanel({ currency, onBalanceChanged, onNotice }: Props) {
  const [accounts, setAccounts] = useState<DepositAccount[]>([]);
  const [requests, setRequests] = useState<DepositRequest[]>([]);
  const [reference, setReference] = useState('');
  const [method, setMethod] = useState<DepositMethod>(DEPOSIT_METHODS_BY_CURRENCY[currency][0]);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [depositMessage, setDepositMessage] = useState(DEFAULT_DEPOSIT_MESSAGE);
  const onBalanceChangedRef = useRef(onBalanceChanged);
  const onNoticeRef = useRef(onNotice);
  useEffect(() => {
    onBalanceChangedRef.current = onBalanceChanged;
    onNoticeRef.current = onNotice;
  }, [onBalanceChanged, onNotice]);

  const methods = DEPOSIT_METHODS_BY_CURRENCY[currency];
  const account = accounts.find((item) => item.currency === currency && item.method === method) ?? null;

  const loadDeposits = useCallback(async () => {
    const [accountsResult, requestsResult] = await Promise.all([
      supabase.from('deposit_accounts').select('id, currency, method, bank_name, account_holder, account_number, branch_code, is_active').eq('is_active', true),
      supabase.from('deposit_requests').select('id, user_id, currency, method, amount, status, requested_at, decided_at').order('requested_at', { ascending: false }).limit(10),
    ]);
    if (accountsResult.data) setAccounts(accountsResult.data as DepositAccount[]);
    if (requestsResult.data) setRequests(requestsResult.data as DepositRequest[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    setMethod(methods[0]);
    setAmount('');
  }, [currency]);

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void loadDeposits();
    void (async () => {
      const msgRes = await supabase.from('admin_settings').select('value').eq('key', 'deposit_instruction_message').maybeSingle();
      if (!cancelled && msgRes.data) setDepositMessage((msgRes.data as { value: string }).value);
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user.id;
      if (!uid || cancelled) return;
      const profile = await supabase.from('player_profiles').select('username, player_id').eq('id', uid).maybeSingle();
      if (cancelled) return;
      if (profile.data) setReference(`${profile.data.username ?? ''} ${profile.data.player_id ?? ''}`.trim());
      channel = supabase.channel(`player-deposits-${uid}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'deposit_requests', filter: `user_id=eq.${uid}` }, (payload) => {
          const updated = payload.new as DepositRequest;
          void loadDeposits();
          if (updated.status === 'approved') {
            onBalanceChangedRef.current();
            onNoticeRef.current(`Your deposit of ${updated.currency === 'USD' ? '$' : 'R'}${Number(updated.amount).toLocaleString()} was approved.`);
          }
          if (updated.status === 'rejected') onNoticeRef.current('A deposit request was rejected. Contact support if you need help.');
        })
        .subscribe();
    })();
    const msgChannel = supabase.channel('deposit-instruction-msg')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_settings', filter: 'key=eq.deposit_instruction_message' }, (payload) => {
        const row = payload.new as { value: string } | null;
        if (row?.value) setDepositMessage(row.value);
      })
      .subscribe();
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
      void supabase.removeChannel(msgChannel);
    };
  }, [loadDeposits]);

  const copyAccountNumber = async () => {
    if (!account) return;
    try {
      await navigator.clipboard.writeText(account.account_number);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { onNotice('Could not copy the account number.'); }
  };

  const submitDeposit = async () => {
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) { onNotice('Enter the amount you sent.'); return; }
    if (!account) { onNotice('This deposit method is not set up yet.'); return; }
    setBusy(true);
    const result = await supabase.rpc('create_deposit_request', { p_method: method, p_amount: numericAmount });
    setBusy(false);
    if (result.error || !result.data) { onNotice(result.error?.message ?? 'Your deposit request could not be sent. Please try again.'); return; }
    setAmount('');
    onNotice('Deposit request sent. The admin will confirm it shortly.');
    void loadDeposits();
  };

  const symbol = currency === 'USD' ? '$' : 'R';
  const statusIcon = (status: DepositRequest['status']) => {
    if (status === 'approved') return <CircleCheck size={15} />;
    if (status === 'rejected') return <CircleX size={15} />;
    return <Clock size={15} />;
  };

  return <div className="deposit-panel">
    <ProcessingWindowsNotice action="deposit" />
    {methods.length > 1 && <div className="deposit-method-tabs" role="tablist">
      {methods.map((item) => <button key={item} role="tab" aria-selected={method === item} className={`deposit-method-tab ${method === item ? 'active' : ''}`} onClick={() => setMethod(item)}>{DEPOSIT_METHOD_LABELS[item]}</button>)}
    </div>}

    {loading ? <div className="deposit-loading">Loading deposit details…</div> : account ? <>
      <div className="deposit-account-card">
        <div className="deposit-account-head"><Landmark size={20} /><strong>{DEPOSIT_METHOD_LABELS[account.method]} account</strong></div>
        <dl className="deposit-account-details">
          {account.bank_name && <div><dt>Bank</dt><dd>{account.bank_name}</dd></div>}
          <div><dt>{account.method === 'paypal' ? 'PayPal account holder' : 'Account holder'}</dt><dd>{account.account_holder}</dd></div>
          <div><dt>{account.method === 'paypal' ? 'PayPal email' : 'Account number'}</dt><dd className="deposit-copy-row">{account.account_number}<button type="button" onClick={() => void copyAccountNumber()} aria-label={`Copy ${account.method === 'paypal' ? 'PayPal email' : 'account number'}`}>{copied ? <Check size={14} /> : <Copy size={14} />}</button></dd></div>
          {account.branch_code && <div><dt>Branch code</dt><dd>{account.branch_code}</dd></div>}
          {reference && <div><dt>Your reference</dt><dd>{reference}</dd></div>}
        </dl>
        <p className="deposit-instructions">{depositMessage}</p>
      </div>

      <label className="deposit-field">Amount sent ({currency})
        <input type="number" min="1" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={`e.g. ${symbol}500`} />
      </label>
      <button className="deposit-submit" onClick={() => void submitDeposit()} disabled={busy || !amount}>
        {busy ? 'Sending…' : 'I have sent this deposit'}
      </button>
    </> : <div className="deposit-unavailable">Deposit details for {DEPOSIT_METHOD_LABELS[method]} are not set up yet. Please check back later.</div>}

    {requests.length > 0 && <section className="deposit-requests">
      <h3>Your deposit requests</h3>
      <ul>
        {requests.map((request) => <li key={request.id} className={`deposit-request ${request.status}`}>
          <span className="deposit-request-amount">{request.currency === 'USD' ? '$' : 'R'}{Number(request.amount).toLocaleString()}</span>
          <span className="deposit-request-method">{DEPOSIT_METHOD_LABELS[request.method]}</span>
          <span className={`deposit-request-status ${request.status}`}>{statusIcon(request.status)} {request.status}</span>
        </li>)}
      </ul>
    </section>}
  </div>;
}
