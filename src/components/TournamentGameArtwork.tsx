import type { TournamentGame } from '@/lib/tournament-games';

type Props = { game: TournamentGame };

export default function TournamentGameArtwork({ game }: Props) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (game === 'chess') return <svg viewBox="0 0 48 48" aria-hidden="true" className="game-artwork"><path {...common} d="M19 8h10M24 8v5m-7 2h14l-3 12 6 9H14l6-9-3-12Zm-4 25h22M17 31h14" /></svg>;
  if (game === 'codm') return <svg viewBox="0 0 48 48" aria-hidden="true" className="game-artwork"><circle {...common} cx="24" cy="24" r="14" /><circle {...common} cx="24" cy="24" r="5" /><path {...common} d="M24 5v9m0 20v9M5 24h9m20 0h9M15 15l4 4m10 10 4 4m0-18-4 4m-10 10-4 4" /></svg>;
  if (game === 'free_fire') return <svg viewBox="0 0 48 48" aria-hidden="true" className="game-artwork"><path {...common} d="M25 5c4 8-1 11 5 16 3-2 4-5 3-8 7 6 9 13 5 20-3 6-9 9-15 9-8 0-14-6-14-14 0-7 4-12 10-17-1 6 1 8 4 10 3-5 2-10 2-16Z" /></svg>;
  if (game === 'pubg') return <svg viewBox="0 0 48 48" aria-hidden="true" className="game-artwork"><path {...common} d="M11 20c1-7 6-11 13-11s12 4 13 11l5 5v8H6v-8l5-5Z" /><path {...common} d="M17 20h14M20 28v5m8-5v5M13 20v-6m22 6v-6" /></svg>;
  return <svg viewBox="0 0 48 48" aria-hidden="true" className="game-artwork"><path {...common} d="m5 29 15-5 7-17 4 15 12-4-9 9 7 7-13-3-7 9 1-10-17-1Z" /><path {...common} d="m25 27 8 1" /></svg>;
}
