import { useEffect, useState } from 'react';
import { ArrowLeft, Crown, Loader2, MessageSquare, Shield, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import GroupChatPanel from '@/components/GroupChatPanel';

type DetailTab = 'overview' | 'chat';

type GroupType = 'clan' | 'team';
type GroupDetail = {
  id: string;
  name: string;
  tag: string | null;
  description: string | null;
  owner_id: string;
  code: string | null;
  wallet_balance: number;
};
type Member = { id: string; username: string; role: string; is_online: boolean };
type MemberRow = { user_id: string; role: string; is_online: boolean };

type Props = {
  groupType: GroupType;
  groupId: string;
  onBack: () => void;
  onOpenProfile: (playerId: string) => void;
};

export default function ClanTeamDetailPage({ groupType, groupId, onBack, onOpenProfile }: Props) {
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [leaderName, setLeaderName] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [requestStatus, setRequestStatus] = useState<'none' | 'pending' | 'sent'>('none');
  const [isMember, setIsMember] = useState(false);
  const [ownsGroup, setOwnsGroup] = useState(false);
  const [notice, setNotice] = useState('');
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');

  const showNotice = (message: string) => { setNotice(message); setTimeout(() => setNotice(''), 4000); };

  useEffect(() => {
    const load = async () => {
      const session = await supabase.auth.getSession();
      const userId = session.data.session?.user?.id ?? null;
      setCurrentUserId(userId);

      const table = groupType === 'clan' ? 'community_clans' : 'community_teams';
      const codeCol = groupType === 'clan' ? 'clan_code' : 'team_code';
      const groupRes = await supabase.from(table).select(`id, name, tag, description, owner_id, ${codeCol}, wallet_balance`).eq('id', groupId).maybeSingle();
      if (groupRes.error) { setLoadError(true); setLoading(false); return; }
      const group = groupRes.data as (Omit<GroupDetail, 'code'> & { clan_code?: string | null; team_code?: string | null }) | null;
      if (!group) { setLoading(false); return; }
      const code = groupType === 'clan' ? group.clan_code ?? null : group.team_code ?? null;
      setDetail({ id: group.id, name: group.name, tag: group.tag, description: group.description, owner_id: group.owner_id, code, wallet_balance: Number(group.wallet_balance ?? 0) });

      const memberTable = groupType === 'clan' ? 'clan_members' : 'strike_squad_members';
      const memberFk = groupType === 'clan' ? 'clan_id' : 'team_id';
      const memberColumn = groupType === 'clan' ? 'clan_id' : 'team_id';

const { data: memberRows, error: memberErr } = await supabase.from(memberTable).select('*')
  .eq(memberColumn, groupId).order('created_at', { ascending: true });
      const rows = (memberRows ?? []) as MemberRow[];

      const userIds = Array.from(new Set([group.owner_id, ...rows.map((row) => row.user_id)].filter(Boolean)));
      const profilesRes = await supabase.from('player_profiles_public').select('id, username').in('id', userIds);
      if (profilesRes.error) { setLoadError(true); setLoading(false); return; }
      const names = new Map(((profilesRes.data ?? []) as Array<{ id: string; username: string }>).map((p) => [p.id, p.username]));

      const roster: Member[] = [];
      const onlineById = new Map(rows.map((row) => [row.user_id, row.is_online]));
      roster.push({ id: group.owner_id, username: names.get(group.owner_id) ?? 'Leader', role: 'Leader', is_online: onlineById.get(group.owner_id) ?? false });
      for (const row of rows) {
        if (row.user_id === group.owner_id) continue;
        roster.push({ id: row.user_id, username: names.get(row.user_id) ?? 'Member', role: row.role, is_online: row.is_online });
      }
      setMembers(roster);
      setLeaderName(names.get(group.owner_id) ?? null);

      if (userId) {
        setOwnsGroup(group.owner_id === userId);
        setIsMember(roster.some((m) => m.id === userId));
        const reqRes = await supabase.from('group_join_requests').select('id, status').eq('requester_id', userId).eq(groupType === 'clan' ? 'clan_id' : 'team_id', groupId).eq('status', 'pending').maybeSingle();
        if (reqRes.data) setRequestStatus('pending');
      }
      setLoading(false);
    };
    void load();
  }, [groupId, groupType]);

  const sendJoinRequest = async () => {
    if (!currentUserId) { showNotice('Please sign in to request joining.'); return; }
    setRequesting(true);
    const result = await supabase.rpc('request_group_join', { p_group_type: groupType, p_group_id: groupId });
    setRequesting(false);
    if (result.error) { showNotice(result.error.message.replace(/^ERROR:\s*/i, '')); return; }
    setRequestStatus('sent');
    showNotice('Join request sent. The leader will review it.');
  };

  if (loading) return <main className="directory-page"><div className="directory-empty"><Loader2 className="spin" size={28} /><p>Loading {groupType} details…</p></div></main>;
  if (loadError) return <main className="directory-page"><div className="directory-empty"><Shield size={30} /><p>Could not load this {groupType} right now.</p><button className="directory-view" onClick={onBack}>Back to Directory</button></div></main>;
  if (!detail) return <main className="directory-page"><div className="directory-empty"><Shield size={30} /><p>This {groupType} could not be found.</p><button className="directory-view" onClick={onBack}>Back to Directory</button></div></main>;

  const label = groupType === 'clan' ? 'Clan' : 'Team';
  const accentClass = groupType === 'clan' ? '' : 'team';
  const memberCount = members.length;

  return <main className="directory-page">
    <header className="directory-header"><button onClick={onBack} aria-label="Back to directory"><ArrowLeft size={21} /></button><div className="directory-brand"><Crown size={28} /><div><strong>{detail.name}</strong><small>{label.toUpperCase()} PROFILE</small></div></div><Shield size={26} /></header>

    <section className={`directory-card ${accentClass} detail-hero`}>
      <div className="directory-card-emblem"><Crown size={36} /><b>{groupType === 'clan' ? '/CN' : '/TM'}</b></div>
      <div className="directory-card-main">
        <div className="directory-card-title"><h2>{detail.name} <span>{groupType === 'clan' ? '/CN' : '/TM'}</span></h2><em>ACTIVE</em></div>
        <p>{ownsGroup && detail.code ? detail.code : (detail.tag ?? 'PLAYER GROUP')} <i>•</i> REGION: GLOBAL <i>•</i> COMPETITIVE</p>
        {detail.description && <p className="detail-description">{detail.description}</p>}
        <strong><Users size={15} /> {memberCount} MEMBERS <small>• LED BY {leaderName?.toUpperCase() ?? 'LEADER'}</small></strong>
        <div className="directory-progress"><i style={{ width: `${Math.min(100, Math.max(18, memberCount * 8))}%` }} /></div>
      </div>
    </section>

    <nav className="detail-tabs" aria-label={`${label} sections`}>
      <button className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}><Users size={16} /> Overview</button>
      <button className={activeTab === 'chat' ? 'active' : ''} onClick={() => setActiveTab('chat')}><MessageSquare size={16} /> Chat</button>
    </nav>

    {activeTab === 'chat' ? <GroupChatPanel scopeType={groupType} groupId={groupId} currentUserId={currentUserId} isMember={isMember} /> : <>
    <section className="detail-stats">
      <div className="detail-stat"><Users size={22} /><b>{memberCount}</b><small>Members</small></div>
      <div className="detail-stat"><Crown size={22} /><b>{leaderName ?? 'Leader'}</b><small>Leader</small></div>
      {ownsGroup ? <div className="detail-stat"><Shield size={22} /><b>{detail.code ?? '—'}</b><small>{label} ID</small></div> : <div className="detail-stat"><Users size={22} /><b>GLOBAL</b><small>Region</small></div>}
    </section>

    <section className="detail-members">
      <h2>Members <span>• {memberCount}</span></h2>
      {memberCount === 0 ? <div className="directory-empty"><Users size={26} /><p>No members listed yet.</p></div> : <div className="detail-member-list">
        {members.map((member) => <button className="detail-member-row" key={member.id} onClick={() => onOpenProfile(member.id)}>
          <div className="detail-member-avatar"><Shield size={20} /></div>
          <div><strong>{member.username}</strong><span>{member.role}</span></div>
          <i className={member.is_online ? 'online-dot' : 'offline-dot'} />
        </button>)}
      </div>}
    </section>

    <section className="detail-actions">
      {ownsGroup ? <div className="detail-notice"><Shield size={20} /> You own this {label}.</div>
      : isMember ? <div className="detail-notice"><Shield size={20} /> You are already a member.</div>
      : requestStatus === 'pending' ? <div className="detail-notice"><Loader2 size={20} /> Your join request is pending review.</div>
      : requestStatus === 'sent' ? <div className="detail-notice success"><Shield size={20} /> Join request sent. The leader will review it.</div>
      : <button className="detail-join-btn" disabled={requesting} onClick={() => void sendJoinRequest()}>{requesting ? <><Loader2 size={18} className="spin" /> Sending…</> : <><Users size={20} /> Request to Join {label}</>}</button>}
      <button className="detail-back-btn" onClick={onBack}><ArrowLeft size={18} /> Back to Directory</button>
    </section>
    </>}

    {notice && <div className="directory-toast">{notice}<button onClick={() => setNotice('')} aria-label="Close"><X size={15} /></button></div>}
  </main>;
}
