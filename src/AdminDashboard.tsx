import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Clock,
  ClipboardList,
  Crown,
  Download,
  FileText,
  LogOut,
  Flag,
  Globe2,
  LayoutDashboard,
  Layers,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  MessageCircle,
  Sparkles,
  Trophy,
  Radio,
  Users,
  WalletCards,
  Archive,
  X,
} from 'lucide-react';
import { Gift, UserRound, Gamepad2, Power } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { AdminRole } from '@/admin/roles';
import SubAdminsPage from '@/admin/SubAdminsPage';
import StaffChatInbox from '@/admin/StaffChatInbox';
import TournamentMediaManager from '@/TournamentMediaManager';
import AppCustomizerPage from '@/admin/AppCustomizerPage';
import ThemeEditor from '@/ThemeEditor';
import DashboardPage from '@/admin/DashboardPage';
import UsersPage from '@/admin/UsersPage';
import PlayerProfilesPage from '@/admin/PlayerProfilesPage';
import BansPage from '@/admin/BansPage';
import ReportsPage from '@/admin/ReportsPage';
import TournamentsPage from '@/admin/TournamentsPage';
import CreateTournamentPage from '@/admin/CreateTournamentPage';
import PrizePoolPage from '@/admin/PrizePoolPage';
import LogsPage from '@/admin/LogsPage';
import SettingsPage from '@/admin/SettingsPage';
import HomepageEditorPage from '@/admin/HomepageEditorPage';
import RewardsAdminPage from '@/admin/RewardsAdminPage';
import TransactionsPage from '@/admin/TransactionsPage';
import SavedTransactionsPage from '@/admin/SavedTransactionsPage';
import PayoutsPage from '@/admin/PayoutsPage';
import ProcessingWindowsPanel from '@/admin/ProcessingWindowsPanel';
import TournamentLivePage from '@/admin/TournamentLivePage';
import BrandingPage from '@/admin/BrandingPage';
import TermsPage from '@/admin/TermsPage';
import SignupGamesPage from '@/admin/SignupGamesPage';
import ButtonControlsPage from '@/admin/ButtonControlsPage';
import LoginHistoryCard from '@/components/LoginHistoryCard';
import type { ActionType, AdminLog, AdminReport, AdminTournament, AdminTransaction, AdminUser, AdminWalletBalance, DepositHistoryRequest, PageName, WithdrawalRequest } from '@/admin/types';
import type { PayoutSnapshot } from '@/lib/payout-details';
import { loadLiveUsdRate } from '@/admin/currency';
import { useLogo } from '@/lib/logo-context';

const battlefieldImage = 'https://images.pexels.com/photos/10932512/pexels-photo-10932512.jpeg?auto=compress&cs=tinysrgb&h=650&w=940';

const navItems: [PageName, typeof Trophy][] = [
  ['Dashboard', LayoutDashboard],
  ['Users', Users],
  ['Player Profiles', UserRound],
  ['Bans', Shield],
  ['Reports', Flag],
  ['Tournaments', Trophy],
  ['Tournament Live', Radio],
  ['Sub-Admins', ShieldCheck],
  ['Player Chat', MessageCircle],
  ['Create Tournament', Trophy],
  ['Prize Pool', WalletCards],
  ['Transactions', WalletCards],
  ['Saved Transactions', Archive],
  ['Payouts', WalletCards],
  ['Processing Times', Clock],
  ['Rewards', Gift],
  ['Homepage Editor', Crown],
  ['App Customizer', Layers],
  ['Theme Editor', Sparkles],
  ['Branding', Crown],
  ['Terms', FileText],
  ['Signup Games', Gamepad2],
  ['Button Controls', Power],
  ['Logs', ClipboardList],
  ['Settings', Settings],
];

const actionTitles: Record<string, string> = { ban: 'Ban cheater', shadow: 'Apply shadow ban', end: 'End tournament', wipe: 'Wipe tournament stats', makeLive: 'Make tournament live', deleteTournament: 'Delete tournament' };
const actionTexts: Record<string, string> = {
  ban: 'This will mark the selected player as banned. They will appear on the Bans page.',
  shadow: 'This will limit the selected player while keeping their account reviewable. They will appear on the Bans page.',
  end: 'This will complete the tournament and mark it as finished.',
  wipe: 'This will remove all registered players from the tournament.',
  makeLive: 'This will set the tournament as Live. Up to ten tournaments can be live at the same time.',
  deleteTournament: 'This permanently removes the tournament and its registered entries, brackets, proofs, and prize records.',
};

type RegistrationCounts = Record<string, number>;

function matchesPlayerSearch(user: { display_name: string; player_id: string | null }, query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return false;
  const playerId = (user.player_id ?? '').toLowerCase();
  return user.display_name.toLowerCase().includes(term) || (playerId !== '' && playerId === term);
}

function AdminDashboard({ role }: { role: AdminRole }) {
  const logoUrl = useLogo();
  const [tournaments, setTournaments] = useState<AdminTournament[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [transactions, setTransactions] = useState<AdminTransaction[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [depositRequests, setDepositRequests] = useState<DepositHistoryRequest[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [activePage, setActivePage] = useState<PageName>('Dashboard');
  const [search, setSearch] = useState('');
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerToOpen, setPlayerToOpen] = useState<AdminUser | null>(null);
  const [action, setAction] = useState<ActionType>(null);
  const [modalUser, setModalUser] = useState<AdminUser | null>(null);
  const [modalTournament, setModalTournament] = useState<AdminTournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [adminWallet, setAdminWallet] = useState<AdminWalletBalance[]>([]);
  const [region, setRegion] = useState('South Africa');

  const loadData = async () => {
    const [profilesRes, tournamentsRes, entriesRes, groupEntriesRes, logsRes, walletTxRes, clanContribRes, teamContribRes, distributionsRes, withdrawalRes, depositRes, commentReportsRes, adminWalletRes, liveUsdRate] = await Promise.all([
      supabase.from('app_profiles').select('id, email, role, status, ban_reason, banned_at, created_at, updated_at, player_id, country, currency').order('created_at', { ascending: false }),
      supabase.from('homepage_tournaments').select('id, title, mode, subtitle, starts, players, image_url, featured, is_live, sort_order, entry_fee, prize_first, prize_second, prize_third, tournament_type, team_count, room_link_a, room_link_b, room_link_c, room_link_d, room_link_e, approval_status, created_by, game, background_image_url, background_video_url, entries_closed, is_free, custom_prizes').order('sort_order', { ascending: true }),
      supabase.from('player_tournament_entries').select('tournament_id'),
      supabase.from('group_tournament_entries').select('tournament_id'),
      supabase.from('admin_logs').select('id, message, detail, created_at').order('created_at', { ascending: false }).limit(50),
      supabase.from('wallet_transactions').select('id, user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, created_at, currency, archived_at').is('archived_at', null).order('occurred_at', { ascending: false }),
      supabase.from('clan_wallet_contributions').select('id, clan_id, user_id, amount, reason, created_at, archived_at').is('archived_at', null).order('created_at', { ascending: false }),
      supabase.from('team_wallet_contributions').select('id, team_id, user_id, amount, reason, created_at, archived_at').is('archived_at', null).order('created_at', { ascending: false }),
      supabase.from('wallet_distributions').select('id, source_type, source_id, from_user_id, to_user_id, recipient_name, amount, created_at, archived_at').is('archived_at', null).order('created_at', { ascending: false }),
      supabase.from('withdrawal_requests').select('id, user_id, amount, fee_amount, net_amount, currency, status, decline_reason, payout_details, requested_at, approved_at, successful_at, processed_at, updated_at, archived_at').is('archived_at', null).order('requested_at', { ascending: false }),
      supabase.from('deposit_requests').select('id, user_id, method, amount, currency, status, requested_at, decided_at').order('requested_at', { ascending: false }),
      supabase.from('comment_reports').select('id, comment_id, reporter_id, reason, created_at').order('created_at', { ascending: false }),
      supabase.from('admin_wallet').select('currency, balance').order('currency'),
      loadLiveUsdRate(),
    ]);
    setUsdRate(liveUsdRate);
    if (!adminWalletRes.error && adminWalletRes.data) setAdminWallet((adminWalletRes.data as Array<{ currency: 'ZAR' | 'USD'; balance: number }>).map((row) => ({ currency: row.currency, balance: Number(row.balance) })));

    if (profilesRes.error || tournamentsRes.error || entriesRes.error || groupEntriesRes.error || logsRes.error || walletTxRes.error || clanContribRes.error || teamContribRes.error || distributionsRes.error || withdrawalRes.error || depositRes.error || commentReportsRes.error) {
      setError('The owner workspace could not load live data. Please refresh.');
      setLoading(false);
      return;
    }

    // Build registration counts from entries
    const regCounts: RegistrationCounts = {};
    for (const entry of (entriesRes.data ?? []) as Array<{ tournament_id: string }>) {
      regCounts[entry.tournament_id] = (regCounts[entry.tournament_id] ?? 0) + 1;
    }
    for (const entry of (groupEntriesRes.data ?? []) as Array<{ tournament_id: string }>) {
      regCounts[entry.tournament_id] = (regCounts[entry.tournament_id] ?? 0) + 1;
    }

    // Fetch player_profiles to join with app_profiles (for username, wallet, earnings)
    const profileIds = (profilesRes.data ?? []).map((p) => (p as { id: string }).id);
    let playerProfilesMap: Record<string, { username: string | null; player_id: string | null; wallet_balance: number; wallet_balance_usd: number; earnings: number; matches: number; wins: number; level: number; tier: string | null }> = {};
    if (profileIds.length > 0) {
      const ppRes = await supabase.from('player_profiles').select('id, username, player_id, wallet_balance, wallet_balance_usd, earnings, matches, wins, level, tier').in('id', profileIds);
      if (!ppRes.error && ppRes.data) {
        for (const pp of ppRes.data as Array<{ id: string; username: string | null; player_id: string | null; wallet_balance: number; wallet_balance_usd: number; earnings: number; matches: number; wins: number; level: number; tier: string | null }>) {
          playerProfilesMap[pp.id] = { username: pp.username, player_id: pp.player_id, wallet_balance: Number(pp.wallet_balance), wallet_balance_usd: Number(pp.wallet_balance_usd), earnings: Number(pp.earnings), matches: Number(pp.matches), wins: Number(pp.wins), level: Number(pp.level), tier: pp.tier };
        }
      }
    }

    // Build users from app_profiles + player_profiles join
    const usersData: AdminUser[] = (profilesRes.data ?? []).map((p) => {
      const row = p as { id: string; email: string; role: string; status: string; ban_reason: string | null; banned_at: string | null; created_at: string; player_id: string | null; country: string | null; currency: 'ZAR' | 'USD' | null };
      const pp = playerProfilesMap[row.id];
      return {
        id: row.id,
        email: row.email,
        display_name: pp?.username ?? row.email.split('@')[0],
        player_id: pp?.player_id ?? row.player_id,
        country: row.country,
        currency: row.currency ?? 'ZAR',
        username: pp?.username ?? null,
        role: row.role,
        status: row.status,
        ban_reason: row.ban_reason,
        banned_at: row.banned_at,
        wallet_balance: pp?.wallet_balance ?? 0,
        wallet_balance_usd: pp?.wallet_balance_usd ?? 0,
        earnings: pp?.earnings ?? 0,
        created_at: row.created_at,
      };
    });
    setUsers(usersData);

    const withdrawalData: WithdrawalRequest[] = ((withdrawalRes.data ?? []) as Array<{ id: string; user_id: string; amount: number; fee_amount: number; net_amount: number; currency: 'ZAR' | 'USD'; status: WithdrawalRequest['status']; decline_reason: string | null; payout_details: PayoutSnapshot | null; requested_at: string; approved_at: string | null; successful_at: string | null; processed_at: string | null; updated_at: string }>).map((request) => ({
      ...request,
      player_name: usersData.find((user) => user.id === request.user_id)?.display_name ?? 'Unknown player',
      player_id: usersData.find((user) => user.id === request.user_id)?.player_id ?? null,
      amount: Number(request.amount),
      fee_amount: Number(request.fee_amount),
      net_amount: Number(request.net_amount),
      currency: request.currency,
    }));
    setWithdrawals(withdrawalData);

    const depositHistory: DepositHistoryRequest[] = ((depositRes.data ?? []) as Array<{ id: string; user_id: string; method: string; amount: number; currency: 'ZAR' | 'USD'; status: DepositHistoryRequest['status']; requested_at: string; decided_at: string | null }>).map((request) => ({
      ...request,
      player_name: usersData.find((user) => user.id === request.user_id)?.display_name ?? 'Unknown player',
      player_id: usersData.find((user) => user.id === request.user_id)?.player_id ?? null,
      game_tag: usersData.find((user) => user.id === request.user_id)?.username ?? null,
      amount: Number(request.amount),
    }));
    setDepositRequests(depositHistory);

    // Build tournaments with registration counts
    const tournamentsData: AdminTournament[] = (tournamentsRes.data ?? []).map((t) => {
      const row = t as { id: string; title: string; mode: string; subtitle: string | null; starts: string; players: string; image_url: string; featured: boolean; is_live: boolean; sort_order: number; entry_fee: number; prize_first: number; prize_second: number; prize_third: number; tournament_type: 'solo' | 'team'; team_count: number; room_link_a: string; room_link_b: string; room_link_c: string; room_link_d: string; room_link_e: string; approval_status: 'pending' | 'approved' | 'rejected'; created_by: string | null; game: string | null; background_image_url: string; background_video_url: string; entries_closed: boolean; is_free: boolean; custom_prizes: string };
      const count = regCounts[row.id] ?? 0;
      return {
        id: row.id,
        title: row.title,
        mode: row.mode,
        subtitle: row.subtitle ?? '',
        starts: row.starts,
        players: row.players,
        image_url: row.image_url,
        featured: row.featured,
        is_live: row.is_live,
        sort_order: row.sort_order,
        entry_fee: Number(row.entry_fee),
        prize_first: Number(row.prize_first),
        prize_second: Number(row.prize_second),
        prize_third: Number(row.prize_third),
        registered_count: count,
        status: row.is_live ? 'Live' : 'Scheduled',
        tournament_type: row.tournament_type ?? 'team',
        team_count: Number(row.team_count ?? 0),
        room_link_a: row.room_link_a ?? '',
        room_link_b: row.room_link_b ?? '',
        room_link_c: row.room_link_c ?? '',
        room_link_d: row.room_link_d ?? '',
        room_link_e: row.room_link_e ?? '',
        approval_status: row.approval_status ?? 'approved',
        created_by: row.created_by ?? null,
        game: row.game ?? null,
        background_image_url: row.background_image_url ?? '',
        background_video_url: row.background_video_url ?? '',
        entries_closed: row.entries_closed ?? false,
        is_free: row.is_free ?? false,
        custom_prizes: row.custom_prizes ?? '',
      };
    });
    setTournaments(tournamentsData);

    setLogs((logsRes.data ?? []) as AdminLog[]);

    // Build transactions from wallet_transactions + clan/team contributions + distributions
    const txData: AdminTransaction[] = [];
    for (const wt of (walletTxRes.data ?? []) as Array<{ id: string; user_id: string | null; player_id: string | null; game_tag: string | null; direction: string; amount: number; title: string; tag: string | null; description: string | null; occurred_at: string; created_at: string; currency: 'ZAR' | 'USD' }>) {
      const label = `${wt.tag ?? ''} ${wt.title ?? ''}`.toLowerCase();
      const isCredit = wt.direction === 'credit';
      const type = isCredit
        ? (label.includes('deposit') ? 'Deposit' : label.includes('prize') || label.includes('distribution') ? 'Prize' : 'Other Credit')
        : (label.includes('withdraw') ? 'Withdrawal' : label.includes('entry') ? 'Entry Fee' : label.includes('contribution') ? 'Contribution' : 'Other Debit');
      txData.push({
        id: wt.id,
        source: 'Wallet',
        type,
        subject: wt.title,
        tag: wt.tag,
        amount: Number(wt.amount),
        currency: wt.currency ?? 'ZAR',
        user_id: wt.user_id,
        player_id: wt.player_id,
        game_tag: wt.game_tag,
        status: 'Completed',
        created_at: wt.occurred_at ?? wt.created_at,
      });
    }
    for (const cc of (clanContribRes.data ?? []) as Array<{ id: string; clan_id: string; amount: number; reason: string; created_at: string }>) {
      txData.push({
        id: cc.id,
        source: 'Clan Wallet',
        type: 'Deposit',
        subject: cc.reason,
        amount: Number(cc.amount),
        currency: 'ZAR' as const,
        status: 'Completed',
        created_at: cc.created_at,
      });
    }
    for (const tc of (teamContribRes.data ?? []) as Array<{ id: string; team_id: string; amount: number; reason: string; created_at: string }>) {
      txData.push({
        id: tc.id,
        source: 'Team Wallet',
        type: 'Deposit',
        subject: tc.reason,
        amount: Number(tc.amount),
        currency: 'ZAR' as const,
        status: 'Completed',
        created_at: tc.created_at,
      });
    }
    for (const dist of (distributionsRes.data ?? []) as Array<{ id: string; source_type: string; recipient_name: string; amount: number; created_at: string }>) {
      txData.push({
        id: dist.id,
        source: dist.source_type,
        type: 'Prize Payout',
        subject: dist.recipient_name,
        amount: Number(dist.amount),
        currency: 'ZAR' as const,
        status: 'Completed',
        created_at: dist.created_at,
      });
    }
    txData.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    setTransactions(txData);

    // Build reports from comment_reports — fetch comment bodies for context
    const reportRows = (commentReportsRes.data ?? []) as Array<{ id: string; comment_id: string; reporter_id: string; reason: string; created_at: string }>;
    let reportsData: AdminReport[] = [];
    if (reportRows.length > 0) {
      const commentIds = reportRows.map((r) => r.comment_id);
      const commentsRes = await supabase.from('community_comments').select('id, author_id, author_name, body').in('id', commentIds);
      const commentsMap: Record<string, { author_id: string; author_name: string; body: string }> = {};
      if (!commentsRes.error && commentsRes.data) {
        for (const c of commentsRes.data as Array<{ id: string; author_id: string; author_name: string; body: string }>) {
          commentsMap[c.id] = { author_id: c.author_id, author_name: c.author_name, body: c.body };
        }
      }
      const reporterIds = reportRows.map((r) => r.reporter_id);
      const reporterProfilesRes = await supabase.from('app_profiles').select('id, email').in('id', reporterIds);
      const reporterMap: Record<string, string> = {};
      if (!reporterProfilesRes.error && reporterProfilesRes.data) {
        for (const rp of reporterProfilesRes.data as Array<{ id: string; email: string }>) {
          reporterMap[rp.id] = rp.email.split('@')[0];
        }
      }
      reportsData = reportRows.map((r) => {
        const comment = commentsMap[r.comment_id];
        return {
          id: r.id,
          comment_id: r.comment_id,
          reporter_id: r.reporter_id,
          reporter_name: reporterMap[r.reporter_id] ?? 'Unknown',
          comment_body: comment?.body ?? '(comment removed)',
          comment_author: comment?.author_name ?? 'Unknown',
          reason: r.reason,
          status: 'Pending',
          created_at: r.created_at,
        };
      });
    }
    setReports(reportsData);

    setError('');
    setLoading(false);
  };

  useEffect(() => { void loadData(); }, []);

  useEffect(() => {
    const withdrawalChannel = supabase
      .channel('admin-withdrawal-requests')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'withdrawal_requests' }, () => void loadData())
      .subscribe();
    const depositChannel = supabase
      .channel('admin-deposit-requests')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'deposit_requests' }, () => void loadData())
      .subscribe();
    const transactionChannel = supabase
      .channel('admin-wallet-transactions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallet_transactions' }, () => void loadData())
      .subscribe();
    return () => { void supabase.removeChannel(withdrawalChannel); void supabase.removeChannel(depositChannel); void supabase.removeChannel(transactionChannel); };
  }, []);

  const addLog = async (message: string, detail: string) => {
    const result = await supabase.from('admin_logs').insert({ message, detail }).select().maybeSingle();
    if (result.error) throw result.error;
    if (result.data) setLogs((current) => [result.data as AdminLog, ...current]);
  };

  const showNotice = useCallback((message: string) => { setNotice(message); setTimeout(() => setNotice(''), 4000); }, []);

  const navigate = (page: string) => setActivePage(page as PageName);

  // --- User actions (real app_profiles updates) ---
  const openBanModal = (user: AdminUser) => { setModalUser(user); setAction('ban'); };
  const openShadowModal = (user: AdminUser) => { setModalUser(user); setAction('shadow'); };

  const setUserStatus = async (user: AdminUser, status: string, banReason: string | null, logMessage: string, logDetail: string) => {
    const result = await supabase.rpc('admin_set_player_status', { p_target_id: user.id, p_status: status, p_ban_reason: banReason });
    if (result.error) { setError(`The user status could not be updated: ${result.error.message}`); return; }
    if (result.data) {
      const updated = result.data as { id: string; status: string; ban_reason: string | null; banned_at: string | null };
      setUsers((current) => current.map((u) => u.id === user.id ? { ...u, status: updated.status, ban_reason: updated.ban_reason, banned_at: updated.banned_at } : u));
    }
    await addLog(logMessage, logDetail);
    showNotice(`${user.display_name} updated to ${status}.`);
  };

  const confirmAction = async () => {
    try {
      if (action === 'ban' || action === 'shadow') {
        const user = modalUser;
        if (!user) return;
        const status = action === 'ban' ? 'banned' : 'shadow_banned';
        const reason = action === 'ban' ? 'Cheating violation flagged by owner' : 'Behavior review — shadow ban';
        await setUserStatus(user, status, reason, `${action === 'ban' ? 'Banned' : 'Shadow banned'} ${user.display_name}`, action === 'ban' ? 'Owner action • ban' : 'Owner action • shadow ban');
      }
      if (action === 'makeLive') {
        const tournament = modalTournament;
        if (!tournament) return;
        const liveCount = tournaments.filter((t) => t.is_live).length;
        if (liveCount >= 10 && !tournament.is_live) { setError('Ten tournaments are already live. End one before making another live.'); setAction(null); setModalTournament(null); return; }
        const result = await supabase.from('homepage_tournaments').update({ is_live: true, is_finished: false }).eq('id', tournament.id).select('id, title, is_live').maybeSingle();
        if (result.error) throw result.error;
        if (result.data) setTournaments((current) => current.map((t) => t.id === tournament.id ? { ...t, is_live: true, status: 'Live' } : t));
        await addLog(`${tournament.title} is now live`, 'Owner action • tournament set live');
        showNotice(`${tournament.title} is now live.`);
      }
      if (action === 'deleteTournament') {
        const tournament = modalTournament;
        if (!tournament) return;
        const result = await supabase.from('homepage_tournaments').delete().eq('id', tournament.id);
        if (result.error) throw result.error;
        setTournaments((current) => current.filter((item) => item.id !== tournament.id));
        await addLog(`Deleted tournament ${tournament.title}`, 'Owner action • tournament and related records removed');
        showNotice(`${tournament.title} was deleted.`);
      }
      if (action === 'end' || action === 'wipe') {
        const tournament = modalTournament;
        if (!tournament) return;
        if (action === 'end') {
          const resetResult = await supabase.rpc('end_tournament_full_reset', { p_tournament_id: tournament.id });
          if (resetResult.error) { setError(`The tournament could not be fully reset: ${resetResult.error.message}`); setAction(null); setModalTournament(null); return; }
          const resetData = resetResult.data as { success: boolean; title: string; matches_deleted: number; entries_deleted: number; group_entries_deleted: number; proofs_deleted: number; deductions_deleted: number } | null;
          if (resetData && !resetData.success) { setError('The tournament could not be ended.'); setAction(null); setModalTournament(null); return; }
          setTournaments((current) => current.map((t) => t.id === tournament.id ? { ...t, is_live: false, is_finished: true, status: 'Completed', registered_count: 0 } : t));
          await addLog(`${tournament.title} ended and fully reset`, `Bracket cleared, entries deleted, arena closed. ${resetData ? `Matches: ${resetData.matches_deleted}, Entries: ${resetData.entries_deleted}, Group entries: ${resetData.group_entries_deleted}` : ''}`);
          showNotice(`${tournament.title} has been ended. Arena closed and all data reset.`);
        } else {
          const result = await supabase.from('player_tournament_entries').delete().eq('tournament_id', tournament.id);
          if (result.error) throw result.error;
          setTournaments((current) => current.map((t) => t.id === tournament.id ? { ...t, registered_count: 0 } : t));
          await addLog(`Stats wiped for ${tournament.title}`, 'Owner action • registrations cleared');
          showNotice(`${tournament.title} stats wiped.`);
        }
      }
      setAction(null); setModalUser(null); setModalTournament(null);
    } catch { setError('That owner action could not be saved.'); }
  };

  const updateUser = async (user: AdminUser, status: string, message: string) => {
    await setUserStatus(user, status, status === 'active' ? null : user.ban_reason, message, `User ${user.display_name}`);
  };

  const unbanUser = async (user: AdminUser) => {
    await setUserStatus(user, 'active', null, `Unbanned ${user.display_name}`, 'Owner action • ban lifted');
  };

  // --- Tournament actions ---
  const setTournamentApproval = async (tournament: AdminTournament, status: 'approved' | 'rejected') => {
    const result = await supabase.rpc('set_tournament_approval', { p_tournament_id: tournament.id, p_status: status });
    if (result.error) { showNotice(`Could not update tournament: ${result.error.message}`); return; }
    setTournaments((current) => current.map((t) => t.id === tournament.id ? { ...t, approval_status: status } : t));
    showNotice(status === 'approved' ? `${tournament.title} approved and open for entries.` : `${tournament.title} rejected.`);
  };

  const endTournament = (tournament: AdminTournament) => { setModalTournament(tournament); setAction('end'); };
  const wipeTournament = (tournament: AdminTournament) => { setModalTournament(tournament); setAction('wipe'); };
  const makeLive = (tournament: AdminTournament) => { setModalTournament(tournament); setAction('makeLive'); };
  const deleteTournament = (tournament: AdminTournament) => { setModalTournament(tournament); setAction('deleteTournament'); };

  const toggleRegistration = async (tournament: AdminTournament) => {
    const nextClosed = !tournament.entries_closed;
    const result = await supabase.from('homepage_tournaments').update({ entries_closed: nextClosed }).eq('id', tournament.id).select('id, entries_closed').maybeSingle();
    if (result.error || !result.data) { setError('Registration status could not be updated.'); return; }
    setTournaments((current) => current.map((t) => t.id === tournament.id ? { ...t, entries_closed: nextClosed } : t));
    await addLog(`${tournament.title} registration ${nextClosed ? 'closed' : 'opened'}`, 'Owner action • registration toggle');
    showNotice(`${tournament.title} registration ${nextClosed ? 'closed. Players can no longer join.' : 'opened. Players can register again.'}`);
  };

  const saveTournament = async (tournament: AdminTournament, values: { entry_fee: number; prize_first: number; prize_second: number; prize_third: number; tournament_type: 'solo' | 'team'; team_count: number; registration_closes_at: string | null; room_link_a: string; room_link_b: string; room_link_c: string; room_link_d: string; room_link_e: string; game?: string | null; background_image_url: string; background_video_url: string; image_url?: string; is_free: boolean; custom_prizes: string; mode: string; subtitle: string }) => {
    const amounts = [values.entry_fee, values.prize_first, values.prize_second, values.prize_third];
    if (amounts.some((amount) => !Number.isFinite(amount) || amount < 0)) { setError('Enter valid non-negative amounts.'); return false; }
    if (!Number.isFinite(values.team_count) || values.team_count < 0) { setError('Enter a valid number of teams/players.'); return false; }
    const normalized = { ...values, entry_fee: values.is_free ? 0 : values.entry_fee };
    const result = await supabase.from('homepage_tournaments').update(normalized).eq('id', tournament.id).select('id, entry_fee, prize_first, prize_second, prize_third, tournament_type, team_count, registration_closes_at, room_link_a, room_link_b, room_link_c, room_link_d, room_link_e, game, background_image_url, background_video_url, image_url, is_free, custom_prizes, mode, subtitle').maybeSingle();
    if (result.error || !result.data) { setError('The tournament settings could not be updated.'); return false; }
    const updated = result.data as typeof normalized & { id: string };
    setTournaments((current) => current.map((item) => item.id === tournament.id ? { ...item, entry_fee: Number(updated.entry_fee), prize_first: Number(updated.prize_first), prize_second: Number(updated.prize_second), prize_third: Number(updated.prize_third), tournament_type: updated.tournament_type, team_count: Number(updated.team_count), registration_closes_at: updated.registration_closes_at ?? null, room_link_a: updated.room_link_a ?? '', room_link_b: updated.room_link_b ?? '', room_link_c: updated.room_link_c ?? '', room_link_d: updated.room_link_d ?? '', room_link_e: updated.room_link_e ?? '', game: updated.game ?? null, background_image_url: updated.background_image_url ?? '', background_video_url: updated.background_video_url ?? '', image_url: updated.image_url ?? '', is_free: updated.is_free ?? false, custom_prizes: updated.custom_prizes ?? '', mode: updated.mode ?? 'Solo', subtitle: updated.subtitle ?? '' } : item));
    await addLog(`Updated ${tournament.title} tournament settings`, `${updated.is_free ? 'Free entry • custom prizes' : `Type ${updated.tournament_type} • ${updated.tournament_type === 'solo' ? 'Players' : 'Teams'} ${Number(updated.team_count)} • Entry fee R${Number(updated.entry_fee).toLocaleString()} • 1st R${Number(updated.prize_first).toLocaleString()} • 2nd R${Number(updated.prize_second).toLocaleString()} • 3rd R${Number(updated.prize_third).toLocaleString()}`}`);
    showNotice(`${tournament.title} settings are live.`);
    return true;
  };

  const resetTransactions = async (save: boolean, clearPlayerHistory: boolean): Promise<boolean> => {
    const result = await supabase.rpc('admin_reset_transactions_and_wallets', { p_save: save, p_clear_player_history: clearPlayerHistory });
    if (result.error) { setError('The transaction and admin wallet reset could not be completed.'); return false; }
    await loadData();
    showNotice(save ? 'Transactions and admin wallets were reset. Saved records are available in the archive.' : 'Transactions and admin wallets were reset without saving.');
    return true;
  };

  const createTournament = async () => {
    await loadData();
    setActivePage('Tournaments');
    showNotice('Tournament published successfully.');
  };

  const savePrize = async (tournamentId: string, amount: number) => {
    const tournament = tournaments.find((t) => t.id === tournamentId);
    if (!tournament) return;
    const result = await supabase.from('homepage_tournaments').update({ prize_first: amount }).eq('id', tournamentId).select('id, title').maybeSingle();
    if (result.error) { setError('The prize pool could not be updated.'); return; }
    if (result.data) setTournaments((current) => current.map((t) => t.id === tournamentId ? { ...t, prize_first: amount } : t));
    await addLog(`Prize pool updated to R${amount.toLocaleString()}`, `${tournament.title} • Owner action`);
    showNotice(`${tournament.title} prize updated to R${amount.toLocaleString()}.`);
  };

  // --- Report actions ---
  const resolveReport = async (report: AdminReport) => {
    const result = await supabase.from('comment_reports').delete().eq('id', report.id);
    if (result.error) { setError('Could not resolve report.'); return; }
    setReports((current) => current.filter((r) => r.id !== report.id));
    await addLog(`Report resolved: ${report.comment_author}`, `Filed by ${report.reporter_name}`);
    showNotice('Report resolved and removed.');
  };

  const dismissReport = async (report: AdminReport) => {
    const result = await supabase.from('comment_reports').delete().eq('id', report.id);
    if (result.error) { setError('Could not dismiss report.'); return; }
    setReports((current) => current.filter((r) => r.id !== report.id));
    await addLog(`Report dismissed: ${report.comment_author}`, `Filed by ${report.reporter_name}`);
    showNotice('Report dismissed.');
  };

  const exportData = (format: 'csv' | 'json') => {
    const rows = tournaments.map((t) => ({ name: t.title, type: t.mode, registered: t.registered_count, prize: t.prize_first, status: t.status }));
    const content = format === 'json' ? JSON.stringify(rows, null, 2) : ['name,type,registered,prize,status', ...rows.map((r) => `${r.name},${r.type},${r.registered},${r.prize},${r.status}`)].join('\n');
    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/csv' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `monarch-admin-export.${format}`; a.click(); URL.revokeObjectURL(url);
  };

  const renderPage = () => {
    if (loading) return <div className="command-loading">Loading live data…</div>;
    switch (activePage) {
      case 'Dashboard': return <DashboardPage tournaments={tournaments} users={users} logs={logs} transactions={transactions} withdrawals={withdrawals} usdRate={usdRate} adminWallet={adminWallet} search={search} setSearch={setSearch} setAction={setAction} setModalUser={setModalUser} navigate={navigate} onResetTransactions={resetTransactions} />;
      case 'Users': return <UsersPage users={users} banUser={openBanModal} shadowBanUser={openShadowModal} updateUser={updateUser} />;
      case 'Player Profiles': return <PlayerProfilesPage users={users} onNotice={showNotice} initialPlayer={playerToOpen} onInitialPlayerOpened={() => setPlayerToOpen(null)} isOwner={role === 'owner'} onUserDeleted={(playerId) => setUsers((current) => current.filter((u) => u.id !== playerId))} onUserUpdated={(updated) => setUsers((current) => current.map((u) => u.id === updated.id ? { ...u, role: updated.role, status: updated.status, ban_reason: updated.ban_reason, banned_at: updated.banned_at } : u))} />;
      case 'Bans': return <BansPage users={users} unbanUser={unbanUser} />;
      case 'Reports': return <ReportsPage reports={reports} resolveReport={resolveReport} dismissReport={dismissReport} />;
      case 'Tournaments': return <TournamentsPage tournaments={tournaments} usdRate={usdRate} endTournament={endTournament} wipeTournament={wipeTournament} saveTournament={saveTournament} makeLive={makeLive} liveCount={tournaments.filter((t) => t.is_live).length} setApproval={setTournamentApproval} deleteTournament={deleteTournament} toggleRegistration={toggleRegistration} />;
      case 'Tournament Live': return <TournamentLivePage canDisburse />;
      case 'Sub-Admins': return <SubAdminsPage />;
      case 'Player Chat': return <StaffChatInbox viewerRole={role} />;
      case 'Create Tournament': return <CreateTournamentPage onCancel={() => setActivePage('Tournaments')} onCreated={createTournament} />;
      case 'Prize Pool': return <PrizePoolPage tournaments={tournaments} usdRate={usdRate} savePrize={savePrize} />;
      case 'Transactions': return <TransactionsPage transactions={transactions} depositRequests={depositRequests} withdrawals={withdrawals} usdRate={usdRate} onWithdrawalUpdated={(updated) => setWithdrawals((current) => current.map((request) => request.id === updated.id ? updated : request))} onNotice={showNotice} />;
      case 'Saved Transactions': return <SavedTransactionsPage usdRate={usdRate} />;
      case 'Payouts': return <PayoutsPage withdrawals={withdrawals} users={users} usdRate={usdRate} onWithdrawalUpdated={(updated) => setWithdrawals((current) => current.map((request) => request.id === updated.id ? updated : request))} onNotice={showNotice} />;
      case 'Rewards': return <RewardsAdminPage onNotice={showNotice} />;
      case 'Logs': return <LogsPage logs={logs} />;
      case 'Homepage Editor': return <HomepageEditorPage onNotice={setNotice} />;
      case 'App Customizer': return <AppCustomizerPage onNotice={setNotice} />;
      case 'Theme Editor': return <ThemeEditor onNotice={setNotice} />;
      case 'Settings': return <><SettingsPage onNotice={setNotice} onDataChanged={loadData} /><div className="admin-login-history"><LoginHistoryCard /></div></>;
      case 'Branding': return <BrandingPage onNotice={setNotice} />;
      case 'Processing Times': return <ProcessingWindowsPanel onNotice={showNotice} />;
      case 'Terms': return <TermsPage onNotice={setNotice} />;
      case 'Signup Games': return <SignupGamesPage onNotice={setNotice} />;
      case 'Button Controls': return <ButtonControlsPage onNotice={setNotice} />;
      default: return null;
    }
  };

  const isDashboard = activePage === 'Dashboard';
  const pendingReports = reports.length;
  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;
  const alertCount = pendingReports + pendingWithdrawals;

  return <main className="command-stage" style={{ backgroundImage: `url(${battlefieldImage})` }}>
    <div className="command-overlay" />
    <header className="command-topbar">
      <div className="command-brand"><div className="command-logo"><img src={logoUrl} alt="Monarch Gaming" /></div><div><h1>Monarch Command</h1><p>Elite Control <span>•</span> Admin Dashboard</p></div></div>
      <div className="command-search-wrap"><div className="command-search"><Search size={18} /><input value={playerSearch} onChange={(event) => setPlayerSearch(event.target.value)} placeholder="Search player name or full ID" aria-label="Search player name or full ID" /><span className="search-key">⌕</span></div>{playerSearch.trim() && <div className="command-search-results">{users.filter((user) => user.role === 'player' && matchesPlayerSearch(user, playerSearch)).slice(0, 6).map((user) => <button key={user.id} onClick={() => { setPlayerToOpen(user); setPlayerSearch(''); setActivePage('Player Profiles'); }}><span className="risk-avatar-sm">{user.display_name.slice(0, 2).toUpperCase()}</span><span><b>{user.display_name}</b><small>{user.player_id ?? 'No Player ID'}</small></span></button>)}{users.filter((user) => user.role === 'player' && matchesPlayerSearch(user, playerSearch)).length === 0 && <p>No players found.</p>}</div>}</div>
      <div className="command-region-bar"><Globe2 size={16} /><span>REGION</span><select value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Admin region"><option>South Africa</option><option>United States</option><option>United Kingdom</option><option>Australia</option></select><i>•</i><b>{region === 'South Africa' ? 'ZAR' : 'USD'}</b></div><div className="command-alert"><Bell size={18} /><b>{pendingWithdrawals > 0 ? 'Withdrawal requests pending.' : 'Live player reports.'}</b><strong>{alertCount}</strong></div>
      <div className="command-actions"><button aria-label="Notifications" onClick={() => setActivePage('Transactions')}><Bell size={19} /><sup>{alertCount}</sup></button><button className="command-avatar">OW</button><button aria-label="Settings" onClick={() => setActivePage('Settings')}><Settings size={20} /></button></div>
      <div className="owner-status"><Shield size={18} /><span><b>Owner Mode</b><small>Active</small></span><em>Online</em></div>
    </header>
    <div className="command-layout">
      <aside className="command-sidebar">
        <div className="command-nav-label">Navigation</div>
        <nav>{navItems.filter(([label]) => (label !== 'Sub-Admins' || role === 'owner') && (label !== 'Saved Transactions' || role !== 'sub_admin')).map(([label, Icon]) => <button key={label} className={`command-nav-item ${activePage === label ? 'selected' : ''}`} onClick={() => setActivePage(label)}><Icon size={19} /> {label}{label === 'Payouts' && pendingWithdrawals > 0 && <sup className="nav-badge">{pendingWithdrawals}</sup>}</button>)}</nav>
        <div className="command-export-wrap"><button className="command-export" onClick={() => exportData('csv')}><Download size={17} /> Export Data</button><button className="command-export json" onClick={() => exportData('json')}>JSON</button></div>
        <div className="command-owner-card"><Shield size={25} /><div><b>Owner Mode<br />Active</b><small>Full privileges enabled</small></div></div>
        <button className="command-logout" onClick={() => { void supabase.auth.signOut().then(() => { window.location.pathname = '/'; }); }}><LogOut size={18} /> Sign out</button>
      </aside>
      <section className="command-content">
        <div className="command-heading"><div><h2>{activePage}</h2><p>Overview <span>•</span> Monarch Gaming <span>•</span> {loading ? 'Loading live data…' : 'Live data'}</p></div><button className="command-live-button" onClick={() => setActivePage('Tournament Live')}><Radio size={16} /> TOURNAMENT LIVE</button></div>
        {error && <div className="command-error" role="alert">{error}<button onClick={() => setError('')}><X size={14} /></button></div>}
        {isDashboard && !loading ? (
          <div className="command-dashboard-grid">
            <div className="command-center">
              {renderPage()}
              <TournamentMediaManager tournaments={tournaments.map((t) => ({ id: t.id, name: t.title }))} onNotice={setNotice} />
            </div>
            <aside className="command-right-rail">
              <section className="command-panel log-panel"><h3>Recent Owner Logs</h3>{logs.slice(0, 8).map((log) => <div className="log-line" key={log.id}><b>•</b><p>{log.message} <small>{log.detail ?? new Date(log.created_at).toLocaleString()}</small></p></div>)}<button className="rail-link" onClick={() => setActivePage('Logs')}>View All Logs</button></section>
              <section className="command-panel banned-panel"><h3>Recently Banned</h3>{users.filter((u) => u.status === 'banned' || u.status === 'shadow_banned').slice(0, 5).map((user) => <div className="risk-user" key={user.id}><span className="risk-avatar">{user.display_name.slice(0, 2).toUpperCase()}</span><div className="risk-copy"><b>{user.display_name}</b><small className={user.status === 'banned' ? 'red' : 'amber'}>{user.status}</small><em>{user.email}</em></div></div>)}<button className="rail-link" onClick={() => setActivePage('Bans')}>View All Bans</button></section>
            </aside>
          </div>
        ) : (
          <div className="admin-page-container">{renderPage()}</div>
        )}
      </section>
    </div>
    <footer className="command-footer">Monarch Gaming <span>•</span> Elite Control Panel <span>•</span> Owner Mode Active <span>•</span> Live Data</footer>
    {action && <div className="command-modal-backdrop"><div className="command-modal"><button className="modal-close" onClick={() => { setAction(null); setModalUser(null); setModalTournament(null); }}><X size={17} /></button><div className="modal-icon"><Shield size={21} /></div><h3>{actionTitles[action]}</h3><p>{actionTexts[action]}</p>{modalUser && <div className="modal-target">Target: <b>{modalUser.display_name}</b></div>}{modalTournament && <div className="modal-target">Target: <b>{modalTournament.title}</b></div>}<div className="modal-buttons"><button onClick={() => { setAction(null); setModalUser(null); setModalTournament(null); }}>Cancel</button><button className="gold" onClick={() => void confirmAction()}><Check size={15} /> Confirm</button></div></div></div>}
    {notice && <div className="command-toast" role="status">{notice}<button onClick={() => setNotice('')}><X size={13} /></button></div>}
  </main>;
}

export default AdminDashboard;
