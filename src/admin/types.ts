import type { PayoutSnapshot } from '@/lib/payout-details';

export type AdminUser = {
  id: string;
  email: string;
  display_name: string;
  player_id?: string | null;
  country?: string | null;
  currency?: 'ZAR' | 'USD' | null;
  username: string | null;
  role: string;
  status: string;
  ban_reason: string | null;
  banned_at: string | null;
  wallet_balance: number;
  wallet_balance_usd: number;
  earnings: number;
  matches?: number;
  wins?: number;
  level?: number;
  tier?: string | null;
  created_at: string;
};

export type AdminTournament = {
  id: string;
  title: string;
  mode: string;
  subtitle: string;
  starts: string;
  players: string;
  image_url: string;
  featured: boolean;
  is_live: boolean;
  sort_order: number;
  entry_fee: number;
  prize_first: number;
  prize_second: number;
  prize_third: number;
  registered_count: number;
  status: string;
  tournament_type: 'solo' | 'team';
  team_count: number;
  registration_closes_at?: string | null;
  room_link_a: string;
  room_link_b: string;
  room_link_c: string;
  room_link_d: string;
  room_link_e: string;
  approval_status: 'pending' | 'approved' | 'rejected';
  created_by: string | null;
  game?: string | null;
  background_image_url?: string;
  background_video_url?: string;
  entries_closed?: boolean;
  is_free?: boolean;
  custom_prizes?: string;
};

export type AdminTransaction = {
  id: string;
  source: string;
  type: string;
  subject: string;
  tag?: string | null;
  amount: number;
  currency: 'ZAR' | 'USD';
  user_id?: string | null;
  player_id?: string | null;
  game_tag?: string | null;
  status: string;
  created_at: string;
};

export type AdminWalletBalance = { currency: 'ZAR' | 'USD'; balance: number };

export type DepositHistoryRequest = {
  id: string;
  user_id: string;
  player_name: string;
  player_id?: string | null;
  game_tag?: string | null;
  method: string;
  amount: number;
  currency: 'ZAR' | 'USD';
  status: 'pending' | 'approved' | 'rejected';
  requested_at: string;
  decided_at: string | null;
};

export type WithdrawalRequest = {
  id: string;
  user_id: string;
  player_name: string;
  player_id?: string | null;
  amount: number;
  fee_amount: number;
  net_amount: number;
  currency?: 'ZAR' | 'USD';
  status: 'pending' | 'approved' | 'successful' | 'declined';
  decline_reason: string | null;
  payout_details?: PayoutSnapshot | null;
  requested_at: string;
  approved_at: string | null;
  successful_at: string | null;
  processed_at: string | null;
  updated_at: string;
};

export type AdminReport = {
  id: string;
  comment_id: string;
  reporter_id: string;
  reporter_name: string;
  comment_body: string;
  comment_author: string;
  reason: string;
  status: string;
  created_at: string;
};

export type AdminLog = { id: string; message: string; detail: string | null; created_at: string };

export type PageName = 'Dashboard' | 'Users' | 'Player Profiles' | 'Players' | 'Bans' | 'Reports' | 'Tournaments' | 'Tournament Live' | 'Sub-Admins' | 'Wallet' | 'Player Chat' | 'Create Tournament' | 'Rewards' | 'Logs' | 'Settings' | 'Homepage Editor' | 'App Customizer' | 'Theme Editor' | 'Transactions' | 'Saved Transactions' | 'Payouts' | 'Processing Times' | 'Branding' | 'Terms' | 'Signup Games' | 'Button Controls';
export type ActionType = 'ban' | 'shadow' | 'end' | 'wipe' | 'prize' | 'makeLive' | 'deleteTournament' | null;
export type IconType = typeof import('lucide-react').Trophy;
