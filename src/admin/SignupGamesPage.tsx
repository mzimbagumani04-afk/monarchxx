import { useEffect, useState } from 'react';
import { Check, Gamepad2, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type SignupGame = { id: string; label: string; value: string; sort_order: number; is_active: boolean };

export default function SignupGamesPage({ onNotice }: { onNotice: (message: string) => void }) {
  const [games, setGames] = useState<SignupGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [newLabel, setNewLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await supabase.from('signup_games').select('id, label, value, sort_order, is_active').order('sort_order');
    if (!result.error && result.data) setGames(result.data as SignupGame[]);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    const channel = supabase.channel('signup-games-admin').on('postgres_changes', { event: '*', schema: 'public', table: 'signup_games' }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const slugify = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

  const addGame = async () => {
    const label = newLabel.trim();
    if (!label) return;
    setBusy(true);
    const value = slugify(label);
    const maxOrder = games.reduce((max, g) => Math.max(max, g.sort_order), 0);
    const result = await supabase.from('signup_games').insert({ label, value, sort_order: maxOrder + 1, is_active: true }).select('id, label, value, sort_order, is_active').maybeSingle();
    setBusy(false);
    if (result.error) { onNotice(result.error.message.includes('duplicate') ? 'A game with that name already exists.' : 'Could not add the game.'); return; }
    if (result.data) setGames((current) => [...current, result.data as SignupGame]);
    setNewLabel('');
    onNotice(`${label} added to the game list.`);
  };

  const toggleActive = async (game: SignupGame) => {
    const result = await supabase.from('signup_games').update({ is_active: !game.is_active }).eq('id', game.id);
    if (result.error) { onNotice('Could not update the game.'); return; }
    setGames((current) => current.map((g) => g.id === game.id ? { ...g, is_active: !g.is_active } : g));
    onNotice(`${game.label} ${game.is_active ? 'hidden from' : 'shown on'} signup.`);
  };

  const renameGame = async (game: SignupGame, newLabel: string) => {
    const label = newLabel.trim();
    if (!label || label === game.label) return;
    const value = slugify(label);
    const result = await supabase.from('signup_games').update({ label, value }).eq('id', game.id).select('id, label, value, sort_order, is_active').maybeSingle();
    if (result.error) { onNotice('Could not rename the game.'); return; }
    if (result.data) setGames((current) => current.map((g) => g.id === game.id ? result.data as SignupGame : g));
    onNotice('Game updated.');
  };

  const deleteGame = async (game: SignupGame) => {
    const result = await supabase.from('signup_games').delete().eq('id', game.id);
    if (result.error) { onNotice('Could not delete the game.'); return; }
    setGames((current) => current.filter((g) => g.id !== game.id));
    onNotice(`${game.label} removed from the game list.`);
  };

  return <div className="admin-page-table">
    <div className="page-table-header"><h3>Signup Games</h3><span>{games.length} games</span></div>
    <p className="admin-section-description" style={{ marginBottom: '16px', color: '#a0a0a0', fontSize: '13px' }}>Manage the game selection shown on the Create Account page. Changes appear live.</p>
    <div className="admin-add-row" style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
      <input value={newLabel} onChange={(event) => setNewLabel(event.target.value)} placeholder="Add a new game (e.g. Valorant)" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addGame(); } }} style={{ flex: 1, padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(241,199,91,0.2)', background: 'rgba(0,0,0,0.3)', color: '#fff' }} />
      <button onClick={() => void addGame()} disabled={busy || !newLabel.trim()} className="gold" style={{ padding: '10px 16px', borderRadius: '8px', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}><Plus size={16} /> Add Game</button>
    </div>
    {loading ? <p style={{ color: '#a0a0a0', textAlign: 'center', padding: '20px' }}>Loading games…</p> : games.length === 0 ? <div className="empty-state"><Gamepad2 size={28} /><p>No games yet. Add one above.</p></div> : (
    <div className="admin-table-wrap">
      <table>
        <thead><tr><th>Game</th><th>Slug</th><th>Order</th><th>Visible on Signup</th><th>Actions</th></tr></thead>
        <tbody>
          {games.map((game) => <tr key={game.id}>
            <td><input defaultValue={game.label} onBlur={(event) => void renameGame(game, event.target.value)} style={{ background: 'transparent', border: 'none', color: '#fff', fontWeight: 600 }} /></td>
            <td><code style={{ color: '#a0a0a0' }}>{game.value}</code></td>
            <td>{game.sort_order}</td>
            <td><button onClick={() => void toggleActive(game)} className={`status-pill ${game.is_active ? 'green' : 'scheduled'}`} style={{ cursor: 'pointer', border: 'none' }}>{game.is_active ? <><Check size={11} /> Visible</> : <><X size={11} /> Hidden</>}</button></td>
            <td><div className="row-actions"><button className="danger-sm" title="Delete Game" onClick={() => void deleteGame(game)}><Trash2 size={13} /> Delete</button></div></td>
          </tr>)}
        </tbody>
      </table>
    </div>)}
  </div>;
}
