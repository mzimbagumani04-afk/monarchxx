import { useState } from 'react';
import { Check, WalletCards } from 'lucide-react';
import type { AdminTournament } from './types';
import { formatMoney } from './currency';

type Props = {
  tournaments: AdminTournament[];
  usdRate: number | null;
  savePrize: (tournamentId: string, amount: number) => void;
};

export default function PrizePoolPage({ tournaments, usdRate, savePrize }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const startEdit = (tournament: AdminTournament) => { setEditingId(tournament.id); setEditValue(String(tournament.prize_first)); };
  const commit = () => {
    if (!editingId) return;
    const amount = Number(editValue);
    if (Number.isFinite(amount) && amount >= 0) savePrize(editingId, amount);
    setEditingId(null);
  };

  return <div className="admin-page-table">
    <div className="page-table-header"><h3>Prize Pool Management</h3><span>Edit prize amounts for any tournament</span></div>
    {tournaments.length === 0 ? <div className="empty-state"><WalletCards size={28} /><p>No tournaments to edit.</p></div> : (
    <div className="prize-pool-grid">
      {tournaments.map((t) => <div className="prize-pool-card" key={t.id}>
        <div className="prize-pool-card-icon"><WalletCards size={20} /></div>
        <div className="prize-pool-card-copy"><b>{t.title}</b><small>{t.mode} • {t.status}</small></div>
        {editingId === t.id ? <div className="prize-edit-inline">
          <span>ZAR</span><input type="number" min="0" value={editValue} onChange={(e) => setEditValue(e.target.value)} autoFocus /><button className="gold" onClick={commit}><Check size={14} /></button>
        </div> : <div className="prize-display">
          <strong>{formatMoney(Number(t.prize_first), 'ZAR', usdRate)}<br />{formatMoney(Number(t.prize_first), 'USD', usdRate)}</strong>
          <button onClick={() => startEdit(t)}>Edit</button>
        </div>}
      </div>)}
    </div>)}
  </div>;
}
