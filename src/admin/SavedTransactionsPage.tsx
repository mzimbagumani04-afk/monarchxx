import { useEffect, useState } from 'react';
import { Archive, CircleAlert, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatMoney } from './currency';

type SavedTransaction = {
  id: string;
  reset_batch_id: string;
  source: string;
  transaction_type: string;
  player_name: string;
  player_id: string | null;
  amount: number;
  currency: 'ZAR' | 'USD';
  transaction_date: string;
  status: string;
  description: string | null;
  archived_at: string;
};

type Props = { usdRate: number | null };

type CurrencyTab = 'ZAR' | 'USD';

export default function SavedTransactionsPage({ usdRate }: Props) {
  const [rows, setRows] = useState<SavedTransaction[]>([]);
  const [currency, setCurrency] = useState<CurrencyTab>('ZAR');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await supabase.from('saved_transactions').select('id, reset_batch_id, source, transaction_type, player_name, player_id, amount, currency, transaction_date, status, description, archived_at').order('transaction_date', { ascending: false });
      if (cancelled) return;
      if (result.error) setError('Saved transactions could not be loaded.');
      else setRows((result.data ?? []) as SavedTransaction[]);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const visibleRows = rows.filter((row) => row.currency === currency);
  const total = visibleRows.reduce((sum, row) => sum + Number(row.amount), 0);

  return <div className="saved-transactions-page">
    <section className="saved-transactions-hero"><div><span className="saved-transactions-kicker"><Archive size={14} /> ADMIN ARCHIVE</span><h3>Saved Transactions</h3><p>Historical records saved before a dashboard reset. These records remain available after live data is cleared.</p></div><strong>{rows.length} records</strong></section>
    <div className="saved-transactions-tabs"><button className={currency === 'ZAR' ? 'active' : ''} onClick={() => setCurrency('ZAR')}>ZAR <span>{rows.filter((row) => row.currency === 'ZAR').length}</span></button><button className={currency === 'USD' ? 'active' : ''} onClick={() => setCurrency('USD')}>USD <span>{rows.filter((row) => row.currency === 'USD').length}</span></button></div>
    {error && <div className="command-error" role="alert">{error}</div>}
    {loading ? <div className="saved-transactions-empty"><Loader2 className="withdraw-spin" size={24} /> Loading saved transactions…</div> : visibleRows.length === 0 ? <div className="saved-transactions-empty"><CircleAlert size={28} /><strong>No saved {currency} transactions</strong><p>Choose “Save before reset” on the dashboard to create an archive.</p></div> : <section className="admin-page-table saved-transactions-table"><div className="page-table-header"><h3>{currency} archive</h3><span>Total {formatMoney(total, currency, usdRate)}</span></div><div className="admin-table-wrap"><table><thead><tr><th>Type</th><th>Player</th><th>Player ID</th><th>Amount</th><th>Source</th><th>Status</th><th>Date</th></tr></thead><tbody>{visibleRows.map((row) => <tr key={row.id}><td><b className={row.transaction_type === 'Withdrawal' ? 'red-text' : row.transaction_type === 'Deposit' ? 'green-text' : 'gold-text'}>{row.transaction_type}</b><small>{row.description ?? '—'}</small></td><td>{row.player_name}</td><td>{row.player_id ?? '—'}</td><td className="table-prize">{formatMoney(Number(row.amount), row.currency, usdRate)}</td><td>{row.source}</td><td><span className="status-pill green">{row.status}</span></td><td>{new Date(row.transaction_date).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}</td></tr>)}</tbody></table></div></section>}
  </div>;
}
