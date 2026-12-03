import { useEffect, useState } from 'react';
import { Check, Gift, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Reward = { id: string; title: string; description: string; coins_needed: number; image_url: string | null; accent: string; created_at: string };

type Props = { onNotice: (msg: string) => void };

export default function RewardsAdminPage({ onNotice }: Props) {
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', coins_needed: 0, accent: 'gold' });
  const [formBusy, setFormBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase.from('rewards').select('*').order('created_at', { ascending: true });
    if (data) setRewards(data as Reward[]);
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { onNotice('Please enter a reward title.'); return; }
    setFormBusy(true);
    const { data, error } = await supabase.from('rewards').insert({
      title: form.title.trim(),
      description: form.description.trim(),
      coins_needed: Number(form.coins_needed) || 0,
      accent: form.accent,
    }).select().maybeSingle();
    setFormBusy(false);
    if (error || !data) { onNotice('Could not create the reward. Try again.'); return; }
    setRewards((cur) => [...cur, data as Reward]);
    setForm({ title: '', description: '', coins_needed: 0, accent: 'gold' });
    setShowCreate(false);
    onNotice(`Reward "${(data as Reward).title}" issued and now visible to players.`);
  };

  const deleteReward = async (reward: Reward) => {
    const { error } = await supabase.from('rewards').delete().eq('id', reward.id);
    if (error) { onNotice('Could not delete that reward.'); return; }
    setRewards((cur) => cur.filter((r) => r.id !== reward.id));
    onNotice(`Reward "${reward.title}" removed.`);
  };

  return <div className="admin-page-table">
    <div className="page-table-header"><h3>Reward Management</h3><span>Create and issue rewards to players on the Rewards page</span></div>

    <div style={{ marginBottom: 16 }}>
      <button className="command-export" style={{ background: 'linear-gradient(100deg,#f0d273,#4cdce2)', color: '#16202b', fontWeight: 800, border: 0, padding: '10px 18px', borderRadius: 6, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }} onClick={() => setShowCreate(true)}>
        <Plus size={17} /> Create New Reward
      </button>
    </div>

    {loading ? <div className="command-loading">Loading rewards…</div> :
     rewards.length === 0 ? <div className="admin-empty-state"><Gift size={32} /><p>No rewards issued yet. Create one to make it appear on the player Rewards page.</p></div> :
     <div className="prize-pool-grid">
       {rewards.map((reward) => <div className="prize-pool-card" key={reward.id}>
         <div className="prize-pool-card-icon"><Gift size={20} /></div>
         <div className="prize-pool-card-copy"><b>{reward.title}</b><small>{reward.description || 'No description'} • {reward.coins_needed > 0 ? `${reward.coins_needed} coins` : 'Free reward'}</small></div>
         <div className="prize-display">
          <span style={{ fontSize: 11, color: reward.accent === 'gold' ? '#f0d36f' : reward.accent === 'purple' ? '#c084ff' : '#5ce7f0', textTransform: 'capitalize' }}>{reward.accent}</span>
          <button onClick={() => void deleteReward(reward)} style={{ color: '#ff646d' }}><Trash2 size={16} /></button>
         </div>
       </div>)}
     </div>}

    {showCreate && <div className="command-modal-backdrop" onClick={() => setShowCreate(false)}>
      <div className="command-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <button className="modal-close" onClick={() => setShowCreate(false)}><X size={17} /></button>
        <div className="modal-icon"><Gift size={21} /></div>
        <h3>Create New Reward</h3>
        <p>This reward will appear on the player Rewards page immediately.</p>
        <form onSubmit={submitCreate} style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#e7ce76', fontFamily: 'Inter, sans-serif' }}>Reward title
            <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. R500 Prize Drop" required maxLength={50} style={{ height: 35, padding: '0 9px', border: '1px solid #75602f', borderRadius: 5, outline: 'none', background: '#06101a', color: 'white', fontFamily: 'Inter, sans-serif', fontSize: 14 }} />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#e7ce76', fontFamily: 'Inter, sans-serif' }}>Description
            <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="e.g. Win a featured tournament" maxLength={100} style={{ height: 35, padding: '0 9px', border: '1px solid #75602f', borderRadius: 5, outline: 'none', background: '#06101a', color: 'white', fontFamily: 'Inter, sans-serif', fontSize: 14 }} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#e7ce76', fontFamily: 'Inter, sans-serif' }}>Coins needed
              <input type="number" min="0" value={form.coins_needed} onChange={(e) => setForm((f) => ({ ...f, coins_needed: Number(e.target.value) }))} style={{ height: 35, padding: '0 9px', border: '1px solid #75602f', borderRadius: 5, outline: 'none', background: '#06101a', color: 'white', fontFamily: 'Inter, sans-serif', fontSize: 14 }} />
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#e7ce76', fontFamily: 'Inter, sans-serif' }}>Accent color
              <select value={form.accent} onChange={(e) => setForm((f) => ({ ...f, accent: e.target.value }))} style={{ height: 35, padding: '0 9px', border: '1px solid #75602f', borderRadius: 5, outline: 'none', background: '#06101a', color: 'white', fontFamily: 'Inter, sans-serif', fontSize: 14 }}>
                <option value="gold">Gold</option><option value="purple">Purple</option><option value="cyan">Cyan</option>
              </select>
            </label>
          </div>
          <div className="modal-buttons" style={{ marginTop: 6 }}>
            <button type="button" onClick={() => setShowCreate(false)}>Cancel</button>
            <button type="submit" className="gold" disabled={formBusy}><Check size={15} /> {formBusy ? 'Creating…' : 'Create Reward'}</button>
          </div>
        </form>
      </div>
    </div>}
  </div>;
}
