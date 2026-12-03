import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, BarChart3, ChevronLeft, History, Minus, Plus, Shield, Trophy, UserRound, Users, WalletCards, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import StatusBar from '@/components/StatusBar';
import DepositPanel from '@/components/DepositPanel';
import WithdrawPanel from '@/components/WithdrawPanel';
import WithdrawalTracker from '@/components/WithdrawalTracker';
import ReferralLinkModal from '@/components/ReferralLinkModal';

type ReferralData = { code: string; isActive: boolean; totalEarnings: number; referredCount: number; referredUsers: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> };

const battlefieldImage = 'https://images.pexels.com/photos/10932512/pexels-photo-10932512.jpeg?auto=compress&cs=tinysrgb&h=650&w=940';
type WalletCurrency = 'ZAR' | 'USD';
type WalletSettings = { id: string; balance: number; tournament_earnings: number; referral_earnings: number };
type WalletTransaction = { id: string; direction: string; amount: number; title: string; tag: string; description: string; occurred_at: string; accent: string; created_at: string; currency: WalletCurrency };
type WithdrawalRequest = { id: string; amount: number; currency: WalletCurrency; status: string; decline_reason: string | null; requested_at: string; approved_at: string | null; successful_at: string | null; updated_at: string };
type WalletPageProps = { onNavigateHome: () => void; onNavigateProfile: () => void; onNavigateRewards: () => void };

const symbol = (currency: WalletCurrency) => currency === 'USD' ? '$' : 'R';

function WalletPage({ onNavigateHome, onNavigateProfile }: WalletPageProps) {
  const [settings, setSettings] = useState<WalletSettings>({ id: 'global', balance: 0, tournament_earnings: 0, referral_earnings: 0 });
  const [personalBalance, setPersonalBalance] = useState(0);
  const [currency, setCurrency] = useState<WalletCurrency>('ZAR');
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState<'all' | 'deposits' | 'withdrawals'>('all');
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [referralData, setReferralData] = useState<ReferralData | null>(null);
  const [referralOpen, setReferralOpen] = useState(false);

  const showNoticeFor = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(''), 4000); };

  const loadWallet = async () => {
    const session = await supabase.auth.getSession();
    const uid = session.data.session?.user.id;
    const [settingsResult, profileResult, transactionsResult, requestsResult] = await Promise.all([
      supabase.from('wallet_settings').select('*').eq('id', 'global').maybeSingle(),
      uid ? supabase.from('player_profiles').select('wallet_balance, wallet_balance_usd, currency').eq('id', uid).maybeSingle() : Promise.resolve({ data: null, error: null }),
      supabase.from('wallet_transactions').select('*').order('created_at', { ascending: false }),
      supabase.from('withdrawal_requests').select('id, amount, currency, status, decline_reason, requested_at, approved_at, successful_at, updated_at').order('requested_at', { ascending: false }),
    ]);
    if (settingsResult.data) setSettings(settingsResult.data as WalletSettings);
    if (profileResult.data) { const selectedCurrency = profileResult.data.currency === 'USD' ? 'USD' : 'ZAR'; setCurrency(selectedCurrency); setPersonalBalance(Number(selectedCurrency === 'USD' ? profileResult.data.wallet_balance_usd : profileResult.data.wallet_balance)); }
    if (transactionsResult.data) setTransactions(transactionsResult.data as WalletTransaction[]);
    if (requestsResult.data) setWithdrawals(requestsResult.data as WithdrawalRequest[]);
    setLoading(false);
  };
  const loadReferralData = useCallback(async (uid: string) => {
    const res = await supabase.rpc('get_referral_details', { p_player_id: uid });
    if (!res.error && res.data) {
      const raw = res.data as Array<{ referral_code: string; is_active: boolean; total_earnings: number; referred_count: number; referred_users: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> }> | { referral_code: string; is_active: boolean; total_earnings: number; referred_count: number; referred_users: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> };
      const d = Array.isArray(raw) ? raw[0] : raw;
      if (d.referral_code) {
        setReferralData({ code: d.referral_code, isActive: d.is_active, totalEarnings: Number(d.total_earnings), referredCount: Number(d.referred_count), referredUsers: d.referred_users ?? [] });
      } else { setReferralData(null); }
    } else { setReferralData(null); }
  }, []);

  useEffect(() => { void loadWallet(); }, []);

  useEffect(() => {
    const channel = supabase
      .channel('player-wallet-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'withdrawal_requests' }, () => void loadWallet())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'player_profiles' }, () => void loadWallet())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'wallet_transactions' }, () => void loadWallet())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    let uid: string | undefined;
    supabase.auth.getSession().then((session) => {
      uid = session.data.session?.user.id;
      if (uid) void loadReferralData(uid);
    });
    const channel = supabase.channel('wallet-referral-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'referral_earnings' }, () => { if (uid) void loadReferralData(uid); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'referral_links' }, () => { if (uid) void loadReferralData(uid); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadReferralData]);

  const style = { backgroundImage: `url(${battlefieldImage})` } as CSSProperties;
  const activeWithdrawal = withdrawals.find((request) => request.status === 'pending' || request.status === 'approved');
  const latestWithdrawal = withdrawals[0];
  const money = (amount: number) => `${symbol(currency)}${amount.toLocaleString()}`;

  type HistoryItem = { id: string; type: 'deposit' | 'withdrawal'; amount: number; label: string; date: string; accent: string; direction: string; status: string; txCurrency: WalletCurrency; declineReason?: string | null };
  const allHistory: HistoryItem[] = [
    ...transactions.map((t): HistoryItem => ({ id: t.id, type: t.direction === 'credit' && (t.tag?.toLowerCase().includes('deposit') || t.title?.toLowerCase().includes('deposit')) ? 'deposit' : t.direction === 'debit' && (t.tag?.toLowerCase().includes('withdraw') || t.title?.toLowerCase().includes('withdraw')) ? 'withdrawal' : t.direction === 'credit' ? 'deposit' : 'withdrawal', amount: Number(t.amount), label: t.tag || t.title, date: t.occurred_at || t.created_at, accent: t.accent, direction: t.direction, status: 'completed', txCurrency: t.currency })),
    ...withdrawals.map((w): HistoryItem => ({ id: `w-${w.id}`, type: 'withdrawal', amount: Number(w.amount), label: 'Withdrawal Request', date: w.requested_at, accent: 'red', direction: 'debit', status: w.status, txCurrency: w.currency, declineReason: w.decline_reason })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const filteredHistory = historyTab === 'all' ? allHistory : allHistory.filter((item) => item.type === (historyTab === 'deposits' ? 'deposit' : 'withdrawal'));
  const recentTransactions = transactions.slice(0, 3);

  return <main className="wallet-stage" style={style}><div className="wallet-overlay" /><div className="wallet-shell"><StatusBar className="wallet-status-bar" onNavigateProfile={onNavigateProfile} batteryClassName="wallet-battery" /><header className="wallet-brand-row"><button className="wallet-back" onClick={onNavigateHome} aria-label="Back to home"><ChevronLeft size={20} /></button><div className="wallet-brand-mark"><Shield size={27} /><b>MG</b></div><div className="wallet-brand-copy"><strong>Monarch Gaming</strong><small>EST 2024</small></div><div className="wallet-avatar"><Shield size={24} /><span /></div></header><div className="wallet-content"><h1 className="wallet-title">Wallet <span>•</span> War Chest</h1>{loading ? <div className="wallet-loading">Loading War Chest…</div> : <>
    <section className="wallet-balance-card"><WalletCards className="wallet-balance-icon" size={54} strokeWidth={1.5} /><div><span>Current Balance · {currency}</span><strong>{money(personalBalance)}</strong></div></section>
    <section className="wallet-section"><h2><History size={24} /> Recent Activity</h2><div className="wallet-transactions">{recentTransactions.length === 0 && withdrawals.length === 0 ? <div className="wallet-empty-transactions"><WalletCards size={28} /><p>No transactions yet. Your deposits, withdrawals, tournament wins, and rewards will appear here.</p></div> : <>{recentTransactions.map((transaction) => <article className={`wallet-transaction ${transaction.accent}`} key={transaction.id}><div className="wallet-transaction-icon">{transaction.direction === 'credit' ? <Plus size={29} /> : <Minus size={29} />}</div><div><strong>{transaction.direction === 'credit' ? '+' : '-'}{money(Number(transaction.amount))}</strong><b>{transaction.tag || transaction.title}</b><small>{transaction.occurred_at} · {transaction.currency} · Completed</small></div></article>)}{withdrawals.slice(0, Math.max(0, 3 - recentTransactions.length)).map((request) => <article className="wallet-transaction red" key={`w-${request.id}`}><div className="wallet-transaction-icon"><Minus size={29} /></div><div><strong>-{symbol(request.currency)}{Number(request.amount).toLocaleString()}</strong><b>Withdrawal Request</b><small>{new Date(request.requested_at).toLocaleString()} · {request.currency} · <span className={`wallet-tx-status ${request.status}`}>{request.status}</span></small>{request.decline_reason && <small style={{ color: '#ff646d' }}>{request.decline_reason}</small>}</div></article>)}</>}</div>{(transactions.length > 3 || withdrawals.length > 0) && <button className="wallet-history-toggle" onClick={() => setHistoryOpen(true)}>View Full History <ArrowRight size={16} /></button>}</section>
    <section className="wallet-section"><h2><BarChart3 size={24} /> Earnings Breakdown</h2><div className="wallet-earnings"><article className="wallet-earning tournaments"><Trophy size={25} /><span>Tournaments</span><strong>{money(Number(settings.tournament_earnings))}</strong></article><button type="button" className="wallet-earning referrals" onClick={() => setReferralOpen(true)}><Users size={25} /><span>Referrals</span><strong>{money(Number(settings.referral_earnings))}</strong></button></div></section>
    {referralData && <section className="wallet-section wallet-referrals-section"><h2><Users size={24} /> Your Referrals</h2>{referralData.referredUsers.length === 0 ? <div className="wallet-empty-transactions"><Users size={28} /><p>No one has joined through your referral link yet. Share your link to start earning 3.5% commission on referrals' withdrawals.</p></div> : <><div className="wallet-referral-summary"><div className="wallet-referral-summary-stat"><strong>{referralData.referredCount}</strong><small>Referred</small></div><div className="wallet-referral-summary-stat"><strong>{money(referralData.totalEarnings)}</strong><small>Earnings</small></div><div className="wallet-referral-summary-stat"><strong>{referralData.referredUsers.reduce((sum, u) => sum + u.withdrawal_count, 0)}</strong><small>Withdrawals</small></div></div><div className="wallet-referral-list">{referralData.referredUsers.map((u) => <article className="wallet-referral-row" key={u.player_id ?? u.username}><div className="wallet-referral-avatar"><UserRound size={20} /></div><div className="wallet-referral-info"><strong>{u.username}</strong><small>Joined {u.joined_at ? new Date(u.joined_at).toLocaleDateString() : '—'} · {u.withdrawal_count} withdrawal{u.withdrawal_count === 1 ? '' : 's'}</small></div><div className={`wallet-referral-earnings ${u.earnings > 0 ? 'has-earnings' : ''}`}>{u.earnings > 0 ? `+${money(u.earnings)}` : 'No earnings'}</div></article>)}</div></>}</section>}
    {latestWithdrawal && <WithdrawalTracker request={latestWithdrawal} />}
    <div className="wallet-bottom-actions"><button className="wallet-deposit" data-btn-key="wallet:deposit" onClick={() => setDepositOpen(true)}><ArrowUpFromLine size={20} /> Deposit</button><button className="wallet-withdraw" data-btn-key="wallet:withdraw" onClick={() => setWithdrawOpen(true)} disabled={personalBalance <= 0 || Boolean(activeWithdrawal)}><ArrowDownToLine size={20} /> {activeWithdrawal ? 'Withdrawal Pending' : 'Withdraw'}</button></div>
  </>}</div><div className="page-back-footer"><button className="page-back-btn" onClick={onNavigateHome}><ChevronLeft size={18} /> Back to Home</button></div></div>

    {withdrawOpen && <div className="wallet-modal-backdrop"><div className="wallet-modal wallet-withdraw-modal"><button className="wallet-modal-close" onClick={() => setWithdrawOpen(false)}><X size={18} /></button><div className="wallet-modal-icon"><ArrowDownToLine size={22} /></div><h2>Withdraw {currency}</h2><WithdrawPanel currency={currency} amount={personalBalance} amountLabel={money(personalBalance)} onSubmitted={() => { setWithdrawOpen(false); showNoticeFor('Withdrawal request submitted for admin review.'); void loadWallet(); }} /></div></div>}

    {depositOpen && <div className="wallet-modal-backdrop"><div className="wallet-modal wallet-deposit-modal"><button className="wallet-modal-close" onClick={() => setDepositOpen(false)}><X size={18} /></button><div className="wallet-modal-icon"><ArrowUpFromLine size={22} /></div><h2>Deposit {currency}</h2><DepositPanel currency={currency} onBalanceChanged={() => void loadWallet()} onNotice={showNoticeFor} /></div></div>}

    {historyOpen && <div className="wallet-modal-backdrop"><div className="wallet-modal" style={{ width: 'min(100%, 400px)' }}><button className="wallet-modal-close" onClick={() => setHistoryOpen(false)}><X size={18} /></button><div className="wallet-modal-icon"><History size={22} /></div><h2>Transaction History</h2><p>All your deposits, withdrawals, and earnings with their current status.</p><div className="wallet-tabs"><button className={`wallet-tab ${historyTab === 'all' ? 'active' : ''}`} onClick={() => setHistoryTab('all')}>All</button><button className={`wallet-tab ${historyTab === 'deposits' ? 'active' : ''}`} onClick={() => setHistoryTab('deposits')}><ArrowUpFromLine size={15} /> Deposits</button><button className={`wallet-tab ${historyTab === 'withdrawals' ? 'active' : ''}`} onClick={() => setHistoryTab('withdrawals')}><ArrowDownToLine size={15} /> Withdrawals</button></div><div className="wallet-transactions-list">{filteredHistory.length === 0 ? <div className="wallet-tx-empty"><WalletCards size={28} /><p>{historyTab === 'deposits' ? 'No deposits yet.' : historyTab === 'withdrawals' ? 'No withdrawals yet.' : 'No transactions yet.'}</p></div> : filteredHistory.map((item) => <article className={`wallet-tx-row ${item.accent}`} key={item.id}><div className="wallet-tx-icon">{item.direction === 'credit' ? <Plus size={22} /> : <Minus size={22} />}</div><div className="wallet-tx-body"><span className="wallet-tx-amount">{item.direction === 'credit' ? '+' : '-'}{symbol(item.txCurrency)}{item.amount.toLocaleString()}</span><span className="wallet-tx-tag">{item.label}</span><div className="wallet-tx-meta"><span className="wallet-tx-date">{new Date(item.date).toLocaleString()}</span><span className="wallet-tx-currency">{item.txCurrency}</span><span className={`wallet-tx-status ${item.status}`}>{item.status}</span></div>{item.declineReason && <small style={{ display: 'block', marginTop: 4, color: '#ff646d', fontSize: 11 }}>{item.declineReason}</small>}</div></article>)}</div><div className="wallet-modal-actions"><button onClick={() => setHistoryOpen(false)}>Close</button></div></div></div>}

    {referralOpen && <ReferralLinkModal
      referral={referralData}
      currency={currency}
      onClose={() => setReferralOpen(false)}
    />}

    {notice && <div className="wallet-toast" role="status">{notice}<button onClick={() => setNotice('')}><X size={14} /></button></div>}
  </main>;
}
export default WalletPage;
