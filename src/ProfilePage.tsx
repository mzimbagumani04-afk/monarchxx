import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import {
  BadgeCheck,
  Bell,
  Check,
  Clock,
  Coins,
  Crosshair,
  Crown,
  Globe,
  Home,
  LogOut,
  Medal,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Settings,
  Share2,
  Shield,
  Swords,
  ThumbsUp,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  WalletCards,
  X,
  Camera,
  Pencil,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import PlayerAvatar from '@/components/PlayerAvatar';
import { uploadPlayerAvatar } from '@/lib/player-avatar';
import { battlefieldImage } from '@/lib/theme';
import ReferralLinkModal from '@/components/ReferralLinkModal';
import './profile.css';

type PlayerProfile = { id: string; player_id: string; leader_code: string | null; username: string; matches: number; wins: number; kd_ratio: number; earnings: number; avatar_url: string | null };
type PlayerPost = { id: string; body: string; created_at: string; likes: number; comments: number };
type PlayerGroup = { id: string; kind: 'Clan' | 'Team'; name: string; createdAt: string };
type FriendRequestRow = { id: string; sender_id: string; receiver_id: string; status: string; created_at: string; senderName: string };
type ProfilePageProps = { onNavigateHome: () => void; onOpenWallet: () => void; onOpenRewards: () => void; onNavigateSettings: () => void; onOpenNotificationSettings: () => void; onOpenPlayerProfile?: (playerId: string) => void; onOpenTeam?: () => void; onOpenClan?: () => void; playerId?: string };

const emptyProfile: PlayerProfile = { id: '', player_id: '', username: '', matches: 0, wins: 0, kd_ratio: 0, earnings: 0, avatar_url: null };

function countByPost(rows: Array<{ post_id: string }> | null) {
  const counts = new Map<string, number>();
  (rows ?? []).forEach((row) => counts.set(row.post_id, (counts.get(row.post_id) ?? 0) + 1));
  return counts;
}

async function loadPlayerPosts(ownerId: string): Promise<PlayerPost[]> {
  const postsResult = await supabase.from('community_posts').select('id, body, created_at').eq('owner_id', ownerId).order('created_at', { ascending: false });
  const rows = (postsResult.data ?? []) as Array<{ id: string; body: string; created_at: string }>;
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [likesResult, commentsResult] = await Promise.all([
    supabase.from('post_likes').select('post_id').in('post_id', ids),
    supabase.from('community_comments').select('post_id').in('post_id', ids),
  ]);
  const likeCounts = countByPost(likesResult.data as Array<{ post_id: string }> | null);
  const commentCounts = countByPost(commentsResult.data as Array<{ post_id: string }> | null);
  return rows.map((row) => ({ ...row, likes: likeCounts.get(row.id) ?? 0, comments: commentCounts.get(row.id) ?? 0 }));
}

function timeAgo(iso: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function ProfilePage({ onNavigateHome, onOpenWallet, onOpenRewards, onNavigateSettings, onOpenNotificationSettings, onOpenPlayerProfile, onOpenTeam, onOpenClan, playerId }: ProfilePageProps) {
  const [profile, setProfile] = useState<PlayerProfile>(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [modal, setModal] = useState<'settings' | 'requests' | 'username' | null>(null);
  const [newUsername, setNewUsername] = useState('');
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [notice, setNotice] = useState('');
  const [sessionUserId, setSessionUserId] = useState('');
  const [playerPosts, setPlayerPosts] = useState<PlayerPost[]>([]);
  const [playerGroups, setPlayerGroups] = useState<PlayerGroup[]>([]);
  const [friendStatus, setFriendStatus] = useState<'none' | 'pending' | 'friends'>('none');
  const [friendBusy, setFriendBusy] = useState(false);
  const [groupRequestKeys, setGroupRequestKeys] = useState<string[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestRow[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [referralData, setReferralData] = useState<{ code: string; isActive: boolean; totalEarnings: number; referredCount: number; referredUsers: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> } | null>(null);
  const [referralModalOpen, setReferralModalOpen] = useState(false);
  const isOwnProfile = !playerId || playerId === sessionUserId;
  const team = playerGroups.find((group) => group.kind === 'Team');
  const clan = playerGroups.find((group) => group.kind === 'Clan');
  const [firstName, ...restName] = profile.username.split(' ');

  const loadIncomingRequests = useCallback(async (userId: string) => {
    const result = await supabase.from('friend_requests').select('id, sender_id, receiver_id, status, created_at').eq('receiver_id', userId).eq('status', 'pending').order('created_at', { ascending: false });
    if (result.error || !result.data) return;
    const rows = result.data as Array<{ id: string; sender_id: string; receiver_id: string; status: string; created_at: string }>;
    if (rows.length === 0) { setIncomingRequests([]); setPendingCount(0); return; }
    const profileResults = await supabase.from('player_profiles_public').select('id, username').in('id', rows.map((row) => row.sender_id));
    const nameMap = new Map<string, string>((profileResults.data ?? []).map((item) => [item.id, item.username]));
    setIncomingRequests(rows.map((row) => ({ id: row.id, sender_id: row.sender_id, receiver_id: row.receiver_id, status: row.status, created_at: row.created_at, senderName: nameMap.get(row.sender_id) ?? 'Monarch Player' })));
    setPendingCount(rows.length);
  }, []);

  const loadProfile = useCallback(async () => {
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user.id;
    if (!userId) { setNotFound(true); setLoading(false); return; }
    setSessionUserId(userId);
    const profileId = playerId ?? userId;
    const isOwnLookup = profileId === userId;
    const profileResult = isOwnLookup
      ? await supabase.from('player_profiles').select('id, player_id, leader_code, username, matches, wins, kd_ratio, earnings, avatar_url').eq('id', profileId).maybeSingle()
      : await supabase.from('player_profiles_public').select('id, username, matches, wins, kd_ratio, earnings, avatar_url').eq('id', profileId).maybeSingle();
    const profileData = profileResult.data as PlayerProfile | null;
    if (!profileData) { setNotFound(true); setLoading(false); return; }
    setProfile(profileData);
    const [posts, clansResult, teamsResult, sentResult, receivedResult, groupRequestsResult] = await Promise.all([
      loadPlayerPosts(profileData.id),
      supabase.from('community_clans').select('id, name, created_at').eq('owner_id', profileData.id),
      supabase.from('community_teams').select('id, name, created_at').eq('owner_id', profileData.id),
      supabase.from('friend_requests').select('status').eq('sender_id', userId).eq('receiver_id', profileData.id).maybeSingle(),
      supabase.from('friend_requests').select('status').eq('sender_id', profileData.id).eq('receiver_id', userId).maybeSingle(),
      supabase.from('group_join_requests').select('clan_id, team_id').eq('requester_id', userId).eq('status', 'pending'),
    ]);
    setPlayerPosts(posts);
    setPlayerGroups([
      ...((clansResult.data ?? []) as Array<{ id: string; name: string; created_at: string }>).map((item) => ({ id: item.id, kind: 'Clan' as const, name: item.name, createdAt: item.created_at })),
      ...((teamsResult.data ?? []) as Array<{ id: string; name: string; created_at: string }>).map((item) => ({ id: item.id, kind: 'Team' as const, name: item.name, createdAt: item.created_at })),
    ]);
    if (groupRequestsResult.data) {
      setGroupRequestKeys((groupRequestsResult.data as Array<{ clan_id: string | null; team_id: string | null }>).map((request) => request.clan_id ? `Clan:${request.clan_id}` : `Team:${request.team_id}`));
    }
    const sentStatus = (sentResult.data as { status: string } | null)?.status;
    const receivedStatus = (receivedResult.data as { status: string } | null)?.status;
    const combined = sentStatus ?? receivedStatus;
    setFriendStatus(combined === 'accepted' ? 'friends' : combined === 'pending' ? 'pending' : 'none');
    if (!playerId || playerId === userId) await loadIncomingRequests(userId);
    setLoading(false);
  }, [playerId, loadIncomingRequests]);

  useEffect(() => { void loadProfile(); }, [loadProfile]);

  const loadReferralData = useCallback(async (uid: string) => {
    const res = await supabase.rpc('get_referral_details', { p_player_id: uid });
    if (!res.error && res.data) {
      const raw = res.data as Array<{ referral_code: string; is_active: boolean; total_earnings: number; referred_count: number; referred_users: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> }> | { referral_code: string; is_active: boolean; total_earnings: number; referred_count: number; referred_users: Array<{ username: string; player_id: string | null; earnings: number; joined_at: string; withdrawal_count: number }> };
      const d = Array.isArray(raw) ? raw[0] : raw;
      if (d.referral_code) {
        setReferralData({ code: d.referral_code, isActive: d.is_active, totalEarnings: Number(d.total_earnings), referredCount: Number(d.referred_count), referredUsers: d.referred_users ?? [] });
      } else { setReferralData(null); }
    } else { setReferralData(null); }
  }, []);

  useEffect(() => {
    if (!isOwnProfile || !sessionUserId) return;
    void loadReferralData(sessionUserId);
    const channel = supabase.channel(`player-referral-${sessionUserId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'referral_earnings', filter: `referrer_id=eq.${sessionUserId}` }, () => { void loadReferralData(sessionUserId); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'referral_links', filter: `referrer_id=eq.${sessionUserId}` }, () => { void loadReferralData(sessionUserId); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [isOwnProfile, sessionUserId, loadReferralData]);

  useEffect(() => {
    if (!sessionUserId) return undefined;
    const profileId = playerId ?? sessionUserId;
    const channel = supabase.channel(`profile-stats-${profileId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'player_profiles', filter: `id=eq.${profileId}` }, () => { void loadProfile(); })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'player_profiles', filter: `id=eq.${profileId}` }, () => { setNotFound(true); setLoading(false); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [sessionUserId, playerId, loadProfile]);

  const sendFriendRequest = async () => {
    if (!playerId || friendStatus !== 'none') return;
    setFriendBusy(true);
    const result = await supabase.from('friend_requests').insert({ receiver_id: playerId });
    setFriendBusy(false);
    if (result.error) { setNotice('Friend request could not be sent.'); return; }
    setFriendStatus('pending');
    setNotice('Friend request sent.');
  };

  const sendGroupRequest = async (group: PlayerGroup) => {
    const key = `${group.kind}:${group.id}`;
    if (groupRequestKeys.includes(key)) return;
    const result = await supabase.from('group_join_requests').insert({ clan_id: group.kind === 'Clan' ? group.id : null, team_id: group.kind === 'Team' ? group.id : null });
    if (result.error) { setNotice('This request could not be sent.'); return; }
    setGroupRequestKeys((current) => [...current, key]);
    setNotice(`${group.kind} request sent.`);
  };

  const respondToRequest = async (requestId: string, accept: boolean) => {
    const result = await supabase.from('friend_requests').update({ status: accept ? 'accepted' : 'declined', updated_at: new Date().toISOString() }).eq('id', requestId);
    if (result.error) { setNotice(accept ? 'Could not accept request.' : 'Could not decline request.'); return; }
    setIncomingRequests((current) => current.filter((row) => row.id !== requestId));
    setPendingCount((current) => Math.max(0, current - 1));
    setNotice(accept ? 'You are now friends.' : 'Request declined.');
  };

  const changeAvatar = async (file: File | undefined) => {
    if (!file) return;
    setAvatarBusy(true);
    setAvatarError('');
    try {
      const url = await uploadPlayerAvatar(file);
      setProfile((current) => ({ ...current, avatar_url: url }));
      setNotice('Profile photo updated.');
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : 'Your photo could not be uploaded.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const saveUsername = async () => {
    if (usernameBusy) return;
    const name = newUsername.trim();
    if (!name) { setUsernameError('Please enter a username.'); return; }
    if (name.length < 3 || name.length > 20) { setUsernameError('Username must be 3 to 20 characters.'); return; }
    if (!/[A-Za-z]/.test(name)) { setUsernameError('Username must include at least one letter.'); return; }
    setUsernameBusy(true);
    setUsernameError('');
    const result = await supabase.rpc('change_username', { p_username: name });
    if (result.error) {
      setUsernameBusy(false);
      setUsernameError(result.error.message.includes('already taken') ? 'That username is already taken. Choose another.' : result.error.message);
      return;
    }
    setUsernameBusy(false);
    setModal(null);
    setProfile((current) => ({ ...current, username: name }));
    setNotice('Username updated.');
  };

  const sharePost = async (post: PlayerPost) => {
    const text = `${profile.username}: ${post.body}`;
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setNotice('Post copied to clipboard.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice('This post could not be shared.');
    }
  };

  const friendButtonIcon = friendStatus === 'friends' ? <UserCheck size={20} /> : friendStatus === 'pending' || friendBusy ? <Clock size={20} /> : <Plus size={22} />;

  if (loading) return <main className="pp-stage"><div className="pp-loading">Loading profile...</div></main>;
  if (notFound) return <main className="pp-stage"><div className="pp-shell"><div className="pp-empty-state"><Shield size={28} /><p>No profile found. Please sign in again.</p></div></div></main>;

  return <main className="pp-stage">
    <div className="pp-shell">
      <header className="pp-hero" style={{ backgroundImage: `url(${battlefieldImage})` } as CSSProperties}>
        <Crown className="pp-hero-crown" size={44} />
      </header>

      <section className="pp-identity">
        <div className="pp-avatar-ring">
          <PlayerAvatar url={profile.avatar_url} name={profile.username} fallback={<Shield size={48} />} />
          {isOwnProfile && <label className="player-avatar-upload" data-btn-key="profile:avatar" aria-label="Change profile photo" aria-busy={avatarBusy}><Camera size={16} /><input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarBusy} onChange={(event) => { void changeAvatar(event.target.files?.[0]); event.target.value = ''; }} /></label>}
        </div>
        <div className="pp-identity-copy">
          <h1><span>{firstName}</span>{restName.length > 0 && ` ${restName.join(' ')}`}</h1>
          {isOwnProfile && <p className="pp-player-id">Player ID: <code>{profile.player_id}</code><BadgeCheck size={16} aria-label="Verified" /></p>}
          {isOwnProfile && profile.leader_code && <p className="profile-leader-code"><Crown size={15} /> Leader ID: <code>{profile.leader_code}</code></p>}
        </div>
        <div className="pp-identity-actions">
          {isOwnProfile ? (
            <button className="pp-plus" onClick={() => setModal('requests')} aria-label="Friend requests">
              <UserPlus size={20} />
              {pendingCount > 0 && <b>{pendingCount}</b>}
            </button>
          ) : (
            <button className={`pp-plus ${friendStatus !== 'none' ? 'pp-is-done' : ''}`} onClick={() => void sendFriendRequest()} disabled={friendBusy || friendStatus !== 'none'} aria-label={friendStatus === 'friends' ? 'Friends' : friendStatus === 'pending' ? 'Request pending' : 'Send friend request'}>
              {friendButtonIcon}
            </button>
          )}
          <button className="pp-more" onClick={() => setModal('settings')} aria-label="More options"><MoreHorizontal size={20} /></button>
        </div>
      </section>

      {avatarBusy && <p className="player-avatar-status pp-status-line">Uploading your photo...</p>}
      {avatarError && <p className="player-avatar-status player-avatar-error pp-status-line" role="alert">{avatarError}</p>}

      <section className="pp-card pp-affiliation">
        <h2>Affiliation</h2>
        <div className="pp-affiliation-row">
          <Crown size={22} />
          <span>Team:</span>
          <p>{team ? `${team.name} - Captain` : 'No team yet'}</p>
        </div>
        <div className="pp-affiliation-row">
          <Shield size={22} />
          <span>Clan:</span>
          <p>{clan ? `${clan.name} - Member since ${new Date(clan.createdAt).getFullYear()}` : 'No clan yet'}</p>
        </div>
        <div className="pp-affiliation-actions">
          {isOwnProfile ? <>
            <button onClick={onOpenTeam}><Crown size={18} /> View Team Page</button>
            <button onClick={onOpenClan}><Shield size={18} /> View Clan Page</button>
          </> : <>
            {team && <button onClick={() => void sendGroupRequest(team)} disabled={groupRequestKeys.includes(`Team:${team.id}`)}><Crown size={18} /> {groupRequestKeys.includes(`Team:${team.id}`) ? 'Request Sent' : 'Request to Join Team'}</button>}
            {clan && <button onClick={() => void sendGroupRequest(clan)} disabled={groupRequestKeys.includes(`Clan:${clan.id}`)}><Shield size={18} /> {groupRequestKeys.includes(`Clan:${clan.id}`) ? 'Request Sent' : 'Request to Join Clan'}</button>}
          </>}
        </div>
      </section>

      <section className="pp-card pp-stats">
        <div className="pp-stat"><span>Matches <Crosshair size={15} /></span><strong>{profile.matches.toLocaleString()}</strong></div>
        <div className="pp-stat"><span>Wins <Trophy size={15} /></span><strong>{profile.wins.toLocaleString()}</strong></div>
        <div className="pp-stat"><span>K/D <Swords size={15} /></span><strong>{Number(profile.kd_ratio).toFixed(2)}</strong></div>
        <div className="pp-stat"><span>Earnings <Coins size={15} /></span><strong>R{Number(profile.earnings).toLocaleString()}</strong></div>
      </section>

      {isOwnProfile && referralData && <>
        <button type="button" className="pp-card pp-referral-trigger" onClick={() => setReferralModalOpen(true)}>
          <span className="pp-referral-trigger-icon"><Share2 size={18} /></span>
          <span className="pp-referral-trigger-text">
            <b>Referrals</b>
            <small>{referralData.referredCount} referred · R{referralData.totalEarnings.toLocaleString()} earned</small>
          </span>
          <span className="referral-rate-pill">3.5%</span>
        </button>
        {referralModalOpen && <ReferralLinkModal
          code={referralData.code}
          isActive={referralData.isActive}
          totalEarnings={referralData.totalEarnings}
          referredCount={referralData.referredCount}
          referredUsers={referralData.referredUsers}
          onClose={() => setReferralModalOpen(false)}
        />}
      </>}

      <section className="pp-card pp-posts">
        <header className="pp-posts-head"><h2>Posts</h2><span>{playerPosts.length} {playerPosts.length === 1 ? 'post' : 'posts'}</span></header>
        {playerPosts.length === 0 ? <p className="pp-empty">No posts yet.</p> : playerPosts.map((post) => <article className="pp-post" key={post.id}>
          <div className="pp-post-avatar"><PlayerAvatar url={profile.avatar_url} name={profile.username} fallback={<Shield size={18} />} /></div>
          <div className="pp-post-copy">
            <div className="pp-post-meta"><strong>{profile.username}</strong><small>{timeAgo(post.created_at)} <span>·</span> <Globe size={12} /> Public</small></div>
            <p>{post.body}</p>
            <footer>
              <span><ThumbsUp size={15} /> {post.likes}</span>
              <span><MessageCircle size={15} /> {post.comments}</span>
              <button onClick={() => void sharePost(post)}><Share2 size={15} /> Share</button>
            </footer>
          </div>
        </article>)}
      </section>

      {isOwnProfile && <button className="pp-logout" onClick={() => { void supabase.auth.signOut(); }}><LogOut size={18} /> Log out</button>}
    </div>

    <nav className="pp-bottom-nav" aria-label="Main navigation">
      <button onClick={onNavigateHome}><Home size={24} /><span>Home</span></button>
      <button onClick={() => setNotice('Tournaments are coming soon.')}><Medal size={24} /><span>Tournaments</span></button>
      
      <button onClick={onOpenRewards}><Shield size={24} /><span>Rewards</span></button>
      <button onClick={onOpenWallet}><WalletCards size={24} /><span>Wallet</span></button>
      <button className="active"><Users size={24} /><span>Profile</span></button>
    </nav>

    {modal === 'settings' && <div className="pp-backdrop"><div className="pp-modal">
      <button className="pp-close" onClick={() => setModal(null)} aria-label="Close"><X size={18} /></button>
      <div className="pp-modal-icon"><Settings size={22} /></div>
      <h2>Profile Settings</h2>
      <button className="pp-modal-link" onClick={() => { setModal(null); onOpenNotificationSettings(); }}><Bell size={17} /> Notification settings</button>
      <button className="pp-modal-link" onClick={() => { setModal(null); onNavigateSettings(); }}><Settings size={17} /> Privacy settings</button>
      {isOwnProfile && <button className="pp-modal-link" onClick={() => { setNewUsername(profile.username); setUsernameError(''); setModal('username'); }}><Pencil size={17} /> Change username</button>}
      {pendingCount > 0 && <button className="pp-modal-link" onClick={() => setModal('requests')}><UserPlus size={17} /> Friend Requests ({pendingCount})</button>}
      <button className="pp-modal-link pp-is-danger" onClick={() => { void supabase.auth.signOut(); }}><LogOut size={17} /> Sign out</button>
    </div></div>}

    {modal === 'username' && <div className="pp-backdrop"><div className="pp-modal">
      <button className="pp-close" onClick={() => setModal(null)} aria-label="Close"><X size={18} /></button>
      <div className="pp-modal-icon"><Pencil size={22} /></div>
      <h2>Change Username</h2>
      <p className="pp-modal-empty">Your username is your game tag. It must include at least one letter and 3 to 20 characters.</p>
      <input
        className="pp-modal-input"
        value={newUsername}
        onChange={(event) => setNewUsername(event.target.value)}
        maxLength={20}
        aria-label="New username"
        placeholder="Enter your new username"
        autoComplete="off"
        spellCheck={false}
      />
      {usernameError && <p className="pp-modal-empty pp-username-error" role="alert">{usernameError}</p>}
      <button className="pp-modal-done" onClick={() => void saveUsername()} disabled={usernameBusy}>{usernameBusy ? 'Saving…' : 'Save Username'}</button>
    </div></div>}

    {modal === 'requests' && <div className="pp-backdrop"><div className="pp-modal">
      <button className="pp-close" onClick={() => setModal(null)} aria-label="Close"><X size={18} /></button>
      <div className="pp-modal-icon"><UserPlus size={22} /></div>
      <h2>Friend Requests</h2>
      {incomingRequests.length === 0 ? <p className="pp-modal-empty">No pending requests right now.</p> : <div className="pp-requests-list">{incomingRequests.map((request) => <article className="pp-request-row" key={request.id}>
        <div className="pp-request-copy"><button className="player-name-button" onClick={() => { setModal(null); onOpenPlayerProfile?.(request.sender_id); }}><strong>{request.senderName}</strong></button><small>wants to connect</small></div>
        <div className="pp-request-actions">
          <button className="pp-request-accept" onClick={() => void respondToRequest(request.id, true)} aria-label={`Accept ${request.senderName}'s request`}><Check size={18} /></button>
          <button className="pp-request-decline" onClick={() => void respondToRequest(request.id, false)} aria-label={`Decline ${request.senderName}'s request`}><X size={18} /></button>
        </div>
      </article>)}</div>}
      <button className="pp-modal-done" onClick={() => setModal(null)}>Done</button>
    </div></div>}

    {notice && <div className="pp-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
  </main>;
}

export default ProfilePage;
