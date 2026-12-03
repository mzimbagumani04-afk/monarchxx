import { useEffect, useState } from 'react';
import { ArrowLeft, Gamepad2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { loadLiveUsdRate } from '@/admin/currency';
import { TournamentCard, type HomepageTournament, type TournamentMedia } from '@/components/TournamentCard';
import { gameLabel, type TournamentGame } from '@/lib/tournament-games';

type Props = {
  game: TournamentGame;
  onBack: () => void;
  onSelectTournament: (tournamentId: string, tournamentName: string, tournamentType?: 'solo' | 'team') => void;
};

type RegistrationCount = { tournament_id: string; registered_count: number | string };

export default function GameTournamentsPage({ game, onBack, onSelectTournament }: Props) {
  const label = gameLabel(game);
  const [tournaments, setTournaments] = useState<HomepageTournament[]>([]);
  const [registrationCounts, setRegistrationCounts] = useState<Record<string, number>>({});
  const [media, setMedia] = useState<Record<string, TournamentMedia>>({});
  const [joinedIds, setJoinedIds] = useState<string[]>([]);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadTournaments = async () => {
      const res = await supabase.from('homepage_tournaments').select('*').eq('game', game).order('sort_order', { ascending: true });
      if (res.error || !res.data) {
        setError('Could not load tournaments. Please try again.');
      } else {
        setError('');
        setTournaments(res.data as HomepageTournament[]);
      }
      setLoading(false);
    };

    const refreshCounts = async () => {
      const res = await supabase.rpc('tournament_registration_counts');
      if (res.data) setRegistrationCounts(Object.fromEntries((res.data as RegistrationCount[]).map((c) => [c.tournament_id, Number(c.registered_count)])));
    };

    const loadSupporting = async () => {
      const session = await supabase.auth.getSession();
      const [mediaRes, entriesRes, rate] = await Promise.all([
        supabase.from('tournament_media').select('tournament_id, video_url, duration_seconds'),
        session.data.session ? supabase.from('player_tournament_entries').select('tournament_id').eq('user_id', session.data.session.user.id) : Promise.resolve({ data: [] }),
        loadLiveUsdRate(),
      ]);
      setUsdRate(rate);
      if (mediaRes.data) setMedia(Object.fromEntries((mediaRes.data as TournamentMedia[]).map((item) => [item.tournament_id, item])));
      if (entriesRes.data) setJoinedIds((entriesRes.data as Array<{ tournament_id: string }>).map((entry) => entry.tournament_id));
    };

    void loadTournaments();
    void loadSupporting();
    void refreshCounts();

    const channel = supabase.channel(`game-tournaments-${game}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'homepage_tournaments' }, () => { void loadTournaments(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_tournament_entries' }, () => { void refreshCounts(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_tournament_entries' }, () => { void refreshCounts(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [game]);

  const visible = tournaments.map((tournament) => ({ ...tournament, registered_count: registrationCounts[tournament.id] ?? 0 }));

  return <main className="game-page">
    <header className="game-page-header">
      <button type="button" className="game-page-back" onClick={onBack} aria-label="Back to home"><ArrowLeft size={20} /></button>
      <div>
        <h1 className="game-page-title">{label} Tournaments</h1>
        {!loading && !error && <p className="game-page-count">{visible.length} {visible.length === 1 ? 'event' : 'events'}</p>}
      </div>
    </header>

    {error && <p className="game-page-error" role="alert">{error}</p>}

    {!error && !loading && visible.length === 0 && <section className="game-page-empty">
      <Gamepad2 size={40} className="game-page-empty-icon" />
      <h2>No {label} tournaments yet</h2>
      <p>New {label} events appear here as soon as they are published.</p>
    </section>}

    {visible.length > 0 && <div className="tournament-grid">
      {visible.map((tournament) => <TournamentCard
        key={tournament.id}
        tournament={tournament}
        media={media[tournament.id]}
        joined={joinedIds.includes(tournament.id)}
        usdRate={usdRate}
        onSelect={() => onSelectTournament(tournament.id, tournament.title, tournament.tournament_type)}
      />)}
    </div>}
  </main>;
}
