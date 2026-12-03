import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Radio, Send, Users } from 'lucide-react';
import ChatListScreen from '@/components/ChatListScreen';
import ChatRoomScreen, { type RoomMessage } from '@/components/ChatRoomScreen';
import { supabase } from '@/lib/supabase';

type ChatChannel = 'live-chat' | 'clan-announcements' | 'strategy-room' | 'off-topic' | 'clips-highlights';
type ChatPageProps = { onBack: () => void; onOpenPlayerProfile?: (playerId: string) => void; onOpenPrivateChat?: (playerId: string) => void; privateFriendId?: string; onOpenRewards: () => void };
type Message = RoomMessage & { channel: ChatChannel };
type DirectMessage = { id: string; sender_id: string; receiver_id: string; body: string; created_at: string };
type Friend = { id: string; username: string; avatar_url: string | null };

const channels: Array<{ id: ChatChannel; label: string }> = [
  { id: 'live-chat', label: 'LIVE CHAT' },
  { id: 'clan-announcements', label: 'CLAN ANNOUNCEMENTS' },
  { id: 'strategy-room', label: 'STRATEGY ROOM' },
  { id: 'off-topic', label: 'OFF-TOPIC' },
  { id: 'clips-highlights', label: 'CLIPS & HIGHLIGHTS' },
];

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function Avatar({ name, url }: { name: string; url?: string | null }) {
  return <span className="live-chat-avatar gold normal">{url ? <img src={url} alt="" /> : null}<span className="live-chat-avatar-initial">{name.slice(0, 1).toUpperCase()}</span></span>;
}

export default function ChatPage({ onBack, onOpenPlayerProfile, onOpenPrivateChat, privateFriendId, onOpenRewards }: ChatPageProps) {
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('Player');
  const [activeChannel, setActiveChannel] = useState<ChatChannel>('live-chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [privateFriend, setPrivateFriend] = useState<Friend | null>(null);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const session = await supabase.auth.getSession();
      const user = session.data.session?.user;
      if (!user) { setLoading(false); return; }
      const fallbackName = user.email?.split('@')[0] ?? 'Player';
      const profileResult = await supabase.from('player_profiles').select('username').eq('id', user.id).maybeSingle();
      const name = profileResult.data?.username ?? String(user.user_metadata?.display_name ?? fallbackName);
      if (!mounted) return;
      setUserId(user.id);
      setUserName(name);

      const accepted = await supabase.from('friend_requests').select('sender_id, receiver_id').eq('status', 'accepted').or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`);
      const ids = (accepted.data ?? []).map((row: { sender_id: string; receiver_id: string }) => row.sender_id === user.id ? row.receiver_id : row.sender_id);
      if (ids.length) {
        const friendProfiles = await supabase.from('player_profiles_public').select('id, username, avatar_url').in('id', ids);
        if (mounted) setFriends((friendProfiles.data ?? []) as Friend[]);
      }
      setLoading(false);
    };
    void load();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    const presence = supabase.channel('monarch-live-presence', { config: { presence: { key: userId } } });
    const updatePresence = () => {
      const state = presence.presenceState<{ user_id: string }>();
      setOnlineIds(Object.values(state).flat().map((item) => item.user_id).filter(Boolean));
    };
    presence.on('presence', { event: 'sync' }, updatePresence).on('presence', { event: 'join' }, updatePresence).on('presence', { event: 'leave' }, updatePresence).subscribe(async (status) => {
      if (status === 'SUBSCRIBED') { await presence.track({ user_id: userId, username: userName }); updatePresence(); }
    });
    return () => { void presence.untrack(); void supabase.removeChannel(presence); };
  }, [userId, userName]);

  useEffect(() => {
    if (!userId || !privateFriendId || privateFriendId === userId) return undefined;
    let active = true;
    const loadPrivateChat = async () => {
      const [friendResult, messageResult] = await Promise.all([
        supabase.from('player_profiles_public').select('id, username, avatar_url').eq('id', privateFriendId).maybeSingle(),
        supabase.from('direct_messages').select('id, sender_id, receiver_id, body, created_at').or(`and(sender_id.eq.${userId},receiver_id.eq.${privateFriendId}),and(sender_id.eq.${privateFriendId},receiver_id.eq.${userId})`).order('created_at', { ascending: true }).limit(200),
      ]);
      if (!active) return;
      if (friendResult.data) setPrivateFriend(friendResult.data as Friend);
      if (!messageResult.error) setDirectMessages((messageResult.data ?? []) as DirectMessage[]);
    };
    void loadPrivateChat();
    const channel = supabase.channel(`direct-chat-${userId}-${privateFriendId}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, (payload) => {
      const next = payload.new as DirectMessage;
      if ((next.sender_id === userId && next.receiver_id === privateFriendId) || (next.sender_id === privateFriendId && next.receiver_id === userId)) setDirectMessages((current) => current.some((message) => message.id === next.id) ? current : [...current, next]);
    }).subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [userId, privateFriendId]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    const loadMessages = async () => {
      const result = await supabase.from('live_chat_messages').select('id, channel, sender_id, sender_name, body, created_at').eq('channel', activeChannel).order('created_at', { ascending: true }).limit(200);
      if (active && !result.error) setMessages((result.data ?? []) as Message[]);
    };
    void loadMessages();
    const channel = supabase.channel(`live-chat-${activeChannel}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_chat_messages', filter: `channel=eq.${activeChannel}` }, (payload) => {
      const next = payload.new as Message;
      setMessages((current) => current.some((message) => message.id === next.id) ? current : [...current, next]);
    }).subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [activeChannel, userId]);

  const friendsWithStatus = useMemo(() => friends.map((friend) => ({ ...friend, online: onlineIds.includes(friend.id) })), [friends, onlineIds]);
  const onlineCount = new Set(onlineIds).size;
  const activeLabel = channels.find((channel) => channel.id === activeChannel)?.label ?? 'LIVE CHAT';

  const sendDirectMessage = async (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || !userId || !privateFriendId || sending) return;
    setSending(true);
    const result = await supabase.from('direct_messages').insert({ receiver_id: privateFriendId, body }).select('id, sender_id, receiver_id, body, created_at').maybeSingle();
    setSending(false);
    if (result.error || !result.data) { setNotice('Your message could not be sent.'); return; }
    setDirectMessages((current) => [...current, result.data as DirectMessage]);
    setText('');
  };

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || !userId || sending) return;
    setSending(true);
    const result = await supabase.from('live_chat_messages').insert({ channel: activeChannel, sender_id: userId, sender_name: userName, body }).select('id, channel, sender_id, sender_name, body, created_at').maybeSingle();
    setSending(false);
    if (result.error || !result.data) { setNotice('Your message could not be sent.'); return; }
    const sentMessage = result.data as Message;
    setMessages((current) => current.some((message) => message.id === sentMessage.id) ? current : [...current, sentMessage]);
    setText('');
  };

  if (privateFriendId) return <main className="private-chat-stage"><header className="private-chat-header"><button onClick={onBack} aria-label="Back to live chat"><ArrowLeft size={28} /></button><Avatar name={privateFriend?.username ?? 'Player'} url={privateFriend?.avatar_url} /><div><strong>{privateFriend?.username ?? 'Private Chat'}</strong><small>Private chat <i /></small></div><span className="private-chat-actions"><button aria-label="Call"><Radio size={25} /></button><button aria-label="Video call"><Users size={25} /></button></span></header><section className="private-chat-messages" aria-live="polite">{directMessages.length === 0 ? <div className="private-chat-empty">No messages yet. Start the conversation.</div> : directMessages.map((message) => <article className={`private-chat-bubble ${message.sender_id === userId ? 'mine' : 'theirs'}`} key={message.id}><p>{message.body}</p><time>{formatTime(message.created_at)} {message.sender_id === userId && '✓✓'}</time></article>)}</section><form className="private-chat-composer" onSubmit={sendDirectMessage}><button type="button" aria-label="Attach file">＋</button><input value={text} onChange={(event) => setText(event.target.value)} placeholder="Type a message…" maxLength={2000} disabled={!userId || sending} /><button type="submit" aria-label="Send message" disabled={!text.trim() || sending}><Send size={24} /></button></form>{notice && <button className="live-chat-notice" onClick={() => setNotice('')} role="status">{notice}</button>}</main>;

  if (listOpen) return <ChatListScreen
    channels={channels}
    friends={friendsWithStatus}
    loading={loading}
    onBack={() => setListOpen(false)}
    onOpenChannel={(channelId) => { setActiveChannel(channelId as ChatChannel); setListOpen(false); }}
    onOpenFriend={(friendId) => onOpenPrivateChat ? onOpenPrivateChat(friendId) : onOpenPlayerProfile?.(friendId)}
    onNavigateHome={onBack}
    onOpenRewards={onOpenRewards}
    onOpenProfile={() => onOpenPlayerProfile?.(userId)}
  />;

  return <ChatRoomScreen
    title={activeLabel}
    onlineCount={onlineCount}
    messages={messages}
    userId={userId}
    text={text}
    onTextChange={setText}
    onSend={sendMessage}
    sending={sending}
    notice={notice}
    onDismissNotice={() => setNotice('')}
    onBack={onBack}
    onOpenMenu={() => setListOpen(true)}
    formatTime={formatTime}
  />;
}
