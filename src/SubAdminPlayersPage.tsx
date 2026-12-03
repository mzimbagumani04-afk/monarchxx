import { useEffect, useState } from 'react';
import { ChevronRight, Loader2, Search, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import SubAdminPlayerProfile from '@/SubAdminPlayerProfile';
import './sub-admin-players.css';

type PlayerRow = {
  id: string;
  game_tag: string | null;
  player_id: string | null;
  level: number | null;
  tier: string | null;
  country: string | null;
};

export default function SubAdminPlayersPage() {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      (async () => {
        setLoading(true);
        const result = await supabase.rpc('sub_admin_list_players', { p_search: query });
        if (cancelled) return;
        if (result.error || !Array.isArray(result.data)) {
          setError('Players could not be loaded. Please try again.');
          setPlayers([]);
        } else {
          setError('');
          setPlayers(result.data as PlayerRow[]);
        }
        setLoading(false);
      })();
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query]);

  if (selectedId) return <SubAdminPlayerProfile userId={selectedId} onBack={() => setSelectedId(null)} />;

  return <div className="sap">
    <label className="sap-search">
      <Search size={18} />
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by game tag or Player ID" maxLength={60} />
    </label>

    {loading ? <div className="sap-state"><Loader2 size={22} className="sap-spin" /> Loading players...</div>
      : error ? <div className="sap-state sap-state-error" role="alert"><p>{error}</p></div>
      : players.length === 0 ? <div className="sap-state"><Users size={26} /><p>{query ? 'No players match your search.' : 'No players yet.'}</p></div>
      : <ul className="sap-player-list">
        {players.map((player) => <li key={player.id}>
          <button className="sap-player-row" onClick={() => setSelectedId(player.id)}>
            <span className="sap-avatar sap-avatar-small">{(player.game_tag ?? '??').slice(0, 2).toUpperCase()}</span>
            <span className="sap-list-main">
              {player.game_tag ?? 'Unnamed player'}
              <small>{player.player_id ?? '-'} - Level {player.level ?? 0}{player.tier ? ` - ${player.tier}` : ''}{player.country ? ` - ${player.country}` : ''}</small>
            </span>
            <ChevronRight size={18} />
          </button>
        </li>)}
      </ul>}
  </div>;
}
