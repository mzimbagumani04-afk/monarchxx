import { useEffect, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { WithdrawalRequest } from './types';
import PayoutDetailRows from './PayoutDetailRows';
import './withdrawal-confirm.css';

type Props = {
  request: WithdrawalRequest;
  email: string;
  amountLabel: string;
  onClose: () => void;
  onConfirmed: (request: WithdrawalRequest) => void;
  onNotice: (message: string) => void;
};

export default function WithdrawalConfirmModal({ request, email, amountLabel, onClose, onConfirmed, onNotice }: Props) {
  const [typedId, setTypedId] = useState('');
  const [typedAmount, setTypedAmount] = useState('');
  const [step, setStep] = useState<'verify' | 'final'>('verify');
  const [threshold, setThreshold] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const currency = request.currency ?? 'ZAR';
  const symbol = currency === 'USD' ? '$' : 'R';
  const expectedId = (request.player_id ?? '').trim().toUpperCase();
  const idMatches = expectedId !== '' && typedId.trim().toUpperCase() === expectedId;
  const isLarge = threshold != null && request.net_amount >= threshold;
  const amountMatches = typedAmount.trim() !== '' && Math.abs(Number(typedAmount) - request.net_amount) < 0.005;
  const approveDisabled = busy || threshold === undefined || !typedId.trim() || (step === 'final' && !amountMatches);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await supabase.from('admin_settings').select('value').eq('key', `large_withdrawal_threshold_${currency}`).maybeSingle();
      if (cancelled) return;
      if (result.error) {
        setThreshold(null);
        return;
      }
      const parsed = Number(result.data?.value ?? 0);
      setThreshold(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
    })();
    return () => { cancelled = true; };
  }, [currency]);

  const goBack = () => {
    setStep('verify');
    setTypedAmount('');
    setError('');
  };

  const confirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (approveDisabled) return;
    if (!idMatches) {
      setError('The Player ID does not match. This withdrawal has not been approved.');
      return;
    }
    if (isLarge && step === 'verify') {
      setStep('final');
      setError('');
      return;
    }
    if (isLarge && !amountMatches) {
      setError(`Type the exact net amount (${symbol}${request.net_amount.toFixed(2)}) to approve this payout.`);
      return;
    }
    setBusy(true);
    setError('');
    const result = await supabase.rpc('confirm_withdrawal', { p_request_id: request.id, p_player_id: typedId.trim() });
    setBusy(false);
    const errMsg = result.error?.message ?? '';
    if (errMsg.includes('Player ID')) {
      setError('The Player ID does not match. This withdrawal has not been approved.');
      return;
    }
    if (errMsg.includes('Not authorized')) {
      setError('Your account is not authorized to approve payouts. Only the owner or an admin can do this.');
      return;
    }
    if (errMsg.includes('Insufficient balance')) {
      setError('This player does not have enough wallet balance to cover this withdrawal.');
      return;
    }
    if (errMsg.includes('not pending') || errMsg.includes('not approved')) {
      setError('This withdrawal is no longer waiting for approval. It may have already been processed.');
      return;
    }
    if (result.error || !result.data) {
      setError(errMsg || 'This withdrawal could not be approved. It may already have been processed.');
      return;
    }
    const data = result.data as Partial<WithdrawalRequest>;
    onConfirmed({ ...request, ...data, player_name: request.player_name, player_id: request.player_id });
    onNotice(`Withdrawal for ${request.player_name} approved and paid.`);
  };

  const approveLabel = busy
    ? 'Approving…'
    : step === 'final'
      ? 'Confirm and pay'
      : isLarge
        ? 'Continue to final check'
        : 'Approve and pay';

  return <div className="dep-admin-backdrop" role="dialog" aria-modal="true">
    <form className="dep-admin-modal withdrawal-confirm" onSubmit={(event) => void confirm(event)}>
      <button type="button" className="dep-admin-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
      <h3>Confirm withdrawal</h3>

      <div className="withdrawal-confirm-summary">
        <div className="payout-detail-row"><span>Player</span><b>{request.player_name}</b></div>
        <div className="payout-detail-row"><span>Email</span><b>{email}</b></div>
        <div className="payout-detail-row"><span>Net amount to pay</span><b>{amountLabel}</b></div>
        <div className="payout-detail-row"><span>Requested</span><b>{new Date(request.requested_at).toLocaleString()}</b></div>
        <PayoutDetailRows snapshot={request.payout_details} onNotice={onNotice} />
      </div>

      {isLarge && <div className="withdrawal-confirm-summary">
        <b>Large payout</b>
        <span>Net amounts of {symbol}{threshold?.toFixed(2)} or more need two confirmations.</span>
      </div>}

      <label>Type the player's Player ID to approve
        <input value={typedId} onChange={(event) => setTypedId(event.target.value)} placeholder={request.player_id ?? 'Player ID'} autoComplete="off" autoFocus={step === 'verify'} />
      </label>

      {step === 'final' && <label>Type the net amount ({symbol}{request.net_amount.toFixed(2)}) to confirm
        <input type="number" inputMode="decimal" step="0.01" value={typedAmount} onChange={(event) => setTypedAmount(event.target.value)} placeholder={request.net_amount.toFixed(2)} autoComplete="off" autoFocus />
      </label>}

      {error && <p className="withdrawal-confirm-error" role="alert">{error}</p>}

      <div className="dep-admin-actions">
        <button type="button" className="dep-admin-close dep-admin-secondary" onClick={step === 'final' ? goBack : onClose}>{step === 'final' ? 'Back' : 'Cancel'}</button>
        <button type="submit" className="dep-admin-approve" disabled={approveDisabled}>
          <Check size={16} /> {approveLabel}
        </button>
      </div>
    </form>
  </div>;
}
