import { Check, X } from 'lucide-react';
import './withdrawal-tracker.css';

export type TrackedWithdrawal = {
  amount: number;
  currency: string;
  status: string;
  requested_at: string;
  approved_at: string | null;
  successful_at: string | null;
  decline_reason: string | null;
};

type Props = { request: TrackedWithdrawal };

const STEPS: { label: string; date: (request: TrackedWithdrawal) => string | null }[] = [
  { label: 'Pending', date: (request) => request.requested_at },
  { label: 'Approved', date: (request) => request.approved_at },
  { label: 'Paid', date: (request) => request.successful_at },
];

const reachedStep = (status: string) => {
  if (status === 'successful') return 3;
  if (status === 'approved') return 2;
  if (status === 'pending') return 1;
  return 0;
};

export default function WithdrawalTracker({ request }: Props) {
  const symbol = request.currency === 'USD' ? '$' : 'R';
  const amountLabel = `${symbol}${Number(request.amount).toFixed(2)}`;

  if (request.status === 'declined') {
    return <section className="withdrawal-tracker declined" aria-label="Withdrawal status">
      <header><span className="withdrawal-tracker-title"><X size={16} /> Withdrawal {amountLabel} declined</span></header>
      <p className="withdrawal-tracker-note">{request.decline_reason || 'Contact support for more details.'}</p>
    </section>;
  }

  const reached = reachedStep(request.status);
  if (reached === 0) return null;

  const summary = reached === 3 ? 'Paid to your account' : reached === 2 ? 'Approved, awaiting payment' : 'Awaiting admin review';

  return <section className="withdrawal-tracker" aria-label="Withdrawal status">
    <header>
      <span className="withdrawal-tracker-title">Withdrawal {amountLabel}</span>
      <span className="withdrawal-tracker-summary">{summary}</span>
    </header>
    <ol>
      {STEPS.map((step, index) => {
        const done = index < reached;
        const date = done ? step.date(request) : null;
        return <li key={step.label} className={done ? 'done' : undefined}>
          <span className="withdrawal-tracker-dot">{done ? <Check size={12} /> : index + 1}</span>
          <b>{step.label}</b>
          <small>{date ? new Date(date).toLocaleString() : 'Waiting'}</small>
        </li>;
      })}
    </ol>
  </section>;
}
