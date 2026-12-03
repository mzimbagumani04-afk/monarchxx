import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Crown, Loader2, Search, Shield, Users, UserRound, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useFriendSearch } from '@/lib/use-friend-search';

type Group = { id: string; name: string; members: number; owner_id: string; tag?: string | null; code?: string | null; type: 'clan' | 'team' };
type Player = { id: string; username: string };
type DirectoryFilter = 'all' | 'clan' | 'team';
type Props = { onBack: () => void; onOpenClan: () => void; onOpenTeam: () => void; onOpenPlayerProfile: (playerId: string) => void; onViewGroup: (type: 'clan' | 'team', groupId: string) => void };

export default function ClanTeamDirectoryPage({ onBack, onOpenClan, onOpenTeam, onOpenPlayerProfile, onViewGroup }: Props) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const [loading, setLoading] = useState(true);
  const [suggesting, setSuggesting] = useState(false);
  const { suggestions: friendSuggestions, loading: friendSearchLoading } = useFriendSearch(search);

  useEffect(() => {
    const load = async () => {
      const [clans, teams] = await Promise.all([
        supabase.from('community_clans').select('id, name, members, owner_id, tag, clan_code').not('owner_id', 'is', null).order('created_at', { ascending: false }),
        supabase.from('community_teams').select('id, name, members, owner_id, team_code').not('owner_id', 'is', null).order('created_at', { ascending: false }),
      ]);
      setGroups([
        ...((clans.data ?? []) as Array<{ id: string; name: string; members: number; owner_id: string; tag?: string | null; clan_code?: string | null }>).map((row) => ({ ...row, code: row.clan_code, type: 'clan' as const })),
        ...((teams.data ?? []) as Array<{ id: string; name: string; members: number; owner_id: string; team_code?: string | null }>).map((row) => ({ ...row, code: row.team_code, type: 'team' as const })),
      ]);
      setLoading(false);
    };
    void load();
  }, []);

  useEffect(() => {
    const query = search.trim();
    if (!query) { setPlayers([]); setSuggesting(false); return undefined; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSuggesting(true);
      const result = await supabase.from('player_profiles_public').select('id, username').ilike('username', `%${query}%`).limit(8);
      if (!cancelled) { setPlayers((result.data ?? []) as Player[]); setSuggesting(false); }
    }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [search]);

  const visibleGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    return groups.filter((group) => (filter === 'all' || group.type === filter) && (!query || `${group.name} ${group.tag ?? ''} ${group.code ?? ''}`.toLowerCase().includes(query)));
  }, [filter, groups, search]);

  const setDirectoryFilter = (next: DirectoryFilter) => { setFilter(next); setSearch(''); setPlayers([]); };

  return <main className="directory-page">
    <header className="directory-header"><button onClick={onBack} aria-label="Back to community"><ArrowLeft size={21} /></button><div className="directory-brand"><Crown size={28} /><div><strong>MONARCH GAMING</strong><small>CLAN & TEAM DIRECTORY</small></div></div><Shield size={26} /></header>
    <section className="directory-hero"><div><p className="directory-kicker">LIVE COMMUNITY NETWORK</p><h1>{filter === 'clan' ? 'Clans' : filter === 'team' ? 'Teams' : 'Clans and Teams'}</h1><p>Find real player groups and active players, then connect with your squad.</p></div><div className="directory-count"><b>{visibleGroups.length}</b><span>{filter === 'all' ? 'ACTIVE GROUPS' : filter === 'clan' ? 'ACTIVE CLANS' : 'ACTIVE TEAMS'}</span></div></section>
    <div className="directory-toolbar"><div className="directory-search-wrap"><label><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search clans, teams, or players" aria-label="Search clans, teams, or players" /><button type="button" onClick={() => { setSearch(''); setPlayers([]); }} aria-label="Clear search" hidden={!search}><X size={15} /></button></label>{search && <div className="directory-suggestions" role="listbox">{suggesting || friendSearchLoading ? <span><Loader2 size={15} className="spin" /> Searching live accounts…</span> : <>{friendSuggestions.length > 0 && <span className="directory-suggestions-label">FRIENDS</span>}{friendSuggestions.map((friend) => <button key={friend.id} className="friend-suggestion" onClick={() => { onOpenPlayerProfile(friend.id); setSearch(''); }}><Crown size={15} /><span>{friend.username}</span></button>)}{players.length > 0 && <span className="directory-suggestions-label">PLAYERS</span>}{players.map((player) => <button key={player.id} onClick={() => onOpenPlayerProfile(player.id)}><UserRound size={15} /><span>{player.username}</span></button>)}{friendSuggestions.length === 0 && players.length === 0 && <span>No matching friends or active players.</span>}</>}</div>}</div><div className="directory-tabs"><button className={filter === 'all' ? 'active' : ''} onClick={() => setDirectoryFilter('all')}>All</button><button className={filter === 'clan' ? 'active' : ''} onClick={() => setDirectoryFilter('clan')}><Crown size={15} /> /CN Clans</button><button className={filter === 'team' ? 'active' : ''} onClick={() => setDirectoryFilter('team')}><Users size={15} /> /TM Teams</button></div></div>
    <section className="directory-list">{loading ? <div className="directory-empty"><Loader2 className="spin" size={28} /><p>Loading player-created groups…</p></div> : visibleGroups.length === 0 ? <div className="directory-empty"><Users size={30} /><p>No {filter === 'clan' ? 'clans' : filter === 'team' ? 'teams' : 'groups'} match that search.</p></div> : visibleGroups.map((group, index) => <article className={`directory-card ${group.type}`} key={`${group.type}-${group.id}`}><div className="directory-card-emblem"><Crown size={32} /><b>{group.type === 'clan' ? '/CN' : '/TM'}</b></div><div className="directory-card-main"><div className="directory-card-title"><h2>{group.name} <span>{group.type === 'clan' ? '/CN' : '/TM'}</span></h2><em>ACTIVE</em></div><p>{group.code ?? group.tag ?? 'PLAYER GROUP'} <i>•</i> REGION: GLOBAL <i>•</i> COMPETITIVE</p><strong><Users size={15} /> {Number(group.members ?? 0)} MEMBERS <small>• ACTIVE PLAYER GROUP</small></strong><div className="directory-progress"><i style={{ width: `${Math.min(100, Math.max(18, Number(group.members ?? 0) * 8))}%` }} /></div></div><button className="directory-view" onClick={() => onViewGroup(group.type, group.id)}>VIEW {group.type === 'clan' ? 'CLAN' : 'TEAM'} <ArrowLeft size={17} /></button></article>)}</section>
    <footer className="directory-footer"><span><span className="directory-pulse" /> PLAYER GROUPS ONLY</span><small>SECURE COMMUNITY DIRECTORY</small><button onClick={filter === 'team' ? onOpenTeam : onOpenClan}>MANAGE MY {filter === 'team' ? 'TEAM' : 'CLAN'}</button></footer>
  </main>;
}
