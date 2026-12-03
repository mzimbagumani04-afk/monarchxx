import { useState, useCallback } from 'react';
import { Check, X, CircleAlert, Clock, TrendingUp, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { WithdrawalRequest, AdminUser } from './types';
import { formatMoney } from './currency';
import DepositRequestsPanel from './DepositRequestsPanel';
import DepositAccountsPanel from './DepositAccountsPanel';
import PayoutDetailRows from './PayoutDetailRows';
import WithdrawalConfirmModal from './WithdrawalConfirmModal';
import WithdrawalControlsPanel from './WithdrawalControlsPanel';
import './deposit-admin.css';

type Props = {
  withdrawals: WithdrawalRequest[];
  users: AdminUser[];
  usdRate: number | null;
  onWithdrawalUpdated: (request: WithdrawalRequest) => void;
  onNotice: (message: string) => void;
};

export default function PayoutsPage({ withdrawals, users, usdRate, onWithdrawalUpdated, onNotice }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [declineId, setDeclineId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');

  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending' || w.status === 'approved');
  const totalAmountPending = pendingWithdrawals.reduce((sum, w) => sum + w.net_amount, 0);
  const paidToday = withdrawals.filter((w) => {
    if (w.status !== 'successful' || !w.successful_at) return false;
    const paidDate = new Date(w.successful_at);
    const today = new Date();
    return paidDate.toDateString() === today.toDateString();
  });
  const totalPaidToday = paidToday.reduce((sum, w) => sum + w.net_amount, 0);
  const confirmingRequest = withdrawals.find((w) => w.id === confirmingId) ?? null;

  const userEmailFor = useCallback((userId: string): string => {
    const user = users.find((u) => u.id === userId);
    return user?.email ?? 'Unknown email';
  }, [users]);

  const reject = async (request: WithdrawalRequest) => {
    const reason = declineReason.trim();
    if (reason.length < 3) {
      onNotice('Enter a rejection reason before confirming.');
      return;
    }
    setBusyId(request.id);
    const result = await supabase.rpc('decline_withdrawal', { p_request_id: request.id, p_reason: reason });
    setBusyId(null);
    if (result.error || !result.data) {
      onNotice('That withdrawal could not be rejected.');
      return;
    }
    onWithdrawalUpdated({ ...request, ...(result.data as WithdrawalRequest) });
    setDeclineId(null);
    setDeclineReason('');
    onNotice(`Withdrawal for ${request.player_name} rejected.`);
  };

  const statusClass = (status: WithdrawalRequest['status']) => {
    if (status === 'successful') return 'green';
    if (status === 'declined') return 'red';
    if (status === 'approved') return 'gold';
    return 'scheduled';
  };

  const statusLabel = (status: WithdrawalRequest['status']) => status[0].toUpperCase() + status.slice(1);

  return <div className="payouts-page">
    <div className="payouts-summary">
      <div className="payouts-summary-card pending">
        <Clock size={22} />
        <div><span>Total Pending</span><strong>{pendingWithdrawals.length}</strong></div>
      </div>
      <div className="payouts-summary-card amount">
        <Wallet size={22} />
        <div><span>Amount Pending</span><strong>{formatMoney(totalAmountPending, 'ZAR', usdRate)}</strong></div>
      </div>
      <div className="payouts-summary-card paid">
        <TrendingUp size={22} />
        <div><span>Paid Today</span><strong>{formatMoney(totalPaidToday, 'ZAR', usdRate)}</strong></div>
      </div>
    </div>

    <DepositRequestsPanel onNotice={onNotice} />
    <DepositAccountsPanel onNotice={onNotice} />
    <WithdrawalControlsPanel onNotice={onNotice} />

    <section className="admin-page-table payout-management">
      <div className="page-table-header">
        <h3>Pending Payouts</h3>
        <span>{pendingWithdrawals.length} pending</span>
      </div>

      {pendingWithdrawals.length === 0 ? (
        <div className="empty-state"><CircleAlert size={28} /><p>No pending payouts. All caught up.</p></div>
      ) : (
        <div className="payout-list">
          {pendingWithdrawals.map((request) => <article className="payout-card" key={request.id}>
            <div className="payout-card-header">
              <div className="payout-player">
                <span className="payout-avatar">{request.player_name.slice(0, 2).toUpperCase()}</span>
                <div>
                  <b>{request.player_name}</b>
                  <small>{userEmailFor(request.user_id)}</small>
                </div>
              </div>
              <strong className="payout-amount">{formatMoney(request.net_amount, request.currency ?? 'ZAR', usdRate)}</strong>
              <span className={`status-pill ${statusClass(request.status)}`}>{statusLabel(request.status)}</span>
            </div>

            <div className="payout-details">
              <PayoutDetailRows snapshot={request.payout_details} onNotice={onNotice} />
              <div className="payout-detail-row">
                <span>Requested</span>
                <b>{new Date(request.requested_at).toLocaleString()}</b>
              </div>
            </div>

            <div className="payout-actions">
              <button className="payout-mark-paid" disabled={busyId === request.id} onClick={() => setConfirmingId(request.id)}>
                <Check size={15} /> CONFIRM
              </button>
              <button className="payout-reject" disabled={busyId === request.id} onClick={() => { setDeclineId(request.id); setDeclineReason(''); }}>
                <X size={15} /> REJECT
              </button>
            </div>

            {declineId === request.id && (
              <div className="payout-reject-form">
                <label>Reason for rejection
                  <input value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} placeholder="Explain why this payout was rejected" autoFocus />
                </label>
                <div>
                  <button onClick={() => { setDeclineId(null); setDeclineReason(''); }}>Cancel</button>
                  <button className="payout-reject" disabled={busyId === request.id || declineReason.trim().length < 3} onClick={() => void reject(request)}>Confirm Reject</button>
                </div>
              </div>
            )}
          </article>)}
        </div>
      )}
    </section>

    {confirmingRequest && <WithdrawalConfirmModal
      request={confirmingRequest}
      email={userEmailFor(confirmingRequest.user_id)}
      amountLabel={formatMoney(confirmingRequest.net_amount, confirmingRequest.currency ?? 'ZAR', usdRate)}
      onClose={() => setConfirmingId(null)}
      onConfirmed={(updated) => { setConfirmingId(null); onWithdrawalUpdated(updated); }}
      onNotice={onNotice}
    />}

    {/* Recently processed payouts */}
    <section className="admin-page-table">
      <div className="page-table-header">
        <h3>Recently Processed</h3>
        <span>{withdrawals.filter((w) => w.status === 'successful' || w.status === 'declined').length} records</span>
      </div>
      {withdrawals.filter((w) => w.status === 'successful' || w.status === 'declined').length === 0 ? (
        <div className="empty-state"><strong>No processed payouts yet.</strong></div>
      ) : (
        <div className="admin-table-wrap">
          <table>
            <thead><tr><th>Player</th><th>Email</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              {withdrawals.filter((w) => w.status === 'successful' || w.status === 'declined').slice(0, 20).map((w) => <tr key={w.id}>
                <td><b>{w.player_name}</b></td>
                <td>{userEmailFor(w.user_id)}</td>
                <td className="table-prize">{formatMoney(w.net_amount, w.currency ?? 'ZAR', usdRate)}</td>
                <td><span className={`status-pill ${statusClass(w.status)}`}>{statusLabel(w.status)}</span></td>
                <td>{new Date(w.successful_at ?? w.updated_at).toLocaleDateString()}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  </div>;
}
