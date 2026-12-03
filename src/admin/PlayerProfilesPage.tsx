import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  BarChart3,
  CalendarDays,
  CircleDollarSign,
  Copy,
  Download,
  Globe2,
  Crown,
  Gavel,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Share2,
  Trophy,
  CircleStop,
  UserCog,
  UserRound,
  Users,
  Wallet,
  X,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { AdminUser } from './types';
import DeletePlayerAccountModal from './DeletePlayerAccountModal';

type Props = {
  users: AdminUser[];
  onNotice: (message: string) => void;
  onUserUpdated: (user: AdminUser) => void;
  isOwner: boolean;
  onUserDeleted: (playerId: string) => void;
  initialPlayer?: AdminUser | null;
  onInitialPlayerOpened?: () => void;
};

type ProfileDetail = {
  posts: Array<{ id: string; body: string; created_at: string }>;
  entries: Array<{ id: string; joined_at: string; tournament_title: string; mode: string }>;
  transactions: Array<{ id: string; title: string; amount: number; currency: 'ZAR' | 'USD'; status: string; type: string; date: string; direction: string; stoppable: boolean }>;
  clan: GroupRow | null;
  team: GroupRow | null;
  friends: number;
  matches: number;
  wins: number;
};

const STATS_RESET_CODE = 'AZWIHANGWISIDZANGAWILSONJADE';

type RoleConfirm = { user: AdminUser; newRole: 'player' | 'admin' } | null;
type StatusConfirm = { user: AdminUser; newStatus: string; label: string; reason: string } | null;
type StatsResetConfirm = { user: AdminUser } | null;
type WalletConfirm = { user: AdminUser; direction: 'credit' | 'debit' } | null;
type GroupRow = { id: string; name: string; tag: string | null; role: 'Owner' | 'Member' };
type GroupModal = { kind: 'clan' | 'team'; mode: 'mine' | 'create' } | null;

function CreateGroupForm({ kind, target, onCreated, onCancel, acting, setActing }: { kind: 'clan' | 'team'; target: AdminUser; onCreated: (name: string, tag: string) => void; onCancel: () => void; acting: boolean; setActing: (v: boolean) => void }) {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');

  const submit = async () => {
    if (!name.trim()) { setError(`${kind === 'clan' ? 'Clan' : 'Team'} name is required.`); return; }
    setActing(true); setError('');
    const rpc = kind === 'clan' ? 'admin_create_clan' : 'admin_create_team';
    const result = await supabase.rpc(rpc, { p_target_id: target.id, p_name: name.trim(), p_tag: tag.trim() || null });
    setActing(false);
    if (result.error) {
      setError(result.error.message.includes('already owns') ? `${target.display_name} already has a ${kind}.` : `The ${kind} could not be created. Please try again.`);
      return;
    }
    onCreated(name.trim(), tag.trim());
  };

  return <>
    <h3>{kind === 'clan' ? 'Create Clan' : 'Create Team'}</h3>
    <p>Create a {kind} on behalf of {target.display_name}. They will be the owner.</p>
    <div className="modal-target">Target: <b>{target.display_name}</b></div>
    <label className="pp-wallet-field">{kind === 'clan' ? 'Clan' : 'Team'} Name
      <input type="text" maxLength={50} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder={`Enter ${kind} name`} disabled={acting} />
    </label>
    <label className="pp-wallet-field">Tag (optional)
      <input type="text" maxLength={8} value={tag} onChange={(e) => { setTag(e.target.value); setError(''); }} placeholder="e.g. MON" disabled={acting} />
    </label>
    {error && <div className="wipe-error" style={{ marginBottom: '0.75rem' }}>{error}</div>}
    <div className="modal-buttons">
      <button onClick={onCancel} disabled={acting}>Cancel</button>
      <button className="gold" onClick={() => void submit()} disabled={acting || !name.trim()}>{acting ? <><Loader2 size={15} className="spin" /> Creating…</> : <><Plus size={15} /> Create {kind === 'clan' ? 'Clan' : 'Team'}</>}</button>
    </div>
  </>;
}

const statusClass = (status: string) =>
  status === 'banned' ? 'red' : status === 'shadow_banned' ? 'amber' : status === 'restricted' || status === 'suspended' ? 'amber' : status === 'investigating' ? 'gold' : 'green';

const formatStatus = (status: string) => {
  switch (status) {
    case 'banned': return 'Banned';
    case 'shadow_banned': return 'Shadow banned';
    case 'restricted': return 'Blocked';
    case 'suspended': return 'Suspended';
    case 'investigating': return 'Investigating';
    default: return 'Active';
  }
};

const formatRole = (role: string) => {
  switch (role) {
    case 'owner': return 'Owner';
    case 'admin': return 'Admin';
    default: return 'Player';
  }
};

const roleClass = (role: string) => (role === 'owner' ? 'gold' : role === 'admin' ? 'gold' : 'green');

const STATUS_ACTIONS = {
  ban: { status: 'banned', on: 'Ban Player', off: 'Unban Player', reason: 'Banned by admin' },
  block: { status: 'restricted', on: 'Block Player', off: 'Unblock Player', reason: 'Blocked by admin' },
  suspend: { status: 'suspended', on: 'Suspend Account', off: 'Unsuspend Account', reason: 'Account suspended by admin' },
} as const;
type StatusActionKey = keyof typeof STATUS_ACTIONS;

const statusToggle = (user: AdminUser, key: StatusActionKey): StatusConfirm => {
  const action = STATUS_ACTIONS[key];
  const active = user.status === action.status;
  return { user, newStatus: active ? 'active' : action.status, label: active ? action.off : action.on, reason: active ? '' : action.reason };
};

const symbol = (user: AdminUser) => (user.currency === 'USD' ? "$" : 'R');
const currentBalance = (user: AdminUser) => (user.currency === 'USD' ? user.wallet_balance_usd : user.wallet_balance);

export default function PlayerProfilesPage({ users, onNotice, onUserUpdated, isOwner, onUserDeleted, initialPlayer, onInitialPlayerOpened }: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [profileOpen, setProfileOpen] = useState<AdminUser | null>(null);
  const [detail, setDetail] = useState<ProfileDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [roleConfirm, setRoleConfirm] = useState<RoleConfirm>(null);
  const [statusConfirm, setStatusConfirm] = useState<StatusConfirm>(null);
  const [statsConfirm, setStatsConfirm] = useState<StatsResetConfirm>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [statsCode, setStatsCode] = useState('');
  const [statsStep, setStatsStep] = useState<'idle' | 'confirm' | 'running'>('idle');
  const [statsError, setStatsError] = useState('');
  const [acting, setActing] = useState(false);
  const [walletConfirm, setWalletConfirm] = useState<WalletConfirm>(null);
  const [walletAmount, setWalletAmount] = useState('');
  const [walletReason, setWalletReason] = useState('');
  const [walletError, setWalletError] = useState('');
  const [groupModal, setGroupModal] = useState<GroupModal>(null);
  const [referral, setReferral] = useState<{ code: string; isActive: boolean; totalEarnings: number; referredCount: number; referredUsers: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> } | null>(null);
  const [referralBusy, setReferralBusy] = useState(false);
  const [referralCopied, setReferralCopied] = useState(false);

  const playerOnly = useMemo(() => users.filter((u) => u.role !== 'owner'), [users]);

  const visibleUsers = useMemo(() => playerOnly.filter((user) => {
    const query = search.toLowerCase().trim();
    const matchesSearch = !query || [user.display_name, user.player_id ?? '', user.email, user.country ?? '', user.username ?? ''].some((value) => value.toLowerCase().includes(query));
    const matchesStatus = statusFilter === 'all' || user.status === statusFilter;
    const matchesRole = roleFilter === 'all' || user.role === roleFilter;
    return matchesSearch && matchesStatus && matchesRole;
  }), [playerOnly, search, statusFilter, roleFilter]);

  const counts = useMemo(() => ({
    total: playerOnly.length,
    active: playerOnly.filter((u) => u.status === 'active').length,
    suspended: playerOnly.filter((u) => u.status !== 'active').length,
    admins: playerOnly.filter((u) => u.role === 'admin').length,
  }), [playerOnly]);

  const loadProfileDetail = useCallback(async (user: AdminUser) => {
    setDetailLoading(true);
    setDetail(null);
    const [postsRes, walletRes, withdrawalRes, clanContribRes, teamContribRes, distributionsRes, entriesRes, ownedClanRes, ownedTeamRes, clanMemberRes, teamMemberRes, friendCountRes] = await Promise.all([
      supabase.from('community_posts').select('id, body, created_at').or(`owner_id.eq.${user.id},user_id.eq.${user.id}`).order('created_at', { ascending: false }).limit(20),
      supabase.from('wallet_transactions').select('id, title, amount, direction, occurred_at, currency, created_at, tag').eq('user_id', user.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('withdrawal_requests').select('id, amount, currency, status, requested_at, updated_at').eq('user_id', user.id).order('requested_at', { ascending: false }).limit(100),
      supabase.from('clan_wallet_contributions').select('id, amount, reason, created_at, payer_currency').eq('user_id', user.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('team_wallet_contributions').select('id, amount, reason, created_at, payer_currency').eq('user_id', user.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('wallet_distributions').select('id, amount, created_at, source_type').eq('to_user_id', user.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('player_tournament_entries').select('id, tournament_id, joined_at').eq('user_id', user.id).order('joined_at', { ascending: false }).limit(100),
      supabase.from('community_clans').select('id, name, tag').eq('owner_id', user.id).maybeSingle(),
      supabase.from('community_teams').select('id, name, tag').eq('owner_id', user.id).maybeSingle(),
      supabase.from('clan_members').select('clan_id').eq('user_id', user.id).limit(1),
      supabase.from('strike_squad_members').select('team_id').eq('user_id', user.id).limit(1),
      supabase.from('friend_requests').select('id', { count: 'exact', head: true }).or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`).eq('status', 'accepted'),
    ]);

    const entries = (entriesRes.data ?? []) as Array<{ id: string; tournament_id: string; joined_at: string }>;
    const tournamentIds = [...new Set(entries.map((entry) => entry.tournament_id))];
    const tournamentsRes = tournamentIds.length > 0 ? await supabase.from('homepage_tournaments').select('id, title, tournament_type, mode').in('id', tournamentIds) : { data: [], error: null };
    const tournamentRows = (tournamentsRes.data ?? []) as Array<{ id: string; title: string; tournament_type?: string; mode?: string }>;
    const tournamentById = new Map(tournamentRows.map((row) => [row.id, row]));
    const entryRows = entries.map((entry) => ({ id: entry.id, joined_at: entry.joined_at, tournament_title: tournamentById.get(entry.tournament_id)?.title ?? 'Unknown tournament', mode: tournamentById.get(entry.tournament_id)?.tournament_type ?? tournamentById.get(entry.tournament_id)?.mode ?? 'Tournament' }));

    const transactions: ProfileDetail['transactions'] = [
      ...((walletRes.data ?? []) as Array<{ id: string; title: string; amount: number; direction: string; occurred_at: string; currency: string; created_at: string; tag: string | null }>).map((tx) => ({ id: tx.id, title: tx.title, amount: Number(tx.amount), currency: tx.currency === 'USD' ? 'USD' as const : 'ZAR' as const, status: 'successful', type: tx.tag ?? 'Wallet transaction', date: tx.occurred_at || tx.created_at, direction: tx.direction, stoppable: false })),
      ...((withdrawalRes.data ?? []) as Array<{ id: string; amount: number; currency: string; status: string; requested_at: string; updated_at: string }>).map((tx) => ({ id: tx.id, title: 'Withdrawal', amount: Number(tx.amount), currency: tx.currency === 'USD' ? 'USD' as const : 'ZAR' as const, status: tx.status, type: 'Withdrawal', date: tx.requested_at, direction: 'debit', stoppable: tx.status === 'pending' || tx.status === 'approved' })),
      ...((clanContribRes.data ?? []) as Array<{ id: string; amount: number; reason: string; created_at: string; payer_currency: string | null }>).map((tx) => ({ id: tx.id, title: tx.reason, amount: Number(tx.amount), currency: tx.payer_currency === 'USD' ? 'USD' as const : 'ZAR' as const, status: 'successful', type: 'Clan contribution', date: tx.created_at, direction: 'debit', stoppable: false })),
      ...((teamContribRes.data ?? []) as Array<{ id: string; amount: number; reason: string; created_at: string; payer_currency: string | null }>).map((tx) => ({ id: tx.id, title: tx.reason, amount: Number(tx.amount), currency: tx.payer_currency === 'USD' ? 'USD' as const : 'ZAR' as const, status: 'successful', type: 'Team contribution', date: tx.created_at, direction: 'debit', stoppable: false })),
      ...((distributionsRes.data ?? []) as Array<{ id: string; amount: number; created_at: string; source_type: string }>).map((tx) => ({ id: tx.id, title: `${tx.source_type} distribution`, amount: Number(tx.amount), currency: user.currency === 'USD' ? 'USD' as const : 'ZAR' as const, status: 'successful', type: 'Distribution / winnings', date: tx.created_at, direction: 'credit', stoppable: false })),
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const ownedClan = ownedClanRes.data as { id: string; name: string; tag: string | null } | null;
    const ownedTeam = ownedTeamRes.data as { id: string; name: string; tag: string | null } | null;
    const memberClanId = (clanMemberRes.data as Array<{ clan_id: string }> | null)?.[0]?.clan_id;
    const memberTeamId = (teamMemberRes.data as Array<{ team_id: string }> | null)?.[0]?.team_id;
    const memberClanRes = !ownedClan && memberClanId ? await supabase.from('community_clans').select('id, name, tag').eq('id', memberClanId).maybeSingle() : null;
    const memberTeamRes = !ownedTeam && memberTeamId ? await supabase.from('community_teams').select('id, name, tag').eq('id', memberTeamId).maybeSingle() : null;
    const memberClan = (memberClanRes?.data ?? null) as { id: string; name: string; tag: string | null } | null;
    const memberTeam = (memberTeamRes?.data ?? null) as { id: string; name: string; tag: string | null } | null;
    const clanRow: GroupRow | null = ownedClan ? { ...ownedClan, role: 'Owner' } : memberClan ? { ...memberClan, role: 'Member' } : null;
    const teamRow: GroupRow | null = ownedTeam ? { ...ownedTeam, role: 'Owner' } : memberTeam ? { ...memberTeam, role: 'Member' } : null;
    setDetail({ posts: (postsRes.data ?? []) as Array<{ id: string; body: string; created_at: string }>, entries: entryRows, transactions, clan: clanRow, team: teamRow, friends: friendCountRes.count ?? 0, matches: Number(user.matches ?? 0), wins: Number(user.wins ?? 0) });
    setDetailLoading(false);
  }, []);

  const loadReferral = useCallback(async (playerId: string) => {
    const res = await supabase.rpc('get_referral_details', { p_player_id: playerId });
    if (!res.error && res.data) {
      const raw = res.data as Array<{ referral_code: string; is_active: boolean; total_earnings: number; referred_count: number; referred_users: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> }> | { referral_code: string; is_active: boolean; total_earnings: number; referred_count: number; referred_users: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> };
      const d = Array.isArray(raw) ? raw[0] : raw;
      if (d?.referral_code) {
        setReferral({ code: d.referral_code, isActive: d.is_active, totalEarnings: Number(d.total_earnings), referredCount: Number(d.referred_count), referredUsers: d.referred_users ?? [] });
      } else { setReferral(null); }
    } else { setReferral(null); }
  }, []);

  useEffect(() => {
    if (profileOpen) void loadProfileDetail(profileOpen);
    if (profileOpen) {
      void loadReferral(profileOpen.id);
    } else { setReferral(null); }
  }, [profileOpen, loadProfileDetail, loadReferral]);

  useEffect(() => {
    if (!profileOpen) return undefined;
    const playerId = profileOpen.id;
    const channel = supabase.channel(`referral-details-${playerId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'referral_earnings', filter: `referrer_id=eq.${playerId}` }, () => { void loadReferral(playerId); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'referral_links', filter: `referrer_id=eq.${playerId}` }, () => { void loadReferral(playerId); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [profileOpen, loadReferral]);

  useEffect(() => {
    if (!initialPlayer) return;
    setProfileOpen(initialPlayer);
    onInitialPlayerOpened?.();
  }, [initialPlayer, onInitialPlayerOpened]);

  const closeProfile = () => { setProfileOpen(null); setDetail(null); };
  const handlePlayerDeleted = (playerId: string) => {
    setDeleteTarget(null);
    closeProfile();
    onUserDeleted(playerId);
    onNotice('Player account permanently deleted.');
  };

  const stopTransaction = async (user: AdminUser, requestId: string) => {
    setActing(true);
    const result = await supabase.rpc('admin_stop_player_transaction', { p_request_id: requestId });
    setActing(false);
    if (result.error || !result.data) {
      onNotice('That transaction could not be stopped.');
      return;
    }
    onNotice(`${user.display_name}'s transaction has been stopped.`);
    if (profileOpen) void loadProfileDetail(profileOpen);
  };

  const applyRoleChange = async () => {
    if (!roleConfirm) return;
    setActing(true);
    const result = await supabase.rpc('admin_set_player_role', { p_target_id: roleConfirm.user.id, p_role: roleConfirm.newRole });
    setActing(false);
    if (result.error) { onNotice('The role could not be updated.'); return; }
    const data = result.data as { success: boolean; message?: string } | null;
    if (data && !data.success) { onNotice(data.message ?? 'The role could not be updated.'); return; }
    const updated = { ...roleConfirm.user, role: roleConfirm.newRole };
    onUserUpdated(updated);
    setProfileOpen(updated);
    onNotice(`${roleConfirm.user.display_name} is now ${formatRole(roleConfirm.newRole)}.`);
    setRoleConfirm(null);
  };

  const applyStatusChange = async () => {
    if (!statusConfirm) return;
    setActing(true);
    const result = await supabase.rpc('admin_set_player_status', { p_target_id: statusConfirm.user.id, p_status: statusConfirm.newStatus, p_ban_reason: statusConfirm.reason });
    setActing(false);
    if (result.error) { onNotice('The account status could not be updated.'); return; }
    const updated = { ...statusConfirm.user, status: statusConfirm.newStatus };
    onUserUpdated(updated);
    setProfileOpen(updated);
    onNotice(`${statusConfirm.user.display_name} is now ${formatStatus(statusConfirm.newStatus)}.`);
    setStatusConfirm(null);
  };

  const openWalletAdjust = (user: AdminUser, direction: 'credit' | 'debit') => { setWalletConfirm({ user, direction }); setWalletAmount(''); setWalletReason(''); setWalletError(''); };
  const closeWalletAdjust = () => { if (acting) return; setWalletConfirm(null); };

  const applyWalletAdjustment = async () => {
    if (!walletConfirm) return;
    const amount = Number(walletAmount);
    if (!Number.isFinite(amount) || amount <= 0) { setWalletError('Enter an amount greater than zero.'); return; }
    const target = walletConfirm.user;
    setActing(true); setWalletError('');
    const result = await supabase.rpc('admin_adjust_player_wallet', { p_target_id: target.id, p_direction: walletConfirm.direction, p_amount: amount, p_reason: walletReason.trim() });
    setActing(false);
    if (result.error) {
      setWalletError(result.error.message.includes('Cannot reduce') ? 'Cannot reduce more than the current balance.' : 'The wallet could not be updated. Nothing was changed.');
      return;
    }
    const newBalance = Number(result.data);
    const updated = target.currency === 'USD' ? { ...target, wallet_balance_usd: newBalance } : { ...target, wallet_balance: newBalance };
    onUserUpdated(updated);
    setProfileOpen(updated);
    onNotice(`${symbol(target)}${amount.toLocaleString()} ${walletConfirm.direction === 'credit' ? 'credited to' : 'reduced from'} ${target.display_name}'s wallet.`);
    setWalletConfirm(null);
    void loadProfileDetail(updated);
  };

  const openStatsReset = (user: AdminUser) => { setStatsConfirm({ user }); setStatsCode(''); setStatsStep('idle'); setStatsError(''); };
  const closeStatsReset = () => { if (acting) return; setStatsConfirm(null); setStatsCode(''); setStatsStep('idle'); setStatsError(''); };

  const verifyStatsCode = () => {
    setStatsError('');
    if (statsCode.trim() !== STATS_RESET_CODE) { setStatsError('Incorrect authorization code. No stats were reset.'); return; }
    setStatsStep('confirm');
  };

  const scrollToMatches = () => document.getElementById('player-stats-overview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const runStatsReset = async () => {
    if (!statsConfirm) return;
    setActing(true); setStatsStep('running'); setStatsError('');
    const result = await supabase.rpc('admin_reset_player_stats', { p_target_id: statsConfirm.user.id, p_code: statsCode.trim() });
    setActing(false);
    if (result.error) { setStatsStep('confirm'); setStatsError('The stats reset failed. No stats were changed.'); return; }
    const data = result.data as { success: boolean; reset_count: number; message?: string } | null;
    if (data && data.success) {
      onNotice(`${statsConfirm.user.display_name}'s stats have been reset to defaults.`);
      const zeroed = { ...statsConfirm.user, earnings: 0 };
      onUserUpdated(zeroed);
      setProfileOpen(zeroed);
      void loadProfileDetail(zeroed);
      setStatsConfirm(null);
    }
    else { setStatsStep('confirm'); setStatsError((data && data.message) || 'The stats reset failed.'); }
  };

  const walletBalance = walletConfirm ? currentBalance(walletConfirm.user) : 0;
  const walletAmountValue = Number(walletAmount);
  const walletAmountValid = Number.isFinite(walletAmountValue) && walletAmountValue > 0;
  const walletOverBalance = walletConfirm?.direction === 'debit' && walletAmountValid && walletAmountValue > walletBalance;
  const walletProjected = walletConfirm?.direction === 'debit'
    ? walletBalance - (walletAmountValid ? walletAmountValue : 0)
    : walletBalance + (walletAmountValid ? walletAmountValue : 0);

  const groupInfo = groupModal ? (groupModal.kind === 'clan' ? detail?.clan : detail?.team) : null;

  return <div className="admin-page-table player-profiles-page">
    <div className="page-table-header">
      <h3>Player Profiles</h3>
      <span>{visibleUsers.length} of {counts.total} players</span>
    </div>

    <div className="player-profiles-stats">
      <div className="pp-stat-card"><UserRound size={18} /><b>{counts.total}</b><small>Total players</small></div>
      <div className="pp-stat-card green"><ShieldCheck size={18} /><b>{counts.active}</b><small>Active</small></div>
      <div className="pp-stat-card red"><ShieldOff size={18} /><b>{counts.suspended}</b><small>Suspended</small></div>
      <div className="pp-stat-card gold"><Crown size={18} /><b>{counts.admins}</b><small>Admins</small></div>
    </div>

    <div className="player-management-toolbar">
      <label><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, Player ID, email, country, game tag" /></label>
      <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
        <option value="all">All statuses</option>
        <option value="active">Active</option>
        <option value="banned">Banned</option>
        <option value="shadow_banned">Shadow banned</option>
        <option value="restricted">Blocked</option>
        <option value="suspended">Suspended</option>
        <option value="investigating">Investigating</option>
      </select>
      <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
        <option value="all">All roles</option>
        <option value="player">Players</option>
        <option value="admin">Admins</option>
      </select>
    </div>

    <div className="admin-table-wrap">
      <table>
        <thead><tr><th>Player</th><th>Player ID</th><th>Country</th><th>Role</th><th>Status</th><th>Wallet</th><th>Actions</th></tr></thead>
        <tbody>
          {visibleUsers.length === 0 && <tr><td colSpan={7} className="pp-empty-row">No players match your filters.</td></tr>}
          {visibleUsers.map((user) => <tr key={user.id}>
            <td><div className="table-game"><span className="risk-avatar-sm">{user.display_name.slice(0, 2).toUpperCase()}</span><div><button className="player-name-link" onClick={() => setProfileOpen(user)}>{user.display_name}</button><small>{user.country ?? 'Region not set'}</small></div></div></td>
            <td><button className="player-id-link" onClick={() => setProfileOpen(user)}>{user.player_id ?? 'Not assigned'}</button></td>
            <td><span className="pp-country"><MapPin size={11} /> {user.country ?? '—'}</span></td>
            <td><span className={`status-pill ${roleClass(user.role)}`}>{formatRole(user.role)}</span></td>
            <td><span className={`status-pill ${statusClass(user.status)}`}>{formatStatus(user.status)}</span></td>
            <td><span className="pp-wallet">{symbol(user)}{currentBalance(user).toLocaleString()}</span></td>
            <td><div className="pp-row-actions">
              <button title="View full profile" aria-label={`View profile for ${user.display_name}`} onClick={() => setProfileOpen(user)}><Activity size={13} /></button>
              {user.status === 'active' ? (
                <button title="Suspend account" className="pp-suspend-btn" onClick={() => setStatusConfirm({ user, newStatus: 'suspended', label: 'Suspend Account', reason: 'Account suspended by admin' })}><Gavel size={13} /> Suspend</button>
              ) : (
                <button title="Reactivate account" className="pp-activate-btn" onClick={() => setStatusConfirm({ user, newStatus: 'active', label: 'Reactivate', reason: '' })}><ShieldCheck size={13} /> Activate</button>
              )}
              {user.role === 'player' ? (
                <button title="Promote to admin" className="pp-promote-btn" onClick={() => setRoleConfirm({ user, newRole: 'admin' })}><UserCog size={13} /> Make Admin</button>
              ) : (
                <button title="Demote to player" className="pp-demote-btn" onClick={() => setRoleConfirm({ user, newRole: 'player' })}><UserRound size={13} /> Demote</button>
              )}
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>

    {profileOpen && <div className="admin-player-profile-page">
      <div className="admin-player-profile-topbar"><button className="admin-profile-back" onClick={closeProfile}><X size={17} /> Back to Player Profiles</button><span>LIVE PLAYER RECORD</span></div>
      <div className="admin-player-profile-hero">
        <div className="profile-full-header">
          <span className="risk-avatar-sm">{profileOpen.display_name.slice(0, 2).toUpperCase()}</span>
          <div><p className="admin-profile-eyebrow">PLAYER PROFILE</p><h3>{profileOpen.display_name}</h3><p>{profileOpen.player_id ?? 'No Player ID'} · {profileOpen.country ?? 'Region not set'}</p></div>
          <span className={`status-pill ${roleClass(profileOpen.role)}`}>{formatRole(profileOpen.role)}</span>
        </div>
      </div>
      <div className="profile-full-meta">
        <span><Globe2 size={17} /><b>Region</b><strong>{profileOpen.country ?? 'Not set'}</strong></span>
        <span><CircleDollarSign size={17} /><b>Currency</b><strong>{profileOpen.currency ?? 'ZAR'}</strong></span>
        <span><ShieldCheck size={17} /><b>Status</b><strong className={statusClass(profileOpen.status)}>{formatStatus(profileOpen.status)}</strong></span>
        <span><CalendarDays size={17} /><b>Joined</b><strong>{new Date(profileOpen.created_at).toLocaleDateString()}</strong></span>
        <span><Wallet size={17} /><b>Wallet</b><strong>{symbol(profileOpen)}{(profileOpen.currency === 'USD' ? profileOpen.wallet_balance_usd : profileOpen.wallet_balance).toLocaleString()}</strong></span>
        <span><BarChart3 size={17} /><b>Earnings</b><strong>{symbol(profileOpen)}{profileOpen.earnings.toLocaleString()}</strong></span>
      </div>

      <div className="pp-action-bar">
        <button className="pp-bar-btn suspend" onClick={() => setStatusConfirm(statusToggle(profileOpen, 'ban'))}><Gavel size={14} /> {profileOpen.status === 'banned' ? STATUS_ACTIONS.ban.off : STATUS_ACTIONS.ban.on}</button>
        <button className="pp-bar-btn suspend" onClick={() => setStatusConfirm(statusToggle(profileOpen, 'block'))}><ShieldOff size={14} /> {profileOpen.status === 'restricted' ? STATUS_ACTIONS.block.off : STATUS_ACTIONS.block.on}</button>
        <button className="pp-bar-btn suspend" onClick={() => setStatusConfirm(statusToggle(profileOpen, 'suspend'))}><Shield size={14} /> {profileOpen.status === 'suspended' ? STATUS_ACTIONS.suspend.off : STATUS_ACTIONS.suspend.on}</button>
        {profileOpen.role === 'player' ? (
          <button className="pp-bar-btn promote" onClick={() => setRoleConfirm({ user: profileOpen, newRole: 'admin' })}><UserCog size={14} /> Promote to Admin</button>
        ) : (
          <button className="pp-bar-btn demote" onClick={() => setRoleConfirm({ user: profileOpen, newRole: 'player' })}><UserRound size={14} /> Demote to Player</button>
        )}
        {profileOpen.role !== 'owner' && (
          <button className="pp-bar-btn suspend" onClick={() => openStatsReset(profileOpen)}><RotateCcw size={14} /> Reset Stats</button>
        )}
        {isOwner && profileOpen.role === 'player' && <button className="pp-bar-btn suspend" onClick={() => setDeleteTarget(profileOpen)}><Trash2 size={14} /> Delete Account</button>}
        <button className="pp-bar-btn credit" onClick={() => openWalletAdjust(profileOpen, 'credit')}><Plus size={14} /> Credit Wallet</button>
        <button className="pp-bar-btn reduce" onClick={() => openWalletAdjust(profileOpen, 'debit')}><Minus size={14} /> Reduce Wallet</button>
        {detail && (detail.clan
          ? <button className="pp-bar-btn matches" onClick={() => setGroupModal({ kind: 'clan', mode: 'mine' })}><Crown size={14} /> My Clan</button>
          : <button className="pp-bar-btn matches" onClick={() => setGroupModal({ kind: 'clan', mode: 'create' })}><Crown size={14} /> Create Clan</button>)}
        {detail && (detail.team
          ? <button className="pp-bar-btn matches" onClick={() => setGroupModal({ kind: 'team', mode: 'mine' })}><Users size={14} /> My Team</button>
          : <button className="pp-bar-btn matches" onClick={() => setGroupModal({ kind: 'team', mode: 'create' })}><Users size={14} /> Create Team</button>)}
        <button className="pp-bar-btn matches" onClick={scrollToMatches}><Trophy size={14} /> Matches Played</button>
      </div>

      {profileOpen && <div className="profile-full-section referral-section" style={{ marginTop: '16px' }}>
        <h4><Share2 size={16} /> Referral Program <span className="referral-rate-badge">3.5% COMMISSION</span></h4>
        {!referral ? (
          <div className="referral-empty-row">
            <p className="profile-empty" style={{ margin: 0 }}>No referral link generated.</p>
            <button className="pp-bar-btn credit" disabled={referralBusy} onClick={async () => {
              setReferralBusy(true);
              const res = await supabase.rpc('generate_referral_link', { p_player_id: profileOpen.id });
              setReferralBusy(false);
              if (res.error) { onNotice('Could not generate referral link.'); return; }
              const code = res.data as string;
              setReferral({ code, isActive: false, totalEarnings: 0, referredCount: 0, referredUsers: [] });
              onNotice(`Referral code ${code} generated for ${profileOpen.display_name}.`);
            }}><Share2 size={14} /> Generate Link</button>
          </div>
        ) : (
          <div className="referral-detail-grid">
            <div className="referral-info-row">
              <div className="referral-code-box">
                <small>REFERRAL CODE</small>
                <code>{referral.code}</code>
              </div>
              <div className="referral-link-box">
                <small>DOWNLOAD LINK (shares to new users)</small>
                <div className="referral-link-row">
                  <input readOnly value={`https://www.mediafire.com/file/3g7vvkhvn83v0jm/app-release.apk/file?ref=${referral.code}`} onClick={(e) => e.currentTarget.select()} />
                  <button className="pp-bar-btn" onClick={() => { void navigator.clipboard.writeText(`https://www.mediafire.com/file/3g7vvkhvn83v0jm/app-release.apk/file?ref=${referral.code}`); setReferralCopied(true); setTimeout(() => setReferralCopied(false), 2000); }}><Copy size={14} /> {referralCopied ? 'Copied!' : 'Copy'}</button>
                </div>
              </div>
              <span className={`status-pill ${referral.isActive ? 'green' : 'scheduled'}`}>{referral.isActive ? 'Active' : 'Inactive'}</span>
            </div>
            <div className="referral-stats-row">
              <div className="referral-stat"><Wallet size={15} /><b>{profileOpen.currency === 'USD' ? '$' : 'R'}{referral.totalEarnings.toLocaleString()}</b><small>Total Earnings</small></div>
              <div className="referral-stat"><Users size={15} /><b>{referral.referredCount}</b><small>Referred Users</small></div>
              <div className="referral-stat"><Download size={15} /><b>{referral.referredUsers.reduce((sum, u) => sum + u.withdrawal_count, 0)}</b><small>Withdrawals</small></div>
            </div>
            <div className="referral-actions-row">
              <button className={`pp-bar-btn ${referral.isActive ? 'reduce' : 'credit'}`} disabled={referralBusy} onClick={async () => {
                setReferralBusy(true);
                const res = await supabase.rpc('set_referral_link_active', { p_player_id: profileOpen.id, p_active: !referral.isActive });
                setReferralBusy(false);
                if (res.error) { onNotice('Could not update referral link.'); return; }
                setReferral({ ...referral, isActive: !referral.isActive });
                onNotice(`Referral link ${!referral.isActive ? 'activated' : 'deactivated'} for ${profileOpen.display_name}.`);
              }}>{referral.isActive ? 'Deactivate' : 'Activate'} Link</button>
              <button className="pp-bar-btn" onClick={() => { void navigator.clipboard.writeText(`https://www.mediafire.com/file/3g7vvkhvn83v0jm/app-release.apk/file?ref=${referral.code}`); setReferralCopied(true); setTimeout(() => setReferralCopied(false), 2000); }}><Copy size={14} /> Copy Link</button>
              <button className="pp-bar-btn" disabled={referralBusy} onClick={async () => {
                setReferralBusy(true);
                const res = await supabase.rpc('regenerate_referral_link', { p_player_id: profileOpen.id });
                setReferralBusy(false);
                if (res.error) { onNotice('Could not regenerate referral link.'); return; }
                const newCode = res.data as string;
                setReferral({ ...referral, code: newCode });
                onNotice(`Referral link regenerated. New code: ${newCode}`);
              }}><RefreshCw size={14} /> Regenerate</button>
            </div>
            {referral.referredUsers.length > 0 && <div className="referral-users-list">
              <h5>Referred Users</h5>
              {referral.referredUsers.map((u) => <div key={u.player_id ?? u.username} className="referral-user-row">
                <span className="referral-user-name"><UserRound size={13} /> {u.username}</span>
                <span className="referral-user-id">{u.player_id ?? '—'}</span>
                <span className="referral-user-earnings">{u.earnings > 0 ? `R${u.earnings.toLocaleString()}` : 'No earnings'}</span>
                <span className="referral-user-withdrawals">{u.withdrawal_count} withdrawal{u.withdrawal_count === 1 ? '' : 's'}</span>
              </div>)}
            </div>}
          </div>
        )}
      </div>}

      {detailLoading ? <div className="profile-full-loading">Loading full profile…</div> : detail && <>
        <div className="profile-full-section" id="player-stats-overview">
          <h4><BarChart3 size={16} /> Stats Overview</h4>
          <div className="player-summary-grid">
            <span><b>Total</b><strong>{detail.matches}</strong></span>
            <span><b>Won</b><strong>{detail.wins}</strong></span>
            <span><b>Lost</b><strong>{Math.max(0, detail.matches - detail.wins)}</strong></span>
            <span><b>Win Rate</b><strong>{detail.matches > 0 ? Math.round((detail.wins / detail.matches) * 100) : 0}%</strong></span>
          </div>
        </div>
        <div className="profile-full-section">
          <h4><Wallet size={16} /> Complete Transaction History</h4>
          {detail.transactions.length === 0 ? <p className="profile-empty">No transactions recorded.</p> : (
            <div className="profile-transaction-list">
              {detail.transactions.map((tx) => (
                <div key={`${tx.type}-${tx.id}`} className="profile-transaction-row">
                  <span><b>{tx.type}</b><small>{tx.title}</small></span>
                  <strong className={tx.direction === 'credit' || tx.direction === 'in' ? 'green-text' : 'red-text'}>
                    {tx.direction === 'credit' || tx.direction === 'in' ? '+' : '-'}{tx.currency === 'USD' ? '$' : 'R'}{tx.amount.toLocaleString()}
                  </strong>
                  <span className={`status-pill ${tx.status === 'successful' ? 'green' : tx.status === 'declined' ? 'red' : 'amber'}`}>{tx.status}</span>
                  <small>{new Date(tx.date).toLocaleString()}</small>
                  {tx.stoppable && <button className="stop-transaction-button" onClick={() => void stopTransaction(profileOpen, tx.id)}><CircleStop size={13} /> Stop</button>}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="profile-full-section">
          <h4><Trophy size={16} /> Tournament Entries</h4>
          {detail.entries.length === 0 ? <p className="profile-empty">No tournament entries.</p> : (
            <div className="profile-entry-list">
              {detail.entries.map((entry) => (
                <div key={entry.id} className="profile-entry-row"><span>{entry.tournament_title} · {entry.mode}</span><small>{new Date(entry.joined_at).toLocaleDateString()}</small></div>
              ))}
            </div>
          )}
        </div>
        <div className="profile-full-section">
          <h4><Activity size={16} /> Community Posts</h4>
          {detail.posts.length === 0 ? <p className="profile-empty">No posts yet.</p> : (
            <div className="profile-post-list">
              {detail.posts.map((p) => (
                <div key={p.id} className="profile-post-row"><span>{p.body.slice(0, 120)}{p.body.length > 120 ? '…' : ''}</span><small>{new Date(p.created_at).toLocaleDateString()}</small></div>
              ))}
            </div>
          )}
        </div>
        <div className="profile-full-section profile-clan-team">
          <div><h4>Clan</h4>{detail.clan ? <div className="profile-group-card"><b>{detail.clan.name}</b>{detail.clan.tag && <small>Tag: {detail.clan.tag}</small>}</div> : <p className="profile-empty">No clan.</p>}</div>
          <div><h4>Team</h4>{detail.team ? <div className="profile-group-card"><b>{detail.team.name}</b>{detail.team.tag && <small>Tag: {detail.team.tag}</small>}</div> : <p className="profile-empty">No team.</p>}</div>
        </div>
      </>}
    </div>}
    {roleConfirm && <div className="command-modal-backdrop"><div className="command-modal pp-confirm-modal">
      <button className="modal-close" onClick={() => { if (!acting) setRoleConfirm(null); }}><X size={17} /></button>
      <div className="modal-icon"><UserCog size={21} /></div>
      <h3>{roleConfirm.newRole === 'admin' ? 'Promote to Admin' : 'Demote to Player'}</h3>
      <p>{roleConfirm.newRole === 'admin'
        ? `${roleConfirm.user.display_name} will gain admin privileges and access to the admin dashboard.`
        : `${roleConfirm.user.display_name} will lose admin privileges and return to a standard player account.`}</p>
      <div className="modal-target">Target: <b>{roleConfirm.user.display_name}</b></div>
      <div className="modal-buttons">
        <button onClick={() => setRoleConfirm(null)} disabled={acting}>Cancel</button>
        <button className="gold" onClick={() => void applyRoleChange()} disabled={acting}>{acting ? <><Loader2 size={15} className="spin" /> Saving…</> : <><BadgeCheck size={15} /> Confirm</>}</button>
      </div>
    </div></div>}

    {statusConfirm && <div className="command-modal-backdrop"><div className="command-modal pp-confirm-modal">
      <button className="modal-close" onClick={() => { if (!acting) setStatusConfirm(null); }}><X size={17} /></button>
      <div className="modal-icon"><Shield size={21} /></div>
      <h3>{statusConfirm.label}</h3>
      <p>{statusConfirm.newStatus === 'active'
        ? `${statusConfirm.user.display_name} will be reactivated and can use the platform again.`
        : `${statusConfirm.user.display_name} will be ${formatStatus(statusConfirm.newStatus).toLowerCase()} and will have limited or no access.`}</p>
      <div className="modal-target">Target: <b>{statusConfirm.user.display_name}</b></div>
      <div className="modal-buttons">
        <button onClick={() => setStatusConfirm(null)} disabled={acting}>Cancel</button>
        <button className="gold" onClick={() => void applyStatusChange()} disabled={acting}>{acting ? <><Loader2 size={15} className="spin" /> Saving…</> : <><ShieldCheck size={15} /> Confirm</>}</button>
      </div>
    </div></div>}

    {walletConfirm && <div className="command-modal-backdrop"><div className="command-modal pp-confirm-modal" style={{ width: 'min(100% - 32px, 460px)' }}>
      <button className="modal-close" onClick={closeWalletAdjust}><X size={17} /></button>
      <div className="modal-icon">{walletConfirm.direction === 'credit' ? <Plus size={21} /> : <Minus size={21} />}</div>
      <h3>{walletConfirm.direction === 'credit' ? 'Credit Wallet' : 'Reduce Wallet'}</h3>
      <p>{walletConfirm.direction === 'credit'
        ? `Add money to ${walletConfirm.user.display_name}'s ${walletConfirm.user.currency ?? 'ZAR'} wallet. The credit is recorded in their transaction history.`
        : `Deduct money from ${walletConfirm.user.display_name}'s ${walletConfirm.user.currency ?? 'ZAR'} wallet. The reduction is recorded in their transaction history.`}</p>
      <div className="modal-target">Target: <b>{walletConfirm.user.display_name}</b></div>
      <label className="pp-wallet-field">Amount ({walletConfirm.user.currency ?? 'ZAR'})
        <input type="number" min="0.01" step="0.01" inputMode="decimal" value={walletAmount} onChange={(e) => { setWalletAmount(e.target.value); setWalletError(''); }} placeholder="0.00" disabled={acting} />
      </label>
      <label className="pp-wallet-field">Reason (optional)
        <input type="text" maxLength={200} value={walletReason} onChange={(e) => setWalletReason(e.target.value)} placeholder="e.g. Prize correction" disabled={acting} />
      </label>
      <div className="pp-wallet-summary">
        <span>Current balance<b>{symbol(walletConfirm.user)}{walletBalance.toLocaleString()}</b></span>
        <span>New balance<b>{symbol(walletConfirm.user)}{walletProjected.toLocaleString()}</b></span>
      </div>
      {(walletOverBalance || walletError) && <div className="wipe-error" style={{ marginBottom: '0.75rem' }}>{walletOverBalance ? 'Cannot reduce more than the current balance.' : walletError}</div>}
      <div className="modal-buttons">
        <button onClick={closeWalletAdjust} disabled={acting}>Cancel</button>
        <button className="gold" onClick={() => void applyWalletAdjustment()} disabled={!walletAmountValid || walletOverBalance || acting}>{acting ? <><Loader2 size={15} className="spin" /> Saving…</> : <>{walletConfirm.direction === 'credit' ? <Plus size={15} /> : <Minus size={15} />} Confirm {walletConfirm.direction === 'credit' ? 'credit' : 'reduction'}</>}</button>
      </div>
    </div></div>}

    {groupModal && <div className="command-modal-backdrop"><div className="command-modal pp-confirm-modal" style={{ width: 'min(100% - 32px, 460px)' }}>
      <button className="modal-close" onClick={() => { if (!acting) setGroupModal(null); }}><X size={17} /></button>
      <div className="modal-icon"><Users size={21} /></div>
      {groupModal.mode === 'create' && profileOpen ? (
        <CreateGroupForm
          kind={groupModal.kind}
          target={profileOpen}
          acting={acting}
          setActing={setActing}
          onCancel={() => setGroupModal(null)}
          onCreated={(name, tag) => {
            onNotice(`${groupModal.kind === 'clan' ? 'Clan' : 'Team'} "${name}" created for ${profileOpen.display_name}.`);
            setGroupModal(null);
            if (profileOpen) void loadProfileDetail(profileOpen);
          }}
        />
      ) : groupInfo ? <>
        <h3>{groupModal.kind === 'clan' ? 'My Clan' : 'My Team'}</h3>
        <p>{profileOpen?.display_name} is a {groupInfo.role === 'Owner' ? 'leader' : 'member'} of this {groupModal.kind}.</p>
        <div className="modal-target">Name: <b>{groupInfo.name}</b>{groupInfo.tag && <> · Tag: <b>{groupInfo.tag}</b></>}</div>
        <div className="modal-buttons"><button onClick={() => setGroupModal(null)}>Close</button></div>
      </> : <>
        <h3>No {groupModal.kind} found</h3>
        <div className="modal-buttons"><button onClick={() => setGroupModal(null)}>Close</button></div>
      </>}
    </div></div>}

    {deleteTarget && <DeletePlayerAccountModal player={deleteTarget} onClose={() => setDeleteTarget(null)} onDeleted={handlePlayerDeleted} />}
    {statsConfirm && <div className="command-modal-backdrop"><div className="command-modal pp-confirm-modal" style={{ width: 'min(100% - 32px, 460px)' }}>
      <button className="modal-close" onClick={closeStatsReset}><X size={17} /></button>
      <div className="modal-icon"><RotateCcw size={21} /></div>
      <h3>Reset Player Stats</h3>
      {statsStep === 'idle' && <>
        <p>This will reset <strong>{statsConfirm.user.display_name}</strong>'s level, tier, matches, wins, K/D ratio, and earnings to default values. <strong>Wallet balance and transactions will not be affected.</strong></p>
        <p style={{ marginTop: '0.75rem', color: '#9aa4b1', fontSize: '11px' }}>Enter the authorization code to continue.</p>
        <input type="text" value={statsCode} onChange={(e) => { setStatsCode(e.target.value); setStatsError(''); }} placeholder="Authorization code" style={{ width: '100%', height: '46px', margin: '0.5rem 0', padding: '0 0.875rem', border: '1px solid #8a652d', borderRadius: '8px', background: '#14090a', color: '#f7e0db', fontFamily: 'Inter, sans-serif', fontSize: '14px', letterSpacing: '0.5px', outline: 'none' }} />
        {statsError && <div className="wipe-error" style={{ marginBottom: '0.75rem' }}>{statsError}</div>}
        <div className="modal-buttons">
          <button onClick={closeStatsReset} disabled={acting}>Cancel</button>
          <button className="gold" onClick={verifyStatsCode} disabled={!statsCode.trim()}>Verify Code</button>
        </div>
      </>}
      {statsStep === 'confirm' && <>
        <div className="wipe-confirm-warning" style={{ margin: '0 0 1rem', padding: '1rem', border: '1px solid #c84a3e', borderRadius: '9px', background: 'rgba(200,74,62,.1)', color: '#f0a59a', fontSize: '12px', lineHeight: '1.5', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}><AlertTriangle size={20} style={{ flex: 'none', color: '#ef6b5e', marginTop: '1px' }} /><span>Code verified. This is your <strong style={{ color: '#ef6b5e' }}>final confirmation</strong>. {statsConfirm.user.display_name}'s stats will be reset to defaults. Wallet balances and transactions are not affected.</span></div>
        {statsError && <div className="wipe-error" style={{ marginBottom: '0.75rem' }}>{statsError}</div>}
        <div className="modal-buttons">
          <button onClick={() => setStatsStep('idle')} disabled={acting}>Back</button>
          <button className="wipe-confirm-btn" onClick={() => void runStatsReset()} disabled={acting}>{acting ? <><Loader2 size={15} className="spin" /> Resetting…</> : <><RotateCcw size={15} /> Confirm Reset</>}</button>
        </div>
      </>}
      {statsStep === 'running' && <div style={{ display: 'grid', placeItems: 'center', gap: '0.875rem', padding: '1.75rem 0', color: '#f0a59a', fontSize: '13px', textAlign: 'center' }}><Loader2 size={26} className="spin" /><span>Resetting player stats…</span></div>}
    </div></div>}
  </div>;
}
