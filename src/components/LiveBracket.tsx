import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Radio, Swords, Trophy } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Match = { id: string; round: number; position: number; participant_one: string | null; participant_two: string | null; winner: string | null; status: string };
type Tournament = { id: string; title: string; mode: string; tournament_type: string; is_finished: boolean };

type LiveBracketProps = {
  tournamentId: string;
  /** When provided, the component reads this tournament's mode/type to decide bracketless + entrant label. When omitted, it fetches the tournament itself. */
  tournament?: Tournament | null;
  variant?: 'arena' | 'live';
};

const isBracketless = (mode: string) => /battle.?royale|\bbr\b|free.?for.?all|\bffa\b/i.test(mode);

const roundLabel = (round: number, totalRounds: number): string => {
  if (totalRounds <= 4) {
    const labels: Record<number, string> = { 1: 'ROUND OF 16', 2: 'QUARTERFINALS', 3: 'SEMIFINALS', 4: 'FINALS' };
    if (labels[round]) {
      if (totalRounds === 2 && round === 1) return 'SEMIFINALS';
      if (totalRounds === 3 && round === 1) return 'QUARTERFINALS';
      if (totalRounds === 4 && round === 1) return 'ROUND OF 16';
      return labels[round];
    }
  }
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return 'FINALS';
  if (fromEnd === 1) return 'SEMIFINALS';
  if (fromEnd === 2) return 'QUARTERFINALS';
  const teamsInRound = Math.pow(2, fromEnd);
  return `ROUND OF ${teamsInRound}`;
};

export default function LiveBracket({ tournamentId, tournament, variant = 'live' }: LiveBracketProps) {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<Tournament | null>(tournament ?? null);
  const [registered, setRegistered] = useState(0);
  const loadRef = useRef<() => Promise<void>>(async () => {});

  const load = useCallback(async () => {
    const [mRes, tRes, countRes] = await Promise.all([
      supabase.from('tournament_matches').select('id, round, position, participant_one, participant_two, winner, status').eq('tournament_id', tournamentId).order('round').order('position'),
      tournament ? Promise.resolve({ data: tournament, error: null }) : supabase.from('homepage_tournaments').select('id, title, mode, tournament_type, is_finished').eq('id', tournamentId).maybeSingle(),
      supabase.rpc('tournament_registration_counts'),
    ]);
    if (!mRes.error) setMatches((mRes.data ?? []) as Match[]);
    if (tRes.data) setMeta(tRes.data as Tournament);
    if (countRes.data) {
      const row = (countRes.data as Array<{ tournament_id: string; registered_count: number | string }>).find((c) => c.tournament_id === tournamentId);
      if (row) setRegistered(Number(row.registered_count));
    }
    setLoading(false);
  }, [tournamentId, tournament]);

  loadRef.current = load;

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const channel = supabase.channel(`live-bracket-${variant}-${tournamentId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_matches', filter: `tournament_id=eq.${tournamentId}` }, () => { void loadRef.current(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tournamentId, variant]);

  const totalRounds = useMemo(() => matches.length > 0 ? Math.max(...matches.map((m) => m.round)) : 0, [matches]);
  const grouped = useMemo(() => {
    if (totalRounds === 0) return [];
    return Array.from({ length: totalRounds }, (_, i) => ({ label: roundLabel(i + 1, totalRounds), matches: matches.filter((match) => match.round === i + 1).sort((a, b) => a.position - b.position) }));
  }, [matches, totalRounds]);

  const liveCount = matches.filter((m) => m.status === 'live' || m.status === 'in_progress').length;
  const completedCount = matches.filter((m) => m.status === 'completed').length;
  const bracketless = meta ? isBracketless(meta.mode) : false;
  const champion = useMemo(() => {
    if (totalRounds === 0) return null;
    const finalMatches = matches.filter((m) => m.round === totalRounds);
    const decided = finalMatches.find((m) => m.winner && m.status === 'completed');
    return decided?.winner ?? null;
  }, [matches, totalRounds]);

  if (loading) {
    return <div className={`live-bracket live-bracket-${variant}`}><div className="live-bracket-loading"><Swords size={22} /> Loading live bracket…</div></div>;
  }

  if (bracketless) {
    return <section className={`live-bracket live-bracket-${variant}`}>
      <div className="live-bracket-head"><div><span><Swords size={14} /> LIVE BRACKET</span><h2>{meta?.title ?? 'Tournament'}</h2></div></div>
      <div className="live-bracket-empty"><Trophy size={32} /><p>{meta?.mode ?? 'This mode'} uses final standings instead of an elimination bracket.</p></div>
    </section>;
  }

  if (registered < 4 && matches.length === 0) {
    return <section className={`live-bracket live-bracket-${variant}`}>
      <div className="live-bracket-head"><div><span><Swords size={14} /> LIVE BRACKET</span><h2>{meta?.title ?? 'Tournament'}</h2></div>{liveCount > 0 && <span className="bracket-live-badge"><i /> {liveCount} MATCH LIVE</span>}</div>
      <div className="live-bracket-empty"><Swords size={30} /><p>The elimination bracket appears once at least 4 {meta?.tournament_type === 'solo' ? 'players' : 'teams'} have entered. {registered} entered so far.</p></div>
    </section>;
  }

  return <section className={`live-bracket live-bracket-${variant}`}>
    <div className="live-bracket-head"><div><span><Swords size={14} /> LIVE ELIMINATION BRACKET</span><h2>{meta?.title ?? 'Tournament'}</h2></div><div className="live-bracket-meta">{liveCount > 0 ? <span className="bracket-live-badge"><i /> {liveCount} MATCH LIVE</span> : <span className="bracket-status-pill">{completedCount}/{matches.length} matches complete</span>}</div></div>

    {champion && <div className="live-bracket-champion"><Trophy size={20} /> CHAMPION <strong>{champion}</strong></div>}

    <div className="live-bracket-board">{grouped.length === 0 ? <div className="live-bracket-empty"><Swords size={26} /><p>The bracket is being prepared. Real participants appear here once pairing starts.</p></div> : grouped.map((group) => <div className={`live-bracket-round round-${group.label.toLowerCase().replace(/ /g, '-')}`} key={group.label}><header><h3>{group.label}</h3><small>{group.matches.length} MATCH{group.matches.length !== 1 ? 'ES' : ''}</small></header><div className="live-bracket-round-matches">{group.matches.map((match) => {
      const p1 = match.participant_one ?? 'TBD';
      const p2 = match.participant_two ?? 'TBD';
      const w1 = Boolean(match.winner && match.participant_one === match.winner);
      const w2 = Boolean(match.winner && match.participant_two === match.winner);
      const e1 = Boolean(match.winner && match.participant_one && match.winner !== match.participant_one);
      const e2 = Boolean(match.winner && match.participant_two && match.winner !== match.participant_two);
      const isLive = match.status === 'live' || match.status === 'in_progress';
      const isComplete = match.status === 'completed' || Boolean(match.winner);
      const statusLabel = isComplete ? 'COMPLETE' : isLive ? 'LIVE' : 'UP NEXT';
      return <article className={`live-bracket-match ${isLive ? 'is-live' : ''} ${isComplete ? 'is-complete' : ''}`} key={match.id}><header><b>M{String(match.position).padStart(2, '0')}</b><span>{isLive && <Radio size={10} />}{statusLabel}</span></header><div className={`live-bracket-team ${w1 ? 'winner' : ''} ${e1 ? 'eliminated' : ''}`}><Crown size={12} /><strong>{p1}</strong>{w1 && <Trophy size={11} />}</div><div className={`live-bracket-team ${w2 ? 'winner' : ''} ${e2 ? 'eliminated' : ''}`}><Crown size={12} /><strong>{p2}</strong>{w2 && <Trophy size={11} />}</div></article>;
    })}</div></div>)}</div>

    <div className="live-bracket-legend"><span><b className="winner-dot" /> ADVANCES</span><span><b className="eliminated-dot" /> ELIMINATED</span><span>— — — TBD / PENDING</span></div>
  </section>;
}
