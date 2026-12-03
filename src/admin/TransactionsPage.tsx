import { useState } from 'react';
import { CircleAlert, Download, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { AdminTransaction, DepositHistoryRequest, WithdrawalRequest } from './types';
import { formatMoney } from './currency';
import { exportTransactionsCsv } from './exportTransactionsCsv';

type Props = {
  transactions: AdminTransaction[];
  depositRequests: DepositHistoryRequest[];
  withdrawals: WithdrawalRequest[];
  usdRate: number | null;
  onWithdrawalUpdated: (request: WithdrawalRequest) => void;
  onNotice: (message: string) => void;
};

const statusClass = (status: WithdrawalRequest['status']) => {
  if (status === 'successful') return 'green';
  if (status === 'declined') return 'red';
  if (status === 'approved') return 'gold';
  return 'scheduled';
};

const statusLabel = (status: WithdrawalRequest['status']) => status[0].toUpperCase() + status.slice(1);

export default function TransactionsPage({ transactions, depositRequests, withdrawals, usdRate, onWithdrawalUpdated, onNotice }: Props) {
  const [declineId, setDeclineId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const totalFor = (currency: 'ZAR' | 'USD') => transactions.filter((t) => t.currency === currency);
  const zarTransactions = totalFor('ZAR');
  const usdTransactions = totalFor('USD');
  const totalDeposits = (currency: 'ZAR' | 'USD') => totalFor(currency).filter((t) => t.type === 'Deposit').reduce((sum, t) => sum + t.amount, 0);
  const totalWithdrawals = (currency: 'ZAR' | 'USD') => withdrawals.filter((w) => w.status === 'successful' && w.currency === currency).reduce((sum, w) => sum + w.net_amount, 0);
  const totalPayouts = (currency: 'ZAR' | 'USD') => totalFor(currency).filter((t) => t.type === 'Prize Payout').reduce((sum, t) => sum + t.amount, 0);
  const requestHistory = [
    ...depositRequests.map((request) => ({ id: `deposit-${request.id}`, type: 'Deposit', player: request.player_name, playerId: request.player_id, method: request.method, amount: request.amount, currency: request.currency, status: request.status, date: request.requested_at })),
    ...withdrawals.map((request) => ({ id: `withdrawal-${request.id}`, type: 'Withdrawal', player: request.player_name, playerId: request.player_id, method: request.payout_details?.method ?? '—', amount: request.amount, currency: request.currency ?? 'ZAR', status: request.status, date: request.requested_at })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const requestStatusClass = (status: string) => status === 'approved' || status === 'successful' ? 'green' : status === 'declined' || status === 'rejected' ? 'red' : 'scheduled';

  const decline = async (request: WithdrawalRequest) => {
    const reason = declineReason.trim();
    if (reason.length < 3) {
      onNotice('Enter a decline reason before confirming.');
      return;
    }
    setBusyId(request.id);
    const result = await supabase.rpc('decline_withdrawal', { p_request_id: request.id, p_reason: reason });
    setBusyId(null);
    if (result.error || !result.data) {
      onNotice('That withdrawal could not be declined.');
      return;
    }
    onWithdrawalUpdated(result.data as WithdrawalRequest);
    setDeclineId(null);
    setDeclineReason('');
    onNotice('Withdrawal declined and the player can now see the reason.');
  };

  return <div className="transactions-page">
    <div className="transactions-summary">
      <div className="tx-summary-card"><span>ZAR Deposits</span><strong className="green-text">{formatMoney(totalDeposits('ZAR'), 'ZAR', usdRate)}</strong></div><div className="tx-summary-card"><span>USD Deposits</span><strong className="green-text">{formatMoney(totalDeposits('USD'), 'USD', usdRate)}</strong></div>
      <div className="tx-summary-card"><span>ZAR Withdrawals</span><strong className="red-text">{formatMoney(totalWithdrawals('ZAR'), 'ZAR', usdRate)}</strong></div><div className="tx-summary-card"><span>USD Withdrawals</span><strong className="red-text">{formatMoney(totalWithdrawals('USD'), 'USD', usdRate)}</strong></div>
      <div className="tx-summary-card"><span>ZAR Prize Payouts</span><strong className="gold-text">{formatMoney(totalPayouts('ZAR'), 'ZAR', usdRate)}</strong></div><div className="tx-summary-card"><span>USD Prize Payouts</span><strong className="gold-text">{formatMoney(totalPayouts('USD'), 'USD', usdRate)}</strong></div>
    </div>

    <section className="admin-page-table">
      <div className="page-table-header"><h3>Deposit & Withdrawal History</h3><span>{requestHistory.length} requests</span></div>
      {requestHistory.length === 0 ? <div className="empty-state"><CircleAlert size={28} /><p>No deposit or withdrawal requests yet.</p></div> : <div className="admin-table-wrap">
        <table>
          <thead><tr><th>Type</th><th>Player</th><th>Player ID</th><th>Payment Method</th><th>Currency</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>{requestHistory.map((request) => <tr key={request.id}>
            <td><b className={request.type === 'Deposit' ? 'green-text' : 'red-text'}>{request.type}</b></td>
            <td>{request.player}</td>
            <td>{request.playerId || '—'}</td>
            <td>{request.method}</td>
            <td>{request.currency}</td>
            <td className="table-prize">{formatMoney(request.amount, request.currency, usdRate)}</td>
            <td><span className={`status-pill ${requestStatusClass(request.status)}`}>{request.status}</span></td>
            <td>{new Date(request.date).toLocaleString()}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>

    <section className="admin-page-table withdrawal-management">
      <div className="page-table-header"><h3>Withdrawal Requests</h3><span>{withdrawals.length} requests</span></div>
      {withdrawals.length === 0 ? <div className="empty-state"><CircleAlert size={28} /><p>No withdrawal requests yet.</p></div> : <div className="withdrawal-list">
        {withdrawals.map((request) => <article className="withdrawal-card" key={request.id}>
          <div className="withdrawal-card-main">
            <div><b>{request.player_name}</b><small>{new Date(request.requested_at).toLocaleString()}</small></div>
            <strong>{formatMoney(request.net_amount, request.currency ?? 'ZAR', usdRate)}</strong>
            <span className={`status-pill ${statusClass(request.status)}`}>{statusLabel(request.status)}</span>
          </div>
          {request.decline_reason && <p className="withdrawal-reason"><b>Decline reason:</b> {request.decline_reason}</p>}
          {request.status === 'pending' && <div className="withdrawal-actions">
            <button className="withdraw-decline" disabled={busyId === request.id} onClick={() => { setDeclineId(request.id); setDeclineReason(''); }}><X size={14} /> Decline Withdrawal</button>
          </div>}
          {declineId === request.id && <div className="withdrawal-decline-form">
            <label>Reason for declining<input value={declineReason} onChange={(event) => setDeclineReason(event.target.value)} placeholder="Explain why this request was declined" autoFocus /></label>
            <div><button onClick={() => { setDeclineId(null); setDeclineReason(''); }}>Cancel</button><button className="withdraw-decline" disabled={busyId === request.id || declineReason.trim().length < 3} onClick={() => void decline(request)}>Confirm Decline</button></div>
          </div>}
        </article>)}
      </div>}
    </section>

    <div className="admin-page-table">
      <div className="page-table-header"><h3>All Transactions</h3><span>{transactions.length} records</span></div>
      <div className="transactions-export">
        <button onClick={() => exportTransactionsCsv(transactions, 'ZAR')} disabled={zarTransactions.length === 0}><Download size={14} /> Export ZAR CSV</button>
        <button onClick={() => exportTransactionsCsv(transactions, 'USD')} disabled={usdTransactions.length === 0}><Download size={14} /> Export USD CSV</button>
      </div>
      {transactions.length === 0 ? <div className="empty-state"><strong>No transactions yet.</strong></div> : <div className="admin-table-wrap">
        <table>
          <thead><tr><th>Tag</th><th>Player ID</th><th>Game Tag</th><th>Currency</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>{transactions.map((transaction) => <tr key={transaction.id}>
            <td><b className={transaction.type === 'Deposit' ? 'green-text' : transaction.type === 'Withdrawal' ? 'red-text' : 'gold-text'}>{transaction.tag || transaction.type}</b><small>{transaction.subject}</small></td>
            <td>{transaction.player_id || '—'}</td><td>{transaction.game_tag || '—'}</td><td>{transaction.currency}</td><td className="table-prize">{formatMoney(transaction.amount, transaction.currency, usdRate)}</td>
            <td><span className="status-pill green">{transaction.status}</span></td><td>{new Date(transaction.created_at).toLocaleDateString()}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
  </div>;
}
