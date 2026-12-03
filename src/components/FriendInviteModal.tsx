import { useEffect, useState } from 'react';
import { Check, Loader2, Search, Shield, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Friend = { id: string; username: string };
type Props = { groupType: 'clan' | 'team'; groupId: string; groupName: string; open: boolean; onClose: () => void; onNotice: (message: string) => void };

export default function FriendInviteModal({ groupType, groupId, groupName, open, onClose, onNotice }: Props) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let mounted = true;
    const loadFriends = async () => {
      setLoading(true);
      const userId = (await supabase.auth.getSession()).data.session?.user.id;
      if (!userId) { setLoading(false); return; }
      const result = await supabase.from('friend_requests').select('sender_id, receiver_id').eq('status', 'accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);
      const friendIds = [...new Set((result.data ?? []).map((row: { sender_id: string; receiver_id: string }) => row.sender_id === userId ? row.receiver_id : row.sender_id))];
      const profiles = friendIds.length ? await supabase.from('player_profiles_public').select('id, username').in('id', friendIds).order('username') : { data: [], error: null };
      if (mounted) { setFriends((profiles.data ?? []) as Friend[]); setLoading(false); }
    };
    void loadFriends();
    return () => { mounted = false; };
  }, [open]);

  if (!open) return null;
  const visibleFriends = friends.filter((friend) => friend.username.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const sendInvites = async () => {
    if (!selected.length) { onNotice('Select at least one friend.'); return; }
    setSending(true);
    const results = await Promise.all(selected.map((inviteeId) => supabase.rpc('send_group_invite', { p_group_type: groupType, p_group_id: groupId, p_invitee_id: inviteeId })));
    const failed = results.filter((result) => result.error);
    setSending(false);
    if (failed.length) { onNotice(failed[0].error?.message ?? 'Some invitations could not be sent.'); return; }
    setSelected([]); onClose(); onNotice(`${selected.length} invitation${selected.length === 1 ? '' : 's'} sent.`);
  };

  return <div className="community-modal-backdrop" onClick={onClose}><section className="community-modal friend-invite-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true"><button className="community-modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button><div className="community-modal-icon"><Users size={22} /></div><h2>Invite Friends</h2><p className="community-modal-copy">Choose friends to invite to {groupName}.</p><label className="friend-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your friends" /></label><div className="friend-invite-list">{loading ? <p><Loader2 className="spin" size={20} /> Loading friends…</p> : visibleFriends.length === 0 ? <p><Shield size={20} /> No matching friends found.</p> : visibleFriends.map((friend) => <button className={`friend-invite-row ${selected.includes(friend.id) ? 'selected' : ''}`} key={friend.id} onClick={() => toggle(friend.id)}><span><Shield size={20} /></span><strong>{friend.username}</strong>{selected.includes(friend.id) && <Check size={18} />}</button>)}</div><div className="community-modal-actions"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="gold" disabled={sending || loading} onClick={() => void sendInvites()}>{sending ? <><Loader2 size={15} className="spin" /> Sending…</> : `Send ${selected.length || ''} Invite${selected.length === 1 ? '' : 's'}`}</button></div></section></div>;
}
