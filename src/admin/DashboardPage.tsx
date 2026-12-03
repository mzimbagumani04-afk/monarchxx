import { useState } from 'react';
import { AlertTriangle, Archive, Check, ChevronRight, Flag, Gavel, Globe2, Search, Shield, Trash2, Trophy, UserRound, Users, WalletCards, X } from 'lucide-react';
import type { ActionType, AdminLog, AdminTournament, AdminTransaction, AdminUser, AdminWalletBalance, IconType, WithdrawalRequest } from './types';
import { formatMoney } from './currency';

type Props = {
  tournaments: AdminTournament[];
  users: AdminUser[];
  logs: AdminLog[];
  transactions: AdminTransaction[];
  withdrawals: WithdrawalRequest[];
  usdRate: number | null;
  adminWallet: AdminWalletBalance[];
  search: string;
  setSearch: (value: string) => void;
  setAction: (action: ActionType) => void;
  setModalUser: (user: AdminUser) => void;
  navigate: (page: string) => void;
  onResetTransactions: (save: boolean, clearPlayerHistory: boolean) => Promise<boolean>;
};

type DetailType = 'deposits' | 'withdrawals' | null;

function formatCurrency(amount: number, currency: 'ZAR' | 'USD', usdRate: number | null): string {
  return formatMoney(amount, currency, usdRate);
}

export default function DashboardPage({ tournaments, users, transactions, withdrawals, usdRate, adminWallet, search, setSearch, setAction, navigate, onResetTransactions }: Props) {
  const [detailType, setDetailType] = useState<DetailType>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [saveBeforeReset, setSaveBeforeReset] = useState(true);
  const [clearPlayerHistory, setClearPlayerHistory] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const totals = (currency: 'ZAR' | 'USD') => {
    const rows = transactions.filter((t) => t.currency === currency);
    const totalDeposits = rows.filter((t) => t.type === 'Deposit').reduce((sum, t) => sum + t.amount, 0);
    const totalWithdrawals = rows.filter((t) => t.type === 'Withdrawal').reduce((sum, t) => sum + t.amount, 0);
    const totalPayouts = rows.filter((t) => t.type === 'Prize Payout').reduce((sum, t) => sum + t.amount, 0);
    return { revenue: rows.filter((t) => t.tag?.toLowerCase().includes('entry')).reduce((sum, t) => sum + t.amount, 0), deposits: totalDeposits, withdrawals: totalWithdrawals, net: totalDeposits - totalWithdrawals - totalPayouts };
  };
  const zarTotals = totals('ZAR');
  const usdTotals = totals('USD');

  const liveTournaments = tournaments.filter((t) => t.status === 'Live').length;
  const totalRegistrations = tournaments.reduce((sum, t) => sum + t.registered_count, 0);
  const playerCount = users.filter((u) => u.role === 'player').length;

  const filteredTransactions = transactions.filter((t) => !search || `${t.type} ${t.subject} ${t.amount}`.toLowerCase().includes(search.toLowerCase()));
  const bannedCount = users.filter((u) => u.status === 'banned' || u.status === 'shadow_banned').length;

  const metricRows: Array<{ icon: IconType; label: string; zar: number; usd: number; note: string; tone?: string }> = [
    { icon: WalletCards, label: 'Revenue', zar: zarTotals.revenue, usd: usdTotals.revenue, note: `${liveTournaments} live tournaments` },
    { icon: Shield, label: 'Deposits', zar: zarTotals.deposits, usd: usdTotals.deposits, note: 'Real deposits only', tone: 'green' },
    { icon: Flag, label: 'Withdrawals', zar: zarTotals.withdrawals, usd: usdTotals.withdrawals, note: 'Successful withdrawals only', tone: 'red' },
    { icon: Users, label: 'Net', zar: zarTotals.net, usd: usdTotals.net, note: `${playerCount} players • ${bannedCount} banned` },
  ];

  const detailRows = detailType === 'deposits'
    ? transactions.filter((transaction) => transaction.type === 'Deposit').sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map((transaction) => ({ id: transaction.id, name: users.find((user) => user.id === transaction.user_id)?.display_name ?? transaction.game_tag ?? transaction.player_id ?? 'Unknown player', tag: transaction.game_tag ? `@${transaction.game_tag}` : transaction.player_id ?? 'Player record', amount: transaction.amount, currency: transaction.currency, date: transaction.created_at, status: null }))
    : detailType === 'withdrawals'
      ? withdrawals.slice().sort((a, b) => new Date(b.requested_at).getTime() - new Date(a.requested_at).getTime()).map((withdrawal) => ({ id: withdrawal.id, name: withdrawal.player_name, tag: withdrawal.player_id ?? 'Player record', amount: withdrawal.amount, currency: withdrawal.currency ?? 'ZAR', date: withdrawal.requested_at, status: withdrawal.status }))
      : [];

  return <>
    <div className="command-metrics dual-currency-metrics">{metricRows.flatMap((metric) => [
      <MetricCard key={`${metric.label}-zar`} icon={metric.icon} label={`${metric.label} ZAR`} value={formatCurrency(metric.zar, 'ZAR', usdRate)} note={metric.note} tone={metric.tone} onClick={metric.label === 'Deposits' ? () => setDetailType('deposits') : metric.label === 'Withdrawals' ? () => setDetailType('withdrawals') : undefined} />,
      <MetricCard key={`${metric.label}-usd`} icon={metric.icon} label={`${metric.label} USD`} value={formatCurrency(metric.usd, 'USD', usdRate)} note={metric.note} tone={metric.tone} onClick={metric.label === 'Deposits' ? () => setDetailType('deposits') : metric.label === 'Withdrawals' ? () => setDetailType('withdrawals') : undefined} />,
    ])}<MetricCard icon={WalletCards} label="Admin Wallet ZAR" value={formatCurrency(adminWallet.find((item) => item.currency === 'ZAR')?.balance ?? 0, 'ZAR', usdRate)} note="15% prizes + 2.5% withdrawals" tone="gold" /><MetricCard icon={WalletCards} label="Admin Wallet USD" value={formatCurrency(adminWallet.find((item) => item.currency === 'USD')?.balance ?? 0, 'USD', usdRate)} note="15% prizes + 2.5% withdrawals" tone="gold" /></div>
    {detailType && <div className="dashboard-detail-backdrop" onClick={() => setDetailType(null)}><section className="dashboard-detail-modal" onClick={(event) => event.stopPropagation()}><header><div><span className="dashboard-detail-kicker">LIVE TRANSACTION DETAILS</span><h2>{detailType === 'deposits' ? 'Player Deposits' : 'Player Withdrawals'}</h2><p>{detailRows.length} {detailRows.length === 1 ? 'transaction' : 'transactions'} recorded</p></div><button onClick={() => setDetailType(null)} aria-label="Close transaction details"><X size={20} /></button></header><div className="dashboard-detail-list">{detailRows.length === 0 ? <p className="empty-state-text">No {detailType} recorded yet.</p> : detailRows.map((transaction) => <article key={transaction.id} className="dashboard-detail-row"><div><strong>{transaction.name}</strong><small>{transaction.tag}</small></div><div><b className={detailType === 'withdrawals' ? 'withdrawal-amount' : 'deposit-amount'}>{formatCurrency(transaction.amount, transaction.currency, usdRate)} {transaction.currency}</b><small>{new Date(transaction.date).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}{transaction.status ? ` • ${transaction.status}` : ''}</small></div></article>)}</div></section></div>}

    <div className="command-middle-grid">
      <section className="command-panel actions-panel">
        <h3>Quick Owner Actions</h3>
        <p className="panel-caption">Manage operations securely</p>
        <div className="owner-actions">
          <button className="danger" onClick={() => setAction('ban')}><Gavel size={18} /> Ban Cheater <Shield size={18} /></button>
          <button onClick={() => setAction('shadow')}><UserRound size={18} /> Shadow Ban <Shield size={18} /></button>
          <button onClick={() => setAction('end')}><Trophy size={18} /> End Tournament</button>
          <button className="danger-outline" onClick={() => setAction('wipe')}><Trash2 size={18} /> Wipe Stats <Shield size={18} /></button>
          <button onClick={() => navigate('Prize Pool')}><WalletCards size={18} /> Edit Prize Pool</button>
          <button className="gold" onClick={() => navigate('Transactions')}><WalletCards size={18} /> Transactions</button>
          <button className="danger-outline" onClick={() => setResetOpen(true)}><Archive size={18} /> Reset Transactions</button>
        </div>
      </section>
      <section className="command-panel investigate-panel">
        <h3>Live Activity</h3>
        <div className="investigate-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search transactions" /></div>
        <div className="investigate-row"><div><b>Recent Transactions</b>
          {filteredTransactions.length === 0 ? <p>No transactions yet.</p> : filteredTransactions.slice(0, 6).map((t) => <p key={t.id}>• {t.tag || t.type} - {t.subject} - <em>{formatCurrency(t.amount, t.currency, usdRate)} {t.currency}</em></p>)}
        </div><ChevronRight size={20} /></div>
        <div className="investigate-row"><div><b>Tournament Registrations</b>
          {tournaments.length === 0 ? <p>No tournaments yet.</p> : <p>• {totalRegistrations} total entries across {tournaments.length} tournaments</p>}
        </div><ChevronRight size={20} /></div>
      </section>
    </div>
    {resetOpen && <div className="command-modal-backdrop" onClick={() => !resetBusy && setResetOpen(false)}><div className="command-modal reset-transactions-modal" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setResetOpen(false)} disabled={resetBusy}><X size={17} /></button><div className="modal-icon warning"><AlertTriangle size={21} /></div><h3>Reset dashboard transactions</h3><p>This removes the current records from the live dashboard. Confirm your choice before continuing.</p><div className="reset-choice-list"><label><input type="radio" checked={saveBeforeReset} onChange={() => setSaveBeforeReset(true)} /> <span><b>Save before reset</b><small>Keep an archive that can be viewed later.</small></span></label><label><input type="radio" checked={!saveBeforeReset} onChange={() => setSaveBeforeReset(false)} /> <span><b>Reset without saving</b><small>Discard the current transaction records.</small></span></label></div><label className="reset-history-choice"><input type="checkbox" checked={clearPlayerHistory} onChange={(event) => setClearPlayerHistory(event.target.checked)} /> <span><b>Also clear player transaction history</b><small>Players will no longer see these wallet records.</small></span></label><div className="modal-buttons"><button onClick={() => setResetOpen(false)} disabled={resetBusy}>Cancel</button><button className="gold" disabled={resetBusy} onClick={() => { setResetBusy(true); void onResetTransactions(saveBeforeReset, clearPlayerHistory).then((success) => { if (success) setResetOpen(false); }).finally(() => setResetBusy(false)); }}><Check size={15} /> {resetBusy ? 'Resetting…' : 'Confirm reset'}</button></div></div></div>}
    <section className="command-panel tournament-management">
      <div className="command-panel-title"><h3>Tournament Management</h3><span>{tournaments.length} tournaments • {totalRegistrations} registered</span></div>
      {tournaments.length === 0 ? <p className="empty-state-text">No tournaments created yet.</p> : tournaments.map((t) => <div className="managed-row" key={t.id}><b>{t.title}</b><span>{t.mode}</span><span>{t.registered_count} registered</span><em>{formatCurrency(t.prize_first, 'ZAR', usdRate)} · {formatCurrency(t.prize_first, 'USD', usdRate)}</em><small className={t.status === 'Live' ? 'live-text' : ''}>{t.status}</small></div>)}
    </section>
  </>;
}

function MetricCard({ icon: Icon, label, value, note, tone = 'green', onClick }: { icon: IconType; label: string; value: string; note: string; tone?: string; onClick?: () => void }) {
  return <article className={`command-metric ${onClick ? 'is-clickable' : ''}`} onClick={onClick} onKeyDown={(event) => { if (onClick && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onClick(); } }} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}><div className={`command-metric-icon ${tone}`}><Icon size={17} /></div><span>{label}</span><strong>{value}</strong><small className={tone === 'red' ? 'red-copy' : ''}>{note}{onClick ? ' • View details' : ''}</small><div className={`metric-spark ${tone}`}><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></article>;
}
