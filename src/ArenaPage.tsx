import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { ArrowLeft, Clipboard, Crown, ImagePlus, Link2, Radio, Shield, Swords, Trophy, Upload, Users, Video, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import CountdownTimer from '@/components/CountdownTimer';
import TournamentRules from '@/components/TournamentRules';

type Match = { id: string; round: number; position: number; participant_one: string | null; participant_two: string | null; winner: string | null; status: string };
type Tournament = { id: string; title: string; mode: string; is_live: boolean; is_finished: boolean; tournament_type: string; team_count: number; starts_at: string | null };
type Stream = { id: string; label: string; url: string; participant: string | null };
type BracketPair = { bracket_letter: string; position: number; participant_one: string | null; participant_two: string | null; status: string; room_link: string };
type EntrantsResult = { success: boolean; tournament_type: string; entrant_count: number; entrants: string[]; pairs: BracketPair[] };

const bracketlessMode = (mode: string) => /battle.?royale|\bbr\b|free.?for.?all|\bffa\b/i.test(mode);

const roundLabel = (round: number, totalRounds: number) => {
  if (totalRounds <= 4) {
    if (totalRounds === 2 && round === 1) return 'SEMIFINALS';
    if (totalRounds === 3 && round === 1) return 'QUARTERFINALS';
    if (totalRounds === 4 && round === 1) return 'ROUND OF 16';
    const labels: Record<number, string> = { 2: 'QUARTERFINALS', 3: 'SEMIFINALS', 4: 'FINALS' };
    if (labels[round]) return labels[round];
  }
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return 'FINALS';
  if (fromEnd === 1) return 'SEMIFINALS';
  if (fromEnd === 2) return 'QUARTERFINALS';
  const teamsInRound = Math.pow(2, fromEnd);
  return `ROUND OF ${teamsInRound}`;
};

export type ArenaTeam = { id: string; name: string; clan: string };
type ArenaPageProps = { tournamentId?: string; tournamentName: string; teamId: string; teams: ArenaTeam[]; onLeave: () => void; onOpenProfile: () => void; onOpenRewards: () => void };

export default function ArenaPage({ tournamentId, tournamentName, onLeave, onOpenProfile, onOpenRewards }: ArenaPageProps) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [screens, setScreens] = useState<{ main: Stream | null; sides: Stream[] }>({ main: null, sides: [] });
  const [hasEntry, setHasEntry] = useState(false);
  const [entryChecked, setEntryChecked] = useState(false);
  const [proofName, setProofName] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [entrants, setEntrants] = useState<string[]>([]);
  const [pairs, setPairs] = useState<BracketPair[]>([]);
  const [entrantType, setEntrantType] = useState<string>('solo');

  const load = useCallback(async () => {
    if (!tournamentId) { setLoading(false); return; }
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user.id;
    const [tRes, matchesRes, mediaRes, entryRes, entrantsRes] = await Promise.all([
      supabase.from('homepage_tournaments').select('id, title, mode, is_live, is_finished, tournament_type, team_count, starts_at').eq('id', tournamentId).maybeSingle(),
      supabase.from('tournament_matches').select('id, round, position, participant_one, participant_two, winner, status').eq('tournament_id', tournamentId).order('round').order('position'),
      supabase.from('tournament_media').select('video_url').eq('tournament_id', tournamentId).maybeSingle(),
      userId ? supabase.from('player_tournament_entries').select('id').eq('tournament_id', tournamentId).eq('user_id', userId).maybeSingle() : Promise.resolve({ data: null, error: null as null }),
      supabase.rpc('get_tournament_entrants_and_pairs', { p_tournament_id: tournamentId }),
    ]);
    if (tRes.data) setTournament(tRes.data as Tournament);
    if (!matchesRes.error) setMatches((matchesRes.data ?? []) as Match[]);
    setStreamUrl(mediaRes.data?.video_url ?? null);
    setScreens({ main: null, sides: [] });
    setHasEntry(Boolean(entryRes.data));
    setEntryChecked(true);
    const eData = entrantsRes.data as EntrantsResult | null;
    if (eData?.success) {
      setEntrants(eData.entrants ?? []);
      setPairs(eData.pairs ?? []);
      setEntrantType(eData.tournament_type ?? 'solo');
    }
    setLoading(false);
  }, [tournamentId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!tournamentId) return undefined;
    const channel = supabase.channel(`arena-${tournamentId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'tournament_matches', filter: `tournament_id=eq.${tournamentId}` }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [tournamentId, load]);

  const grouped = useMemo(() => {
    const maxRound = matches.length ? Math.max(...matches.map((m) => m.round)) : 0;
    return Array.from({ length: maxRound }, (_, i) => ({ label: roundLabel(i + 1, maxRound), matches: matches.filter((m) => m.round === i + 1) }));
  }, [matches]);

  const currentMatch = useMemo(() => matches.find((match) => match.status === 'in_progress' || match.status === 'live') ?? matches.find((match) => match.status === 'pending' && match.participant_one && match.participant_two) ?? null, [matches]);

  useEffect(() => {
    if (!streamUrl) { setScreens({ main: null, sides: [] }); return; }
    const participants = [currentMatch?.participant_one, currentMatch?.participant_two].filter((name): name is string => Boolean(name));
    const feed: Stream = { id: 'tournament-feed', label: currentMatch ? `LIVE MATCH • ${roundLabel(currentMatch.round, Math.max(...matches.map((m) => m.round)))}` : 'TOURNAMENT FEED', url: streamUrl, participant: null };
    const sides: Stream[] = participants.map((participant, index) => ({ id: `cam-${index}`, label: `TEAM CAM • ${participant}`, url: streamUrl, participant }));
    setScreens({ main: feed, sides });
  }, [streamUrl, currentMatch]);

  const swapStream = (sideId: string) => {
    setScreens((current) => {
      const side = current.sides.find((item) => item.id === sideId);
      if (!side || !current.main) return current;
      const newSides = current.sides.map((item) => item.id === sideId ? { ...current.main, id: item.id } : item);
      return { main: { ...side, id: current.main.id }, sides: newSides };
    });
  };

  const liveCount = matches.filter((m) => m.status === 'live').length;

  const copyRoom = async () => {
    const code = `MG-${(tournamentId ?? '').slice(0, 6).toUpperCase()}`;
    try { await navigator.clipboard.writeText(code); setNotice(`Room code ${code} copied.`); } catch { setNotice(`Room code: ${code}`); }
    window.setTimeout(() => setNotice(''), 2200);
  };

  const copyLink = async (link: string, letter: string) => {
    try { await navigator.clipboard.writeText(link); setNotice(`Bracket ${letter} room link copied.`); } catch { setNotice(`Room link: ${link}`); }
    window.setTimeout(() => setNotice(''), 2200);
  };

  const handleProof = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!tournamentId) { setNotice('Join a tournament before uploading proof.'); return; }
    if (file.size > 8 * 1024 * 1024) { setNotice('Screenshots must be smaller than 8 MB.'); return; }
    const session = await supabase.auth.getSession();
    if (!session.data.session) { setNotice('Please sign in before uploading proof.'); return; }
    setProofName(file.name);
    const path = `tournament-proofs/${session.data.session.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
    const upload = await supabase.storage.from('community-media').upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) { setNotice('The screenshot could not be uploaded.'); return; }
    const publicUrl = supabase.storage.from('community-media').getPublicUrl(path).data.publicUrl;
    const submission = await supabase.from('tournament_screenshot_submissions').insert({ tournament_id: tournamentId, image_url: publicUrl });
    setNotice(submission.error ? 'The screenshot could not be submitted.' : 'Victory screenshot sent for admin review.');
    window.setTimeout(() => setNotice(''), 2600);
  };

  if (loading) return <main className="arena-stage live-arena-page"><div className="command-loading">Loading arena…</div></main>;

  const tournamentClosed = tournament?.is_finished;
  const showNoEntry = entryChecked && !hasEntry && !tournamentClosed;
  const entrantLabel = entrantType === 'solo' ? 'Players' : 'Teams';
  const pairedPairs = pairs.filter((p) => p.participant_one && p.participant_two);

  return <main className="arena-stage live-arena-page">
    <header className="arena-header"><button onClick={onLeave} aria-label="Leave arena"><ArrowLeft size={21} /></button><div><span>MONARCH GAMING ARENA</span><h1>{(tournament?.title ?? tournamentName).toUpperCase()}</h1></div><div className="arena-header-actions"><button onClick={onOpenProfile} className="arena-avatar" aria-label="Open profile"><Crown size={20} fill="currentColor" /></button></div></header>
    <div className="arena-body live-arena-body"><div className="arena-title-lockup"><Crown size={36} fill="currentColor" /><div><h2>MONARCH GAMING ARENA</h2><p>{tournament?.is_live ? 'LIVE TOURNAMENT IN PROGRESS' : 'TRACK EVERY ROUND. WATCH THE CROWN CHANGE HANDS.'}</p></div></div>
      {tournament && <div className="arena-countdown-bar"><CountdownTimer startsAt={tournament.starts_at} isLive={tournament.is_live} variant="arena" /></div>}

      {tournamentClosed && <div className="arena-toast" role="status">This tournament has finished and the Arena is closed.</div>}
      {tournament && bracketlessMode(tournament.mode) && <div className="arena-toast" role="status">{tournament.mode} uses final standings instead of an elimination bracket.</div>}
      {showNoEntry && <div className="arena-toast" role="status">You have not entered this tournament. Use the tournament card on the home screen to join.</div>}

      {!tournament || !bracketlessMode(tournament.mode) ? <section className="arena-panel visual-bracket-panel"><div className="arena-panel-title"><div><span>LIVE TOURNAMENT BRACKET</span><h2>Elimination rounds</h2></div>{liveCount > 0 && <span className="bracket-live-badge"><i /> {liveCount} MATCH LIVE</span>}</div>
        {(() => { const champ = grouped.length > 0 ? (() => { const finals = matches.filter((m) => m.round === grouped.length); const decided = finals.find((m) => m.winner && m.status === 'completed'); return decided?.winner ?? null; })() : null; return champ && <div className="live-bracket-champion"><Trophy size={20} /> CHAMPION <strong>{champ}</strong></div>; })()}
        {entrants.length < 4 && grouped.length === 0 ? <div className="live-round-empty">The elimination bracket appears once at least 4 {entrantType === 'solo' ? 'players' : 'teams'} have entered. {entrants.length} entered so far.</div> :
        <div className="bracket-board">{grouped.length === 0 ? <div className="live-round-empty">No bracket matches yet. Pairing happens automatically once enough {entrantLabel.toLowerCase()} have entered.</div> : grouped.map((group) => <div className={`bracket-round round-${group.label.toLowerCase().replace(/ /g, '-')}`} key={group.label}><header><h3>{group.label}</h3><small>{group.matches.length} MATCHES</small></header><div className="bracket-round-matches">{group.matches.map((match) => {
          const p1 = match.participant_one ?? 'TBD';
          const p2 = match.participant_two ?? 'TBD';
          const w1 = match.winner && match.participant_one === match.winner;
          const w2 = match.winner && match.participant_two === match.winner;
          const e1 = Boolean(match.winner && match.participant_one && match.winner !== match.participant_one);
          const e2 = Boolean(match.winner && match.participant_two && match.winner !== match.participant_two);
          const status = match.status === 'completed' ? 'COMPLETE' : match.status === 'live' ? 'LIVE' : 'UP NEXT';
          return <article className={`live-match ${status.toLowerCase().replace(' ', '-')}`} key={match.id}><header><b>MATCH {String(match.position).padStart(2, '0')}</b><span>{status === 'LIVE' && <Radio size={11} />}{status}</span></header><div className={`match-team ${w1 ? 'winner' : ''} ${e1 ? 'eliminated' : ''}`}><Crown size={13} /><strong>{p1}</strong></div><div className={`match-team ${w2 ? 'winner' : ''} ${e2 ? 'eliminated' : ''}`}><Crown size={13} /><strong>{p2}</strong></div></article>;
        })}</div></div>)}</div>}
      </section> : null}

      {screens.main && <section className="arena-panel spectator-stream-panel"><div className="arena-panel-title"><div><span><Video size={14} /> LIVE SPECTATOR FEED</span><h2>{screens.main.label}</h2></div><span className="bracket-live-badge"><i /> LIVE</span></div><div className="spectator-stream-layout"><div className="spectator-main-screen"><video key={screens.main.id} src={screens.main.url} controls autoPlay muted playsInline /></div><div className="spectator-side-screens">{screens.sides.map((stream) => <button className="spectator-side-screen" key={stream.id} onDoubleClick={() => swapStream(stream.id)} title="Double-tap to swap with the main screen"><video key={stream.id + stream.url} src={stream.url} muted playsInline /><span className="spectator-cam-label">{stream.label}</span></button>)}{screens.sides.length === 0 && <div className="spectator-no-cams">No team camera feeds available.</div>}</div></div><small className="spectator-help">Double-tap a team cam to swap it with the main view.</small></section>}

      <div className="arena-support-grid">
        <section className="arena-panel empty-rooms-panel">
          <div className="arena-panel-title"><div><span>LIVE ROOMS</span><h2>{entrantLabel} in the arena</h2></div><Users size={20} /></div>

          <div className="arena-entrants-section">
            <div className="arena-entrants-header">
              <span><Swords size={14} /> {entrants.length} {entrantLabel.toLowerCase()} entered</span>
              <button className="arena-copy-room-code" onClick={copyRoom}><Clipboard size={13} /> Room code</button>
            </div>

            {entrants.length === 0 ? (
              <div className="arena-entrants-empty"><Users size={24} /><b>No {entrantLabel.toLowerCase()} yet</b><span>The list fills as {entrantLabel.toLowerCase()} enter this tournament.</span></div>
            ) : (
              <div className="arena-entrants-list">{entrants.map((name, index) => <div className="arena-entrant-chip" key={`${name}-${index}`}><Crown size={12} /> {name}</div>)}</div>
            )}

            <div className="arena-bracket-pairs">
              <div className="arena-bracket-pairs-title"><Swords size={16} /> Bracket Pairings</div>
              {pairedPairs.length === 0 ? (
                <div className="arena-pairs-empty"><Trophy size={22} /><span>Pairing happens automatically once {entrantType === 'solo' ? 'enough players' : 'enough teams'} have entered.</span></div>
              ) : (
                <div className="arena-pair-list">{pairs.map((pair) => {
                  const isBye = !pair.participant_one || !pair.participant_two;
                  const isComplete = pair.status === 'completed';
                  return <article className={`arena-pair-card ${isComplete ? 'complete' : ''} ${isBye ? 'bye' : ''}`} key={`bracket-${pair.bracket_letter}`}>
                    <div className="arena-pair-letter">{pair.bracket_letter}</div>
                    <div className="arena-pair-body">
                      <div className="arena-pair-vs">
                        <span className="arena-pair-name">{pair.participant_one ?? 'TBD'}</span>
                        <b>VS</b>
                        <span className="arena-pair-name">{pair.participant_two ?? 'BYE'}</span>
                      </div>
                      {isComplete && <span className="arena-pair-status complete">COMPLETE</span>}
                      {!isBye && !isComplete && <button className="arena-pair-link" onClick={() => window.open(pair.room_link, '_blank')}><Link2 size={13} /> Join Room</button>}
                      {isBye && !isComplete && <span className="arena-pair-status bye">BYE</span>}
                    </div>
                  </article>;
                })}</div>
              )}
            </div>

            <div className="arena-room-tabs">
              {(['A', 'B', 'C', 'D', 'E'] as const).map((letter) => {
                const match = pairs.find((pair) => pair.bracket_letter === letter);
                const link = match?.room_link ?? '';
                return <div className="arena-room-tab" key={letter}>
                  <strong>Room {letter}</strong>
                  <small>{link || 'Not set yet'}</small>
                  <button type="button" disabled={!link} onClick={() => window.open(link, '_blank')}><Link2 size={13} /> Join Room</button>
                </div>;
              })}
            </div>
          </div>
        </section>

        <aside className="empty-arena-side"><section className="arena-stage-visual"><div className="spotlight one" /><div className="spotlight two" /><Crown size={76} fill="currentColor" /><h2>THE ARENA</h2><p>Following the live bracket</p><div className="empty-side-list"><span><Trophy size={13} /> Champions rise one round at a time</span></div></section><section className="arena-panel proof-panel"><div className="arena-panel-title"><div><span>VICTORY PROOF</span><h2>Upload winning screenshot</h2></div><ImagePlus size={20} /></div><label className="proof-drop"><Upload size={23} /><b>{proofName || 'Drag and drop screenshot here'}</b><small>PNG, JPG or WEBP</small><input type="file" accept="image/*" onChange={handleProof} /><span>Browse</span></label></section></aside>
      </div><TournamentRules />{notice && <div className="arena-toast" role="status">{notice}</div>}<button className="arena-leave" onClick={onLeave}><X size={16} /> Leave arena</button>
    </div><footer className="arena-footer">ONE CROWN. ONE CHAMPION. ONE LEGACY.</footer><nav className="arena-bottom-nav"><button onClick={onLeave}><Crown size={18} />Home</button><button onClick={onOpenRewards}><Shield size={18} />Rewards</button><button className="active"><Swords size={18} />Arena</button></nav>
  </main>;
}
