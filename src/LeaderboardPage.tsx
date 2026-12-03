import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Crown, Loader2, Medal, Shield, Swords, Trophy, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import './leaderboard.css';

type PlayerRow = { id: string; username: string; matches: number; wins: number; kd_ratio: number; level: number; tier: string };
type GroupRow = { id: string; name: string; members: number; owner_id: string; created_at: string; tag?: string | null; game_focus?: string | null };
type RankedPlayer = PlayerRow & { score: number };
type RankedGroup = GroupRow & { score: number; kind: 'CLAN' | 'TEAM' };
type Props = { onBack: () => void; onOpenProfile: (playerId: string) => void };

const rankScore = (player: PlayerRow) => Math.round(player.wins * 100 + player.matches * 10 + player.level * 25 + Number(player.kd_ratio) * 100);

function RankBadge({ rank }: { rank: number }) {
  return <span className={`leaderboard-rank rank-${rank}`}>{rank <= 3 ? <Medal size={15} /> : null}{String(rank).padStart(2, '0')}</span>;
}

function GroupSection({ title, icon: Icon, rows, emptyText }: { title: string; icon: typeof Crown; rows: RankedGroup[]; emptyText: string }) {
  return <section className="leaderboard-panel"><header className="leaderboard-panel-header"><div className="leaderboard-panel-icon"><Icon size={25} /></div><div><span>LIVE RANKINGS</span><h2>{title}</h2></div><b>{rows.length} {title.toUpperCase()}</b></header><div className="leaderboard-table-head"><span>RANK</span><span>NAME</span><span>MEMBERS</span><span>SCORE</span></div>{rows.length === 0 ? <div className="leaderboard-empty"><Users size={24} /><p>{emptyText}</p></div> : <div className="leaderboard-rows">{rows.map((row, index) => <article className="leaderboard-row" key={row.id}><RankBadge rank={index + 1} /><div className="leaderboard-name"><strong>{row.name}</strong><small>{row.tag ?? row.game_focus ?? 'PLAYER CREATED'} <i>•</i> ACTIVE</small></div><b className="leaderboard-stat">{Number(row.members).toLocaleString()}</b><strong className="leaderboard-score">{row.score.toLocaleString()}</strong></article>)}</div>}</section>;
}

function PlayerSection({ rows, onOpenProfile }: { rows: RankedPlayer[]; onOpenProfile: (playerId: string) => void }) {
  return <section className="leaderboard-panel"><header className="leaderboard-panel-header"><div className="leaderboard-panel-icon"><Shield size={25} /></div><div><span>LIVE RANKINGS</span><h2>Players</h2></div><b>{rows.length} ACTIVE PLAYERS</b></header><div className="leaderboard-table-head"><span>RANK</span><span>PLAYER</span><span>WINS</span><span>SCORE</span></div>{rows.length === 0 ? <div className="leaderboard-empty"><Shield size={24} /><p>No active player accounts yet.</p></div> : <div className="leaderboard-rows">{rows.map((row, index) => <article className="leaderboard-row player-row" key={row.id}><RankBadge rank={index + 1} /><button className="leaderboard-name leaderboard-player-button" onClick={() => onOpenProfile(row.id)}><strong>{row.username}</strong><small>{row.tier || 'ACTIVE PLAYER'} <i>•</i> W {row.wins} <i>•</i> M {row.matches} <i>•</i> K/D {Number(row.kd_ratio).toFixed(2)} <i>•</i> LVL {row.level}</small></button><b className="leaderboard-stat">{row.wins.toLocaleString()}</b><strong className="leaderboard-score">{row.score.toLocaleString()}</strong></article>)}</div>}<footer className="leaderboard-panel-footer"><span><Swords size={13} /> KEY STATS</span><small>Wins • Matches • K/D • Level</small></footer></section>;
}

export default function LeaderboardPage({ onBack, onOpenProfile }: Props) {
  const [players, setPlayers] = useState<RankedPlayer[]>([]);
  const [clans, setClans] = useState<RankedGroup[]>([]);
  const [teams, setTeams] = useState<RankedGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      const [profilesResult, activeAccountsResult, clansResult, teamsResult] = await Promise.all([
        supabase.from('player_profiles_public').select('id, username, matches, wins, kd_ratio, level, tier').order('wins', { ascending: false }),
        supabase.from('app_profiles').select('id').eq('status', 'active'),
        supabase.from('community_clans').select('id, name, members, owner_id, created_at, tag').not('owner_id', 'is', null).order('members', { ascending: false }),
        supabase.from('community_teams').select('id, name, members, owner_id, created_at, game_focus').not('owner_id', 'is', null).order('members', { ascending: false }),
      ]);
      if (profilesResult.error || activeAccountsResult.error || clansResult.error || teamsResult.error) { setError('The live leaderboard could not be loaded.'); setLoading(false); return; }
      const activeIds = new Set((activeAccountsResult.data ?? []).map((row) => row.id));
      const rankedPlayers = ((profilesResult.data ?? []) as PlayerRow[]).filter((row) => activeIds.has(row.id) && row.username.trim()).map((row) => ({ ...row, score: rankScore(row) })).sort((a, b) => b.score - a.score);
      const mapGroups = (rows: unknown[], kind: 'CLAN' | 'TEAM') => rows.map((row) => ({ ...(row as GroupRow), score: Number((row as GroupRow).members ?? 0), kind })).sort((a, b) => b.score - a.score);
      setPlayers(rankedPlayers); setClans(mapGroups(clansResult.data ?? [], 'CLAN')); setTeams(mapGroups(teamsResult.data ?? [], 'TEAM')); setLoading(false);
    };
    void load();
  }, []);

  const totalEntries = useMemo(() => players.length + clans.length + teams.length, [players.length, clans.length, teams.length]);

  return <main className="leaderboard-page"><div className="leaderboard-grid-glow" /><header className="leaderboard-header"><button className="leaderboard-back" onClick={onBack} aria-label="Back to home"><ArrowLeft size={20} /></button><div className="leaderboard-brand"><Crown size={30} /><div><strong>MONARCH GAMING</strong><small>COMPETITIVE NETWORK</small></div></div><div className="leaderboard-live"><i /> LIVE DATA</div></header><section className="leaderboard-hero"><p>SEASON RANKINGS <span>//</span> ACTIVE NETWORK</p><h1>ESPORTS LEADERBOARD</h1><div className="leaderboard-hero-line"><span>REAL PLAYERS <b>{totalEntries.toLocaleString()}</b></span><span>DATA STREAM <b>SECURE</b></span><span>STATUS <b>ONLINE</b></span></div></section>{loading ? <div className="leaderboard-loading"><Loader2 size={25} className="leaderboard-spin" /> Loading live rankings…</div> : error ? <div className="leaderboard-error">{error}</div> : <div className="leaderboard-sections"><GroupSection title="Clans" icon={Crown} rows={clans} emptyText="No player-created clans yet." /><GroupSection title="Teams" icon={Users} rows={teams} emptyText="No player-created teams yet." /><PlayerSection rows={players} onOpenProfile={onOpenProfile} /></div>}<footer className="leaderboard-footer"><Trophy size={15} /> RANKINGS UPDATE FROM LIVE PLAYER ACTIVITY</footer></main>;
}
