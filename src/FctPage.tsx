import { useEffect, useState } from 'react';
import { ArrowLeft, Crown, Loader2, Search, Shield, Users, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type FctPageProps = { onBack: () => void; onOpenProfile: (playerId: string) => void; onViewGroup: (type: 'clan' | 'team', id: string) => void };
type Player = { id: string; username: string; tier: string | null; avatar_url: string | null };
type Group = { id: string; name: string; members: number; tag: string | null; type: 'clan' | 'team' };

export default function FctPage({ onBack, onOpenProfile, onViewGroup }: FctPageProps) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const [playersResult, clansResult, teamsResult] = await Promise.all([
        supabase.from('player_profiles_public').select('id, username, tier, avatar_url').order('username').limit(200),
        supabase.from('community_clans').select('id, name, members, tag').not('owner_id', 'is', null).order('created_at', { ascending: false }).limit(30),
        supabase.from('community_teams').select('id, name, members, tag').not('owner_id', 'is', null).order('created_at', { ascending: false }).limit(30),
      ]);
      setPlayers((playersResult.data ?? []) as Player[]);
      setGroups([
        ...((clansResult.data ?? []) as Array<Omit<Group, 'type'>>).map((group) => ({ ...group, type: 'clan' as const })),
        ...((teamsResult.data ?? []) as Array<Omit<Group, 'type'>>).map((group) => ({ ...group, type: 'team' as const })),
      ]);
      setLoading(false);
    };
    void load();
    const channel = supabase.channel('fct-live-directory')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_profiles' }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_clans' }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_teams' }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const normalizedQuery = query.trim().toLowerCase();
  const visiblePlayers = players.filter((player) => !normalizedQuery || player.username.toLowerCase().includes(normalizedQuery));
  const visibleGroups = groups.filter((group) => !normalizedQuery || `${group.name} ${group.tag ?? ''}`.toLowerCase().includes(normalizedQuery));

  return <main className="directory-page fct-page">
    <header className="directory-header"><button onClick={onBack} aria-label="Back"><ArrowLeft size={21} /></button><div className="directory-brand"><Crown size={28} /><div><strong>FCT</strong><small>FIND COMMUNITY TOGETHER</small></div></div><Shield size={26} /></header>
    <section className="directory-hero"><div><p className="directory-kicker">LIVE COMMUNITY NETWORK</p><h1>Find Players, Clans & Teams</h1><p>Browse real players and groups, then open a profile or join a community.</p></div></section>
    <div className="directory-toolbar"><label className="directory-search-wrap"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search players, clans, or teams" aria-label="Search players, clans, or teams" /></label></div>
    {loading ? <div className="directory-empty"><Loader2 className="spin" size={28} /><p>Loading the live community…</p></div> : <>
      <section className="fct-section"><header><h2><UserRound size={19} /> Players</h2><span>{visiblePlayers.length}</span></header><div className="fct-player-grid">{visiblePlayers.map((player) => <button className="fct-player-card" key={player.id} onClick={() => onOpenProfile(player.id)}><span className="fct-player-avatar">{player.avatar_url ? <img src={player.avatar_url} alt="" /> : <UserRound size={22} />}</span><span><strong>{player.username}</strong><small>{player.tier ?? 'Player'}</small></span><ArrowLeft size={17} /></button>)}</div>{visiblePlayers.length === 0 && <p className="fct-empty">No players match that search.</p>}</section>
      <section className="fct-section"><header><h2><Users size={19} /> Teams & Clans</h2><span>{visibleGroups.length}</span></header><div className="fct-group-grid">{visibleGroups.map((group) => <button className={`fct-group-card ${group.type}`} key={`${group.type}-${group.id}`} onClick={() => onViewGroup(group.type, group.id)}><span className="fct-group-icon">{group.type === 'clan' ? <Crown size={22} /> : <Users size={22} />}</span><span><strong>{group.name}</strong><small>{group.type === 'clan' ? 'Clan' : 'Team'} · {Number(group.members ?? 0)} members</small></span><ArrowLeft size={17} /></button>)}</div>{visibleGroups.length === 0 && <p className="fct-empty">No groups match that search.</p>}</section>
    </>}
  </main>;
}
