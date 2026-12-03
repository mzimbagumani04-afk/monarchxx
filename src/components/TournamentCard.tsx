import { useState } from 'react';
import { Clock3, Trophy, Users } from 'lucide-react';
import CountdownTimer, { RegistrationCloseCountdown, useNow } from '@/components/CountdownTimer';
import { formatDualCurrency } from '@/admin/currency';
import '@/home-tournament-cards.css';

export type HomepageTournament = {
  id: string; title: string; subtitle: string; prize_amount: number; prize_currency: string;
  mode: string; starts: string; players: string; image_url: string; featured: boolean; is_live: boolean; sort_order: number;
  displayStatus?: string;
  entry_fee?: number; prize_first?: number; prize_second?: number; prize_third?: number; registered_count?: number;
  tournament_type?: 'solo' | 'team';
  team_count?: number;
  starts_at?: string | null;
  entries_closed?: boolean;
  registration_closes_at?: string | null;
  game?: string | null;
  background_image_url?: string;
  background_video_url?: string;
  is_free?: boolean;
  custom_prizes?: string;
};
export type TournamentMedia = { tournament_id: string; video_url: string; duration_seconds: number };

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

export function TournamentCard({ tournament, media, joined, usdRate, onSelect }: { tournament: HomepageTournament; media?: TournamentMedia; joined: boolean; usdRate: number | null; onSelect: () => void }) {
  const money = (amount: number) => formatDualCurrency(amount, usdRate);
  const [playing, setPlaying] = useState(false);
  const handleVideoClick = () => {
    const video = document.getElementById(`video-${tournament.id}`) as HTMLVideoElement | null;
    if (!video) return;
    if (video.paused) { void video.play(); setPlaying(true); } else { video.pause(); setPlaying(false); }
  };
  const now = useNow(1000);
  const closesAt = tournament.registration_closes_at ? new Date(tournament.registration_closes_at).getTime() : NaN;
  const hasCloseTime = Number.isFinite(closesAt);
  const closedByTime = hasCloseTime && now >= closesAt;
  const isFull = Boolean(tournament.entries_closed) || closedByTime || Boolean(tournament.team_count && tournament.team_count > 0 && (tournament.registered_count ?? 0) >= tournament.team_count);
  const isFree = Boolean(tournament.is_free);
  const customPrizeList = (tournament.custom_prizes ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  return <article className={`tournament-card ${tournament.featured ? 'featured-card' : ''} ${isFull ? 'full' : ''}`} data-btn-key="home:join-tournament" onClick={onSelect} role="button" tabIndex={0} style={tournament.background_video_url ? undefined : tournament.background_image_url ? { backgroundImage: `url(${tournament.background_image_url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
    {tournament.background_video_url && <video className="card-bg-video" src={tournament.background_video_url} autoPlay muted loop playsInline preload="metadata" />}
    <div className="card-bg-overlay" />
    <div className="card-image-wrap" onClick={media ? (event) => { event.stopPropagation(); handleVideoClick(); } : undefined} role={media ? 'button' : undefined}>
      {media ? <><video id={`video-${tournament.id}`} className="card-image tournament-video" src={media.video_url} muted loop autoPlay playsInline preload="metadata" controls={playing} /><span className="video-badge">VIDEO <b>{formatDuration(media.duration_seconds)}</b></span></> : tournament.image_url ? <img src={tournament.image_url} alt={tournament.title} className="card-image" /> : <div className="card-image card-image-fallback"><Trophy size={42} /></div>}
      <div className="image-shade" />
    </div>
    <div className="card-content"><h3>{tournament.title}</h3>{tournament.subtitle && <span className="card-game-mode">{tournament.subtitle}</span>}<><p className="card-detail tournament-start"><Clock3 size={13} /> {tournament.starts}</p><div className="card-countdown-row"><CountdownTimer startsAt={tournament.starts_at ?? null} isLive={tournament.is_live} variant="card" />{hasCloseTime && <RegistrationCloseCountdown closesAt={closesAt} now={now} />}</div><div className="card-meta-row"><span className="card-fee"><span className="card-fee-label">Entry Fee</span> {isFree || !tournament.entry_fee ? <span className="card-fee-amount"><strong>FREE</strong></span> : <span className="card-fee-amount"><strong>{money(Number(tournament.entry_fee))}</strong></span>}</span><span className="card-registered"><Users size={12} /> {tournament.registered_count ?? 0} / {tournament.team_count ?? 0} {tournament.mode.toLowerCase().includes('solo') ? 'Players' : 'Teams'}</span></div>{isFree && customPrizeList.length > 0 ? <div className="card-prize-breakdown">{customPrizeList.map((prize, index) => <div className="card-prize-line" key={`${prize}-${index}`}><b>{index === 0 ? '1st Prize:' : index === 1 ? '2nd Prize:' : index === 2 ? '3rd Prize:' : `Prize ${index + 1}:`}</b><span><strong>{prize}</strong></span></div>)}</div> : <div className="card-prize-breakdown"><div className="card-prize-line"><b>1st Prize:</b><span><strong>{money(Number(tournament.prize_first ?? 0))}</strong></span></div><div className="card-prize-line"><b>2nd Prize:</b><span><strong>{money(Number(tournament.prize_second ?? 0))}</strong></span></div><div className="card-prize-line"><b>3rd Prize:</b><span><strong>{money(Number(tournament.prize_third ?? 0))}</strong></span></div></div>}</><button className={`tournament-status ${joined ? 'joined' : ''}`} onClick={(event) => { event.stopPropagation(); onSelect(); }}><span className="status-dot" />{isFull ? 'Registration Closed' : tournament.displayStatus ?? (joined ? 'Joined' : 'Registration Open')}</button></div>
  </article>;
}
