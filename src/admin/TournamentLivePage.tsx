import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Crown, Expand, GitBranch, Image as ImageIcon, LockKeyhole, Radio, RefreshCw, ShieldCheck, Search, Trophy, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { AdminTournament } from './types';

type Match = { id: string; round: number; position: number; participant_one: string | null; participant_two: string | null; winner: string | null; status: string };
type Proof = { id: string; tournament_id: string; match_id: string | null; image_url: string; status: 'pending' | 'match' | 'mismatch'; created_at: string };
type Recipient = { id: string; name: string; type: 'player' | 'team' | 'clan' };
type Allocation = { place: 1 | 2 | 3; amount: number; recipient: Recipient | null };
type PrizeAllocationRow = { place: number; destination_type: string; destination_id: string; recipient_name: string; status: string };
type VerifyState = { status: 'idle' | 'checking' | 'confirmed' | 'error'; message: string; recipient: Recipient | null };

const ROUND_LABELS: Record<number, string> = { 1: 'ROUND OF 16', 2: 'QUARTERFINALS', 3: 'SEMIFINALS', 4: 'FINALS' };
const roundLabel = (round: number, totalRounds: number): string => {
  if (totalRounds <= 4 && ROUND_LABELS[round]) return ROUND_LABELS[round];
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return 'FINALS';
  if (fromEnd === 1) return 'SEMIFINALS';
  if (fromEnd === 2) return 'QUARTERFINALS';
  const teamsInRound = Math.pow(2, fromEnd);
  return `ROUND OF ${teamsInRound}`;
};

const isBracketless = (mode: string) => /battle.?royale|\bbr\b|free.?for.?all|\bffa\b/i.test(mode);

const TOURNAMENT_FIELDS = 'id, title, mode, starts, players, image_url, featured, is_live, sort_order, entry_fee, prize_first, prize_second, prize_third, tournament_type, team_count, created_by';

export default function TournamentLivePage({ canDisburse = false, viewerRole = 'owner' }: { canDisburse?: boolean; viewerRole?: 'owner' | 'sub_admin' }) {
  const [liveTournaments, setLiveTournaments] = useState<AdminTournament[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [selected, setSelected] = useState<{ match: Match; team: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [disbursed, setDisbursed] = useState(false);
  const [idInputs, setIdInputs] = useState<Record<number, string>>({});
  const [verifyStates, setVerifyStates] = useState<Record<number, VerifyState>>({});

  const tournament = useMemo(() => liveTournaments.find((t) => t.id === activeId) ?? null, [liveTournaments, activeId]);
  const liveTournamentsRef = useRef<AdminTournament[]>([]);
  liveTournamentsRef.current = liveTournaments;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  const loadLiveTournaments = useCallback(async () => {
    let query = supabase.from('homepage_tournaments').select(TOURNAMENT_FIELDS).eq('is_live', true).order('sort_order');
    const result = await query;
    const rows = (result.data ?? []) as Array<Omit<AdminTournament, 'registered_count' | 'status'> & { created_by: string | null }>;
    let mapped: AdminTournament[] = rows.map((row) => ({ ...row, registered_count: 0, status: 'Live', entry_fee: Number(row.entry_fee), prize_first: Number(row.prize_first), prize_second: Number(row.prize_second), prize_third: Number(row.prize_third), team_count: Number(row.team_count ?? 0) }));
    if (viewerRole === 'sub_admin') {
      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData.user?.id;
      if (currentUserId) {
        const adminResult = await supabase.from('app_profiles').select('role').eq('id', currentUserId).maybeSingle();
        const isAdmin = (adminResult.data as { role: string } | null)?.role;
        if (isAdmin !== 'owner' && isAdmin !== 'admin') {
          mapped = mapped.filter((t) => t.created_by === currentUserId || t.created_by === null || isAdmin === 'owner');
        }
      }
    }
    setLiveTournaments(mapped);
    setActiveId((current) => (current && mapped.some((t) => t.id === current) ? current : (mapped[0]?.id ?? null)));
    return mapped;
  }, []);

  const generateBracket = useCallback(async (tid: string): Promise<boolean> => {
    const result = await supabase.rpc('generate_tournament_bracket', { p_tournament_id: tid });
    if (result.error) { setError('The bracket could not be generated. Make sure there are at least 2 entrants.'); return false; }
    const data = result.data as { success: boolean; message: string; matches: number } | null;
    if (data && !data.success) { setError(data.message); return false; }
    if (data) setNotice(data.message === 'Bracket generated' ? 'Elimination bracket generated from real entrants.' : data.message);
    return true;
  }, []);

  const loadDetail = useCallback(async (tid: string, silent = false) => {
    const [matchesResult, proofsResult, allocationsResult] = await Promise.all([
      supabase.from('tournament_matches').select('id, round, position, participant_one, participant_two, winner, status').eq('tournament_id', tid).order('round').order('position'),
      supabase.from('tournament_screenshot_submissions').select('id, tournament_id, match_id, image_url, status, created_at').eq('tournament_id', tid).order('created_at', { ascending: false }),
      supabase.from('tournament_prize_allocations').select('place, destination_type, destination_id, recipient_name, status').eq('tournament_id', tid),
    ]);
    let currentMatches = (matchesResult.data ?? []) as Match[];
    if (!silent && currentMatches.length === 0) {
      const t = liveTournamentsRef.current.find((item) => item.id === tid);
      if (t && !isBracketless(t.mode)) {
        const ok = await generateBracket(tid);
        if (ok) {
          const rematch = await supabase.from('tournament_matches').select('id, round, position, participant_one, participant_two, winner, status').eq('tournament_id', tid).order('round').order('position');
          currentMatches = (rematch.data ?? []) as Match[];
        }
      }
    }
    setMatches(currentMatches);
    if (!proofsResult.error) setProofs((proofsResult.data ?? []) as Proof[]);
    const paidRows = (allocationsResult.data ?? []) as PrizeAllocationRow[];
    const hasPaid = paidRows.some((row) => row.status === 'paid');
    setDisbursed(hasPaid);
    if (hasPaid && !silent) {
      setAllocations((current) => current.map((item) => {
        const row = paidRows.find((r) => r.place === item.place);
        if (!row) return item;
        return { ...item, recipient: { id: row.destination_id, name: row.recipient_name, type: row.destination_type as Recipient['type'] } };
      }));
    }
  }, [generateBracket]);

  const initAllocations = useCallback((tid: string) => {
    const t = liveTournamentsRef.current.find((item) => item.id === tid);
    const first = t ? Number(t.prize_first) : 0;
    const second = t ? Number(t.prize_second) : 0;
    const third = t ? Number(t.prize_third) : 0;
    const next: Allocation[] = [];
    if (first > 0) next.push({ place: 1, amount: first, recipient: null });
    if (second > 0) next.push({ place: 2, amount: second, recipient: null });
    if (third > 0) next.push({ place: 3, amount: third, recipient: null });
    setAllocations(next);
    setIdInputs({});
    setVerifyStates({});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const mapped = await loadLiveTournaments();
    if (mapped.length === 0) { setLoading(false); return; }
    setLoading(false);
  }, [loadLiveTournaments, loadDetail, initAllocations]);

  useEffect(() => { void load(); }, [load]);

  const switchTournament = useCallback((tid: string) => {
    setActiveId(tid);
    setSelected(null);
    setError('');
  }, []);

  useEffect(() => {
    if (!activeId) return;
    void loadDetail(activeId);
    initAllocations(activeId);
  }, [activeId, loadDetail, initAllocations]);

  const loadDetailRef = useRef(loadDetail);
  loadDetailRef.current = loadDetail;

  useEffect(() => {
    if (!activeId) return undefined;
    const tid = activeId;
    const channel = supabase.channel(`tournament-live-${tid}`).on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_matches', filter: `tournament_id=eq.${tid}` }, () => { void loadDetailRef.current(tid, true); }).on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_screenshot_submissions', filter: `tournament_id=eq.${tid}` }, () => { void loadDetailRef.current(tid, true); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [activeId]);

  const totalRounds = useMemo(() => matches.length > 0 ? Math.max(...matches.map((m) => m.round)) : 0, [matches]);
  const grouped = useMemo(() => {
    if (totalRounds === 0) return [];
    return Array.from({ length: totalRounds }, (_, i) => ({ label: roundLabel(i + 1, totalRounds), matches: matches.filter((match) => match.round === i + 1) }));
  }, [matches, totalRounds]);

  const updateMatch = async (match: Match, selectedTeam: string, isWinner: boolean) => {
    const other = match.participant_one === selectedTeam ? match.participant_two : match.participant_one;
    const winner = isWinner ? selectedTeam : other;
    if (!winner) return;
    setSaving(true); setError('');
    const result = await supabase.rpc('set_tournament_match_result', { p_match_id: match.id, p_winner: winner });
    if (result.error) { setError('The bracket result could not be saved.'); setSaving(false); return; }
    const nextRound = matches.find((item) => item.round === match.round + 1 && item.position === Math.ceil(match.position / 2));
    if (nextRound) {
      const update = match.position % 2 === 1 ? { participant_one: winner } : { participant_two: winner };
      await supabase.from('tournament_matches').update(update).eq('id', nextRound.id);
    }
    setSelected(null); setSaving(false); setNotice(`${winner} advances from ${roundLabel(match.round, totalRounds)}.`);
    if (activeIdRef.current) await loadDetail(activeIdRef.current, true);
  };

  const review = async (proof: Proof, status: 'match' | 'mismatch') => {
    const result = await supabase.rpc('review_tournament_screenshot', { p_submission_id: proof.id, p_status: status, p_note: null });
    if (result.error) { setError('The screenshot review could not be saved.'); return; }
    setProofs((current) => current.map((item) => item.id === proof.id ? { ...item, status } : item));
  };

  const topFinalistNames = useMemo<Record<1 | 2 | 3, string[]>>(() => {
    const empty: Record<1 | 2 | 3, string[]> = { 1: [], 2: [], 3: [] };
    if (matches.length === 0) return empty;
    const maxRound = Math.max(...matches.map((m) => m.round));
    const finalMatches = matches.filter((m) => m.round === maxRound);
    const semiMatches = matches.filter((m) => m.round === maxRound - 1);
    const first: string[] = [];
    const second: string[] = [];
    const third: string[] = [];
    for (const m of finalMatches) {
      if (m.winner) {
        first.push(m.winner);
        const loser = m.participant_one === m.winner ? m.participant_two : m.participant_one;
        if (loser) second.push(loser);
      }
    }
    for (const m of semiMatches) {
      if (m.winner) {
        const loser = m.participant_one === m.winner ? m.participant_two : m.participant_one;
        if (loser) third.push(loser);
      }
    }
    if (first.length === 0 && second.length === 0) return empty;
    return { 1: first, 2: second, 3: third };
  }, [matches]);

  const verifyId = async (place: 1 | 2 | 3) => {
    const rawId = (idInputs[place] ?? '').trim();
    if (!rawId) return;
    const t = tournament;
    if (!t) return;
    const finalistNames = topFinalistNames[place];
    setVerifyStates((current) => ({ ...current, [place]: { status: 'checking', message: 'Looking up ID…', recipient: null } }));
    setAllocations((current) => current.map((item) => item.place === place ? { ...item, recipient: null } : item));

    try {
      let recipient: Recipient | null = null;

      if (t.tournament_type === 'solo') {
        const { data, error: lookupError } = await supabase.from('player_profiles').select('id, username, player_id').ilike('player_id', rawId).maybeSingle();
        if (lookupError || !data) {
          setVerifyStates((current) => ({ ...current, [place]: { status: 'error', message: `No player found with Player ID "${rawId}".`, recipient: null } }));
          return;
        }
        recipient = { id: data.id, name: data.username, type: 'player' };
      } else {
        const { data: teamData, error: teamErr } = await supabase.from('community_teams').select('id, name, team_code').ilike('team_code', rawId).maybeSingle();
        if (!teamErr && teamData) {
          recipient = { id: teamData.id, name: teamData.name, type: 'team' };
        } else {
          const { data: clanData, error: clanErr } = await supabase.from('community_clans').select('id, name, clan_code').ilike('clan_code', rawId).maybeSingle();
          if (!clanErr && clanData) {
            recipient = { id: clanData.id, name: clanData.name, type: 'clan' };
          }
        }
        if (!recipient) {
          setVerifyStates((current) => ({ ...current, [place]: { status: 'error', message: `No team or clan found with code "${rawId}".`, recipient: null } }));
          return;
        }
      }

      const expectedNames = finalistNames.map((n) => n.toLowerCase());
      if (finalistNames.length > 0 && !expectedNames.includes(recipient.name.toLowerCase())) {
        setVerifyStates((current) => ({ ...current, [place]: { status: 'error', message: `"${recipient!.name}" is not a top-3 finalist for ${place === 1 ? '1st' : place === 2 ? '2nd' : '3rd'} place. Finalists: ${finalistNames.join(', ')}.`, recipient: null } }));
        return;
      }

      setAllocations((current) => current.map((item) => item.place === place ? { ...item, recipient } : item));
      setVerifyStates((current) => ({ ...current, [place]: { status: 'confirmed', message: `Confirmed: ${recipient!.name} — ${recipient!.type.toUpperCase()} wallet`, recipient } }));
    } catch {
      setVerifyStates((current) => ({ ...current, [place]: { status: 'error', message: 'Lookup failed. Check the ID and try again.', recipient: null } }));
    }
  };

  const clearAllocation = (place: 1 | 2 | 3) => {
    setIdInputs((current) => { const next = { ...current }; delete next[place]; return next; });
    setVerifyStates((current) => { const next = { ...current }; delete next[place]; return next; });
    setAllocations((current) => current.map((item) => item.place === place ? { ...item, recipient: null } : item));
  };

  const disburse = async () => {
    if (!tournament || disbursed) return;
    if (allocations.some((item) => item.amount > 0 && !item.recipient)) { setError('Verify a valid ID for each prize position before disbursing.'); return; }
    setSaving(true); setError('');
    const result = await supabase.rpc('disburse_tournament_prizes', { p_tournament_id: tournament.id, p_allocations: allocations.map((item) => ({ place: item.place, amount: item.amount, destination_type: item.recipient?.type, destination_id: item.recipient?.id, recipient_name: item.recipient?.name })) });
    if (result.error) { setError('The prizes could not be disbursed. No payout was completed.'); setSaving(false); return; }
    setDisbursed(true);
    setSaving(false);
    setNotice('Prize allocation confirmed and disbursed. The tournament has ended.');
    const endResult = await supabase.from('homepage_tournaments').update({ is_live: false, is_finished: true }).eq('id', tournament.id).maybeSingle();
    if (endResult.error) { setError('Prizes were disbursed but the tournament could not be ended automatically. End it manually.'); return; }
    await loadLiveTournaments();
  };

  const regenerateBracket = async () => {
    if (!tournament || saving) return;
    setSaving(true); setError('');
    const ok = await generateBracket(tournament.id);
    setSaving(false);
    if (ok) { if (activeIdRef.current) await loadDetail(activeIdRef.current, true); }
  };

  const endLive = async (id: string, title: string) => {
    setSaving(true); setError('');
    const result = await supabase.from('homepage_tournaments').update({ is_live: false, is_finished: true }).eq('id', id).maybeSingle();
    setSaving(false);
    if (result.error) { setError(`${title} could not be ended.`); return; }
    setNotice(`${title} has been ended and saved. The live slot is now available for a new tournament.`);
    setSelected(null);
    await loadLiveTournaments();
  };

  const totalPot = useMemo(() => allocations.reduce((sum, item) => sum + item.amount, 0), [allocations]);

  const idPlaceholder = tournament?.tournament_type === 'solo' ? 'Enter Player ID (e.g. CM56766MC)' : 'Enter Team/Clan Code (e.g. B485515M)';

  if (loading) return <div className="tournament-live-loading">Loading the live tournament manager…</div>;
  if (liveTournaments.length === 0) return <div className="tournament-live-empty"><Trophy size={40} /><h2>No live tournament</h2><p>Use “Make Live” in Tournament Management to open a live control center. Up to ten tournaments can run at once.</p></div>;
  if (!activeId || !tournament) return <div className="tournament-live-page"><header className="tournament-live-list-header"><div><span><Radio size={15} /> LIVE TOURNAMENTS</span><h1>Choose a tournament to manage</h1><p>Only tournaments currently marked live appear here.</p></div><b>{liveTournaments.length} LIVE</b></header><div className="live-tournament-buttons">{liveTournaments.map((item) => <button key={item.id} className="live-tournament-button" onClick={() => switchTournament(item.id)}><span className="live-tournament-button-icon"><Radio size={20} /></span><span><strong>{item.title}</strong><small>{item.tournament_type === 'solo' ? 'Players' : 'Teams'} · {item.team_count || item.players}</small></span><ArrowLeft size={19} className="live-tournament-button-arrow" /></button>)}</div></div>;

  return <div className="tournament-live-page">
    <header className="tournament-live-header">
      <div className="live-brand"><div className="live-brand-mark"><Crown size={36} fill="currentColor" /></div><div><strong>MONARCH GAMING</strong><small>ADMIN TOURNAMENT MANAGER</small></div></div>
      <div className="live-event-title">
        <button className="live-details-back" onClick={() => { setActiveId(null); setSelected(null); }}><ArrowLeft size={14} /> All live tournaments</button>
        <span><Crown size={14} fill="currentColor" /> MONARCH CUP</span>
        {tournament && <h1>{tournament.title}</h1>}
        <div className="live-tab-row">{liveTournaments.map((t) => <button key={t.id} className={`live-tab ${t.id === activeId ? 'active' : ''}`} onClick={() => switchTournament(t.id)}><Radio size={13} /> {t.title} <i role="button" aria-label={`End ${t.title}`} onClick={(event) => { event.stopPropagation(); void endLive(t.id, t.title); }}><X size={12} /></i></button>)}</div>
      </div>
      <div className="live-event-meta">{tournament && <><span>{tournament.starts}</span><span>{tournament.team_count || tournament.players}</span><span>{tournament.tournament_type.toUpperCase()} • {isBracketless(tournament.mode) ? tournament.mode.toUpperCase() : 'SINGLE ELIMINATION'}</span></>}</div>
    </header>
    <div className="live-control-bar"><span><ShieldCheck size={20} /> ADMIN CONTROL CENTER</span><i>•</i><span><GitBranch size={19} /> {liveTournaments.length} OF 10 LIVE</span><span className="live-autosave"><RefreshCw size={18} /> AUTO-SAVE ON <b /></span></div>
    {error && <div className="tournament-live-error" role="alert">{error}<button onClick={() => setError('')}><X size={15} /></button></div>}
    <div className={`tournament-live-grid ${tournament && isBracketless(tournament.mode) ? 'no-bracket' : ''}`}>
      {tournament && isBracketless(tournament.mode) ? (
        <section className="live-bracket-panel bracketless-panel">
          <div className="live-panel-heading"><div><span>{tournament.mode.toUpperCase()} — NO ELIMINATION BRACKET</span><h2>Results determined by final standings</h2></div><Trophy size={19} /></div>
          <div className="bracketless-info">
            <Trophy size={32} />
            <h3>{tournament.mode} Mode</h3>
            <p>This tournament type does not use an elimination bracket. Winners are determined by final match standings and prize allocation below.</p>
          </div>
        </section>
      ) : (
      <section className="live-bracket-panel">
        <div className="live-panel-heading"><div><span>LIVE ELIMINATION BRACKET</span><h2>Round by round control</h2></div>{matches.length === 0 ? <button className="command-live-button" disabled={saving} onClick={() => void regenerateBracket()}>GENERATE BRACKET</button> : <Expand size={19} />}</div>
        <div className="live-bracket-grid">{grouped.map((group) => <div className="live-round" key={group.label}><h3>{group.label}</h3>{group.matches.length === 0 ? <div className="live-round-empty">Awaiting previous round</div> : group.matches.map((match) => <article className="live-match-card" key={match.id}>
          <small>MATCH {String(match.position).padStart(2, '0')} · {match.status.toUpperCase()}</small>
          {[match.participant_one, match.participant_two].map((team) => <button key={team ?? 'tbd'} className={`${team && match.winner === team ? 'advanced' : ''} ${team && match.winner && match.winner !== team ? 'eliminated' : ''}`} disabled={!team || Boolean(match.winner)} onClick={() => team && setSelected({ match, team })}><span>{team || 'TBD'}</span>{team && match.winner === team && <Check size={13} />}</button>)}
          {selected?.match.id === match.id && <div className="match-actions"><button disabled={saving} onClick={() => void updateMatch(match, selected.team, true)}>WINNER</button><button disabled={saving} onClick={() => void updateMatch(match, selected.team, false)}>LOSE</button></div>}
        </article>)}</div>)}</div>
        <div className="live-legend"><span><b className="green-dot" /> WINNER</span><span><b className="gray-dot" /> ELIMINATED</span><span>— — — TBD / PENDING</span></div>
      </section>
      )}
      <aside className="live-queue-panel">
        <div className="live-panel-heading"><div><span>SCREENSHOT VERIFICATION QUEUE</span><h2>Pending victory proof</h2></div><b className="pending-count">{proofs.filter((proof) => proof.status === 'pending').length} PENDING</b></div>
        <div className="proof-queue">{proofs.length === 0 ? <div className="queue-empty"><ImageIcon size={30} /><p>No screenshots submitted yet.</p></div> : proofs.map((proof) => <article className="proof-row" key={proof.id}><img src={proof.image_url} alt="Player victory proof" /><div><small>{new Date(proof.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {proof.status.toUpperCase()}</small><strong>{proof.status === 'pending' ? 'Awaiting admin review' : proof.status === 'match' ? 'Verified match' : 'Mismatch recorded'}</strong><div className="proof-actions"><button className={proof.status === 'match' ? 'active' : ''} onClick={() => void review(proof, 'match')}><Check size={13} /> MATCH</button><button className={proof.status === 'mismatch' ? 'danger active' : 'danger'} onClick={() => void review(proof, 'mismatch')}><X size={13} /> MISMATCH</button></div></div></article>)}</div>
      </aside>
    </div>
    {tournament && allocations.length > 0 && <section className="live-prizes">
      <div className="live-prizes-heading"><span><Trophy size={23} /> PRIZE ALLOCATION — {tournament.title}</span><b>TOTAL POT: R{totalPot.toLocaleString()}</b></div>
      <div className="live-prize-grid" style={allocations.length === 1 ? { gridTemplateColumns: '1fr', maxWidth: '340px', margin: '0 auto' } : undefined}>{allocations.map((allocation) => {
        const vs = verifyStates[allocation.place];
        const finalistNames = topFinalistNames[allocation.place];
        const showFinalists = finalistNames.length > 0 && !isBracketless(tournament?.mode ?? '');
        return <article className="live-prize-card" key={allocation.place}>
          <strong>{allocation.place === 1 ? '1ST' : allocation.place === 2 ? '2ND' : '3RD'}</strong>
          <em>R{allocation.amount.toLocaleString()}</em>
          <small>{Math.round((allocation.amount / Math.max(1, totalPot)) * 100)}% OF POT</small>
          {showFinalists && <div className="prize-finalist-names"><Trophy size={11} /> {finalistNames.join(' · ')}</div>}
          {disbursed && allocation.recipient ? (
            <div className="prize-confirmed-box"><Check size={15} /><span><b>{allocation.recipient.name}</b><small>{allocation.recipient.type.toUpperCase()} WALLET</small></span></div>
          ) : vs?.status === 'confirmed' && vs.recipient ? (
            <div className="prize-confirmed-box"><Check size={15} /><span><b>{vs.recipient.name}</b><small>{vs.recipient.type.toUpperCase()} WALLET</small></span><button className="prize-clear-btn" onClick={() => clearAllocation(allocation.place)}><X size={13} /></button></div>
          ) : (
            <div className="prize-id-input-group">
              <input className="prize-id-input" type="text" placeholder={idPlaceholder} value={idInputs[allocation.place] ?? ''} disabled={vs?.status === 'checking'} onChange={(e) => setIdInputs((current) => ({ ...current, [allocation.place]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') void verifyId(allocation.place); }} />
              <button className="prize-verify-btn" disabled={vs?.status === 'checking' || !(idInputs[allocation.place] ?? '').trim()} onClick={() => void verifyId(allocation.place)}><Search size={13} /> {vs?.status === 'checking' ? '…' : 'VERIFY'}</button>
            </div>
          )}
          {vs?.status === 'error' && <div className="prize-verify-error"><X size={12} /> {vs.message}</div>}
          {vs?.status === 'checking' && <div className="prize-verify-checking">{vs.message}</div>}
          {!vs && !disbursed && !allocation.recipient && <span className="prize-wallet-hint">Enter ID and verify to set wallet destination</span>}
        </article>;
      })}</div>
      {canDisburse && <div className="live-disburse-bar"><div><LockKeyhole size={22} /><span><b>CONFIRM PRIZE ALLOCATION</b><small>Funds will be sent to the verified wallets. This action is final.</small></span></div><button disabled={saving || disbursed} onClick={() => void disburse()}><LockKeyhole size={18} /> {disbursed ? 'DISBURSED' : saving ? 'PROCESSING…' : 'CONFIRM & DISBURSE'}</button></div>}
    </section>}
    {notice && <div className="tournament-live-notice" role="status">{notice}</div>}
  </div>;
}
