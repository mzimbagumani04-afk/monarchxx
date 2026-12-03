import { Activity, Gavel, Search, Trophy, UserRound, Wallet, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { AdminUser } from './types';

type Props = {
  users: AdminUser[];
  banUser: (user: AdminUser) => void;
  shadowBanUser: (user: AdminUser) => void;
  updateUser: (user: AdminUser, status: string, message: string) => void;
};

type ProfileDetail = {
  posts: Array<{ id: string; body: string; created_at: string }>;
  walletTx: Array<{ id: string; title: string; amount: number; direction: string; occurred_at: string }>;
  entries: Array<{ id: string; tournament_id: string; joined_at: string; tournament_title: string }>;
  clan: { id: string; name: string; tag: string | null } | null;
  team: { id: string; name: string; tag: string | null } | null;
};

const statusClass = (status: string) => status === 'banned' ? 'red' : status === 'shadow_banned' ? 'amber' : status === 'restricted' ? 'amber' : status === 'investigating' ? 'gold' : 'green';

const formatStatus = (status: string) => {
  switch (status) {
    case 'banned': return 'Banned';
    case 'shadow_banned': return 'Shadow banned';
    case 'restricted': return 'Restricted';
    case 'investigating': return 'Investigating';
    default: return 'Active';
  }
};

export default function UsersPage({ users, banUser, shadowBanUser, updateUser }: Props) {
  const [search, setSearch] = useState('');
  const [currency, setCurrency] = useState('all');
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [profileOpen, setProfileOpen] = useState<AdminUser | null>(null);
  const [detail, setDetail] = useState<ProfileDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const visibleUsers = useMemo(() => users.filter((user) => {
    const query = search.toLowerCase().trim();
    const matchesSearch = !query || [user.display_name, user.player_id ?? '', user.email, user.country ?? ''].some((value) => value.toLowerCase().includes(query));
    return matchesSearch && (currency === 'all' || user.currency === currency);
  }), [users, search, currency]);

  const symbol = (user: AdminUser) => user.currency === 'USD' ? '$' : 'R';

  const loadProfileDetail = useCallback(async (user: AdminUser) => {
    setDetailLoading(true);
    setDetail(null);
    const [postsRes, walletRes, entriesRes, clanLinkRes, teamLinkRes, clansRes, teamsRes] = await Promise.all([
      supabase.from('community_posts').select('id, body, created_at').eq('owner_id', user.id).order('created_at', { ascending: false }).limit(20),
      supabase.from('wallet_transactions').select('id, title, amount, direction, occurred_at').order('occurred_at', { ascending: false }).limit(20),
      supabase.from('player_tournament_entries').select('id, tournament_id, joined_at').eq('user_id', user.id).order('joined_at', { ascending: false }).limit(20),
      supabase.from('clan_owners').select('clan_id').eq('user_id', user.id).maybeSingle(),
      supabase.from('team_owners').select('team_id').eq('user_id', user.id).maybeSingle(),
      supabase.from('community_clans').select('id, name, tag'),
      supabase.from('community_teams').select('id, name, tag'),
    ]);

    const entries = (entriesRes.data ?? []) as Array<{ id: string; tournament_id: string; joined_at: string }>;
    const tournamentIds = [...new Set(entries.map((e) => e.tournament_id))];
    const tournamentsRes = tournamentIds.length > 0
      ? await supabase.from('homepage_tournaments').select('id, title').in('id', tournamentIds)
      : { data: [], error: null };
    const titleById = Object.fromEntries(((tournamentsRes.data ?? []) as Array<{ id: string; title: string }>).map((t) => [t.id, t.title]));

    const clanLink = clanLinkRes.data as { clan_id: string } | null;
    const teamLink = teamLinkRes.data as { team_id: string } | null;
    const clans = (clansRes.data ?? []) as Array<{ id: string; name: string; tag: string | null }>;
    const teams = (teamsRes.data ?? []) as Array<{ id: string; name: string; tag: string | null }>;

    setDetail({
      posts: (postsRes.data ?? []) as Array<{ id: string; body: string; created_at: string }>,
      walletTx: (walletRes.data ?? []) as Array<{ id: string; title: string; amount: number; direction: string; occurred_at: string }>,
      entries: entries.map((e) => ({ ...e, tournament_title: titleById[e.tournament_id] ?? 'Unknown tournament' })),
      clan: clanLink ? clans.find((c) => c.id === clanLink.clan_id) ?? null : null,
      team: teamLink ? teams.find((t) => t.id === teamLink.team_id) ?? null : null,
    });
    setDetailLoading(false);
  }, []);

  useEffect(() => {
    if (profileOpen) void loadProfileDetail(profileOpen);
  }, [profileOpen, loadProfileDetail]);

  return <div className="admin-page-table">
    <div className="page-table-header">
      <h3>All Player Accounts</h3>
      <span>{visibleUsers.length} players</span>
    </div>
    <div className="player-management-toolbar"><label><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, Player ID, email, country" /></label><select value={currency} onChange={(event) => setCurrency(event.target.value)}><option value="all">All currencies</option><option value="ZAR">ZAR</option><option value="USD">USD</option></select></div>
    <div className="admin-table-wrap">
      <table>
        <thead><tr><th>Player</th><th>Player ID</th><th>Email</th><th>Country</th><th>Currency</th><th>Status & Actions</th></tr></thead>
        <tbody>
          {visibleUsers.map((user) => <tr key={user.id}>
            <td><div className="table-game"><span className="risk-avatar-sm">{user.display_name.slice(0, 2).toUpperCase()}</span><div><b>{user.display_name}</b><small>{user.id.slice(0, 8)}</small></div></div></td>
            <td><button className="player-id-link" onClick={() => setSelected(user)}>{user.player_id ?? 'Not assigned'}</button></td>
            <td><small>{user.email}</small></td>
            <td>{user.country ?? '—'}</td>
            <td><span className="status-pill green">{user.currency ?? 'ZAR'}</span></td>
            <td><div className="user-status-actions"><span className={`status-pill ${statusClass(user.status)}`}>{formatStatus(user.status)}</span><div className="row-actions"><button title="View Full Profile" aria-label={`View profile for ${user.display_name}`} onClick={() => setProfileOpen(user)}><Activity size={13} /></button><button title="Ban" aria-label={`Ban ${user.display_name}`} onClick={() => banUser(user)}><Gavel size={13} /></button><button title="Shadow Ban" aria-label={`Shadow ban ${user.display_name}`} onClick={() => shadowBanUser(user)}><UserRound size={13} /></button><button title="Investigate" onClick={() => void updateUser(user, 'investigating', `Investigation started for ${user.display_name}`)}>Investigate</button><button title="Restrict" onClick={() => void updateUser(user, 'restricted', `Restricted ${user.display_name}`)}>Restrict</button></div></div></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {selected && <div className="command-modal-backdrop"><div className="command-modal player-detail-modal"><button className="modal-close" onClick={() => setSelected(null)}><X size={17} /></button><h3>{selected.display_name}</h3><p>{selected.player_id ?? 'No Player ID'} · {selected.country ?? 'Country not set'} · {selected.currency ?? 'ZAR'}</p><div className="player-detail-grid"><span>Email<strong>{selected.email}</strong></span><span>Wallet<strong>{symbol(selected)}{selected.wallet_balance.toLocaleString()}</strong></span><span>Status<strong>{formatStatus(selected.status)}</strong></span><span>Joined<strong>{new Date(selected.created_at).toLocaleDateString()}</strong></span></div></div></div>}
    {profileOpen && <div className="command-modal-backdrop"><div className="command-modal player-detail-modal profile-full"><button className="modal-close" onClick={() => { setProfileOpen(null); setDetail(null); }}><X size={17} /></button>
      <div className="profile-full-header"><span className="risk-avatar-sm">{profileOpen.display_name.slice(0, 2).toUpperCase()}</span><div><h3>{profileOpen.display_name}</h3><p>{profileOpen.player_id ?? 'No Player ID'} · {profileOpen.email}</p></div></div>
      <div className="profile-full-meta">
        <span><b>Country</b><strong>{profileOpen.country ?? 'Not set'}</strong></span>
        <span><b>Currency</b><strong>{profileOpen.currency ?? 'ZAR'}</strong></span>
        <span><b>Status</b><strong className={statusClass(profileOpen.status)}>{formatStatus(profileOpen.status)}</strong></span>
        <span><b>Joined</b><strong>{new Date(profileOpen.created_at).toLocaleDateString()}</strong></span>
        <span><b>Wallet</b><strong>{symbol(profileOpen)}{profileOpen.wallet_balance.toLocaleString()}</strong></span>
        <span><b>Earnings</b><strong>{symbol(profileOpen)}{profileOpen.earnings.toLocaleString()}</strong></span>
      </div>
      {detailLoading ? <div className="profile-full-loading">Loading full profile…</div> : detail && <>
        <div className="profile-full-section">
          <h4><Trophy size={16} /> Tournaments</h4>
          {detail.entries.length === 0 ? <p className="profile-empty">No tournament entries.</p> : <div className="profile-entry-list">{detail.entries.map((e) => <div key={e.id} className="profile-entry-row"><span>{e.tournament_title}</span><small>{new Date(e.joined_at).toLocaleDateString()}</small></div>)}</div>}
        </div>
        <div className="profile-full-section">
          <h4><Wallet size={16} /> Wallet History</h4>
          {detail.walletTx.length === 0 ? <p className="profile-empty">No wallet transactions.</p> : <div className="profile-wallet-list">{detail.walletTx.map((tx) => <div key={tx.id} className="profile-wallet-row"><span>{tx.title}</span><strong className={tx.direction === 'credit' || tx.direction === 'in' ? 'green-text' : 'red-text'}>{tx.direction === 'credit' || tx.direction === 'in' ? '+' : '-'}{symbol(profileOpen)}{Number(tx.amount).toLocaleString()}</strong><small>{new Date(tx.occurred_at).toLocaleDateString()}</small></div>)}</div>}
        </div>
        <div className="profile-full-section">
          <h4><Activity size={16} /> Community Posts</h4>
          {detail.posts.length === 0 ? <p className="profile-empty">No posts yet.</p> : <div className="profile-post-list">{detail.posts.map((p) => <div key={p.id} className="profile-post-row"><span>{p.body.slice(0, 120)}{p.body.length > 120 ? '…' : ''}</span><small>{new Date(p.created_at).toLocaleDateString()}</small></div>)}</div>}
        </div>
        <div className="profile-full-section profile-clan-team">
          <div><h4>Clan</h4>{detail.clan ? <div className="profile-group-card"><b>{detail.clan.name}</b>{detail.clan.tag && <small>Tag: {detail.clan.tag}</small>}</div> : <p className="profile-empty">No clan.</p>}</div>
          <div><h4>Team</h4>{detail.team ? <div className="profile-group-card"><b>{detail.team.name}</b>{detail.team.tag && <small>Tag: {detail.team.tag}</small>}</div> : <p className="profile-empty">No team.</p>}</div>
        </div>
      </>}
    </div></div>}
  </div>;
}
