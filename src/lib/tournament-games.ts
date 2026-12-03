export const TOURNAMENT_GAMES = [
  { value: 'chess', label: 'Chess' },
  { value: 'codm', label: 'COD' },
  { value: 'free_fire', label: 'Free Fire' },
  { value: 'pubg', label: 'PUBG' },
  { value: 'delta_force', label: 'Delta Force' },
] as const;

export type TournamentGame = (typeof TOURNAMENT_GAMES)[number]['value'];

export function gameLabel(game: string | null | undefined): string {
  return TOURNAMENT_GAMES.find((item) => item.value === game)?.label ?? 'Unknown game';
}
