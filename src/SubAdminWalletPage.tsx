import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type WalletBalances = { balance_zar: number; balance_usd: number };

type LedgerEntry = {
  id: string;
  currency: 'ZAR' | 'USD';
  amount: number;
  tag: string;
  created_at: string;
};

const money = (amount: number, currency: 'ZAR' | 'USD') => `${currency === 'ZAR' ? 'R' : '$'}${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SubAdminWalletPage() {
  const [balances, setBalances] = useState<WalletBalances>({ balance_zar: 0, balance_usd: 0 });
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const [walletRes, ledgerRes] = await Promise.all([
      supabase.from('sub_admin_wallets').select('balance_zar, balance_usd').maybeSingle(),
      supabase.from('sub_admin_wallet_entries').select('id, currency, amount, tag, created_at').order('created_at', { ascending: false }).limit(100),
    ]);
    if (walletRes.error || ledgerRes.error) {
      setError('Could not load your wallet. Please try again.');
      setLoading(false);
      return;
    }
    setBalances(walletRes.data
      ? { balance_zar: Number(walletRes.data.balance_zar), balance_usd: Number(walletRes.data.balance_usd) }
      : { balance_zar: 0, balance_usd: 0 });
    setLedger((ledgerRes.data ?? []).map((row) => ({
      id: row.id,
      currency: row.currency === 'USD' ? 'USD' : 'ZAR',
      amount: Number(row.amount),
      tag: row.tag,
      created_at: row.created_at,
    })));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel('sub-admin-wallet-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sub_admin_wallet_entries' }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  return <div className="sa-wallet">
    <div className="sa-wallet-balances">
      <div className="sa-wallet-card">
        <span>ZAR balance</span>
        <strong>{money(balances.balance_zar, 'ZAR')}</strong>
      </div>
      <div className="sa-wallet-card">
        <span>USD balance</span>
        <strong>{money(balances.balance_usd, 'USD')}</strong>
      </div>
    </div>

    <div className="admin-panel">
      <div className="panel-heading">
        <div>
          <h2><Wallet size={14} /> Commission ledger</h2>
          <p>Your 9% share of every paid entry in your tournaments.</p>
        </div>
        <button className="panel-link" onClick={() => void load()} disabled={loading}><RefreshCw size={12} /> Refresh</button>
      </div>
      {error && <p className="sa-wallet-error">{error}</p>}
      {!error && ledger.length === 0 && !loading && <p className="sa-wallet-empty">No commission yet. Credits appear here when players enter your approved tournaments.</p>}
      {ledger.length > 0 && <div className="admin-table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Description</th><th>Currency</th><th>Amount</th></tr></thead>
          <tbody>
            {ledger.map((entry) => <tr key={entry.id}>
              <td>{new Date(entry.created_at).toLocaleString()}</td>
              <td>{entry.tag}</td>
              <td>{entry.currency}</td>
              <td className="table-prize">+{money(entry.amount, entry.currency)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </div>
  </div>;
}
