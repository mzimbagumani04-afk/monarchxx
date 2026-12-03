import { useEffect, useState } from 'react';
import { ArrowLeft, Crown, Radio, Swords, Trophy, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { battlefieldImage } from '@/lib/theme';
import LiveBracket from '@/components/LiveBracket';
import { CurrencyCode, formatPlayerAmount, loadLiveUsdRate, loadPlayerCurrency } from '@/admin/currency';

type LiveTournament = {
  id: string;
  title: string;
  mode: string;
  starts: string;
  players: string;
  image_url: string;
  entry_fee: number;
  prize_first: number;
  prize_second: number;
  prize_third: number;
  tournament_type: 'solo' | 'team';
  team_count: number;
};

type LiveTournamentsPageProps = {
  onNavigateHome: () => void;
  onOpenProfile: () => void;
  onOpenRewards: () => void;
  onSelectTournament: (tournamentId: string, tournamentName: string, tournamentType?: 'solo' | 'team') => void;
};

const isBracketless = (mode: string) => /battle.?royale|\bbr\b|free.?for.?all|\bffa\b/i.test(mode);

export default function LiveTournamentsPage({ onNavigateHome, onSelectTournament }: LiveTournamentsPageProps) {
  const [tournaments, setTournaments] = useState<LiveTournament[]>([]);
  const [registrationCounts, setRegistrationCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [playerCurrency, setPlayerCurrency] = useState<CurrencyCode>('ZAR');

  useEffect(() => {
    const load = async () => {
      const [liveRes, countsRes, liveUsdRate, currency] = await Promise.all([
        supabase.from('homepage_tournaments').select('id, title, mode, starts, players, image_url, entry_fee, prize_first, prize_second, prize_third, tournament_type, team_count').eq('is_live', true).eq('is_finished', false).order('sort_order').limit(2),
        supabase.rpc('tournament_registration_counts'),
        loadLiveUsdRate(),
        loadPlayerCurrency(),
      ]);
      setUsdRate(liveUsdRate);
      setPlayerCurrency(currency);
      if (liveRes.error) { setError('Live tournaments could not be loaded. Please try again.'); setLoading(false); return; }
      setTournaments((liveRes.data ?? []) as LiveTournament[]);
      if (countsRes.data) setRegistrationCounts(Object.fromEntries((countsRes.data as Array<{ tournament_id: string; registered_count: number | string }>).map((c) => [c.tournament_id, Number(c.registered_count)])));
      setLoading(false);
    };
    void load();
  }, []);

  const totalPrize = (t: LiveTournament) => Number(t.prize_first) + Number(t.prize_second) + Number(t.prize_third);

  const style = { backgroundImage: `url(${battlefieldImage})` } as const;

  return <main className="live-tournaments-stage" style={style}>
    <div className="live-tournaments-overlay" />
    <div className="live-tournaments-shell">
      <header className="live-tournaments-header">
        <button className="live-tournaments-back" onClick={onNavigateHome} aria-label="Back to home"><ArrowLeft size={22} /></button>
        <div className="live-tournaments-crest"><Crown size={28} fill="currentColor" /><b>MG</b></div>
        <div className="live-tournaments-title-copy"><strong>MONARCH GAMING</strong><small>LIVE TOURNAMENTS</small></div>
        <span className="live-tournaments-live-badge"><Radio size={14} /> LIVE NOW</span>
      </header>

      <div className="live-tournaments-content">
        <h1 className="live-tournaments-heading"><Swords size={24} /> Live Tournaments</h1>
        <p className="live-tournaments-sub">Compete in real time. Up to two tournaments run at once — jump in before they fill up.</p>

        {loading && <div className="live-tournaments-loading">Loading live tournaments…</div>}

        {error && <div className="live-tournaments-error" role="alert">{error}</div>}

        {!loading && !error && tournaments.length === 0 && (
          <div className="live-tournaments-empty">
            <Trophy size={52} />
            <h2>No live tournaments right now</h2>
            <p>Check back soon — the next event goes live shortly. Browse upcoming tournaments on the home screen to register early.</p>
            <button className="live-tournaments-empty-btn" onClick={onNavigateHome}><Crown size={18} /> Go to Home</button>
          </div>
        )}

        {!loading && !error && tournaments.length > 0 && (
          <div className="live-tournaments-grid">
            {tournaments.map((t) => {
              const registered = registrationCounts[t.id] ?? 0;
              const capacity = t.team_count || Number(t.players) || 0;
              const format = isBracketless(t.mode) ? t.mode.toUpperCase() : 'SINGLE ELIMINATION';
              return (
                <article className="live-tournament-card" key={t.id}>
                  {t.image_url && <div className="live-tournament-image"><img src={t.image_url} alt={t.title} /><span className="live-tournament-live-tag"><Radio size={12} /> LIVE</span></div>}
                  <div className="live-tournament-body">
                    <div className="live-tournament-header-row">
                      <h2>{t.title}</h2>
                      <span className="live-tournament-format">{t.tournament_type.toUpperCase()}</span>
                    </div>
                    <div className="live-tournament-meta">
                      <span><Trophy size={14} /> {format}</span>
                      <span><Users size={14} /> {registered}{capacity > 0 ? ` / ${capacity}` : ''} entered</span>
                      <span><Swords size={14} /> {t.starts || 'Live now'}</span>
                    </div>
                    <div className="live-tournament-prize">
                      <div className="live-tournament-pot"><span>TOTAL POT</span><strong>{formatPlayerAmount(totalPrize(t), playerCurrency, usdRate)}</strong></div>
                      <div className="live-tournament-podium">
                        <span><b>1st</b><strong>{formatPlayerAmount(Number(t.prize_first), playerCurrency, usdRate)}</strong></span>
                        <span><b>2nd</b><strong>{formatPlayerAmount(Number(t.prize_second), playerCurrency, usdRate)}</strong></span>
                        <span><b>3rd</b><strong>{formatPlayerAmount(Number(t.prize_third), playerCurrency, usdRate)}</strong></span>
                      </div>
                    </div>
                    <div className="live-tournament-actions">
                      <span className="live-tournament-fee">Entry <b>{formatPlayerAmount(Number(t.entry_fee), playerCurrency, usdRate)}</b></span>
                      <button className="live-tournament-enter" onClick={() => onSelectTournament(t.id, t.title, t.tournament_type)}><Crown size={18} fill="currentColor" /> Enter Tournament</button>
                    </div>
                  </div>
                  <LiveBracket tournamentId={t.id} tournament={{ id: t.id, title: t.title, mode: t.mode, tournament_type: t.tournament_type, is_finished: false }} variant="live" />
                </article>
              );
            })}
          </div>
        )}
      </div>

      <div className="page-back-footer"><button className="page-back-btn" onClick={onNavigateHome}><ArrowLeft size={18} /> Back to Home</button></div>
    </div>
  </main>;
}
