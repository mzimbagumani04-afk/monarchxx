import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Lock, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import './group-chat.css';

type ChatMessage = { id: string; sender_id: string; sender_name: string; body: string; created_at: string };

type Props = {
  scopeType: 'clan' | 'team';
  groupId: string;
  currentUserId: string | null;
  isMember: boolean;
};

const MESSAGE_LIMIT = 100;
const MAX_MESSAGE_LENGTH = 2000;

const formatTime = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function GroupChatPanel({ scopeType, groupId, currentUserId, isMember }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [senderName, setSenderName] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMember || !currentUserId) return;
    let active = true;
    const loadName = async () => {
      const res = await supabase.from('player_profiles').select('username').eq('id', currentUserId).maybeSingle();
      if (active) setSenderName((res.data as { username: string } | null)?.username ?? null);
    };
    void loadName();
    return () => { active = false; };
  }, [currentUserId, isMember]);

  useEffect(() => {
    if (!isMember) { setLoading(false); return; }
    let active = true;
    const loadMessages = async () => {
      const res = await supabase
        .from('group_chat_messages')
        .select('id, sender_id, sender_name, body, created_at')
        .eq('scope_type', scopeType)
        .eq('scope_id', groupId)
        .order('created_at', { ascending: false })
        .limit(MESSAGE_LIMIT);
      if (!active) return;
      if (res.error) {
        setLoadError(true);
      } else {
        setLoadError(false);
        setMessages(((res.data ?? []) as ChatMessage[]).reverse());
      }
      setLoading(false);
    };
    void loadMessages();

    const channel = supabase
      .channel(`group-chat-${scopeType}-${groupId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_chat_messages', filter: `scope_id=eq.${groupId}` }, (payload) => {
        const row = payload.new as ChatMessage;
        setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
      })
      .subscribe();

    return () => { active = false; void supabase.removeChannel(channel); };
  }, [groupId, scopeType, isMember]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !currentUserId || sending) return;
    if (!senderName) { setSendError('Your player name is needed before you can chat.'); return; }
    if (body.length > MAX_MESSAGE_LENGTH) { setSendError(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters.`); return; }

    setSending(true);
    setSendError('');
    const res = await supabase
      .from('group_chat_messages')
      .insert({ scope_type: scopeType, scope_id: groupId, sender_id: currentUserId, sender_name: senderName, body })
      .select('id, sender_id, sender_name, body, created_at')
      .maybeSingle();
    setSending(false);

    if (res.error || !res.data) { setSendError('Message could not be sent. Please try again.'); return; }
    const row = res.data as ChatMessage;
    setDraft('');
    setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
  };

  if (!currentUserId) {
    return <section className="group-chat"><div className="group-chat-locked"><Lock size={26} /><p>Sign in and join this clan to chat with its members.</p></div></section>;
  }

  if (!isMember) {
    return <section className="group-chat"><div className="group-chat-locked"><Lock size={26} /><p>Join this clan to see its chat.</p></div></section>;
  }

  return <section className="group-chat">
    <header className="group-chat-header">
      <h2>Clan Chat</h2>
      <span className="group-chat-live"><i />LIVE</span>
    </header>

    {loading ? <div className="group-chat-locked"><Loader2 className="spin" size={26} /><p>Loading messages…</p></div>
    : loadError ? <div className="group-chat-locked"><Lock size={26} /><p>Messages could not be loaded right now.</p></div>
    : <div className="group-chat-list" ref={listRef}>
      {messages.length === 0 && <div className="group-chat-empty"><p>No messages yet. Start the strategy talk.</p></div>}
      {messages.map((message) => {
        const own = message.sender_id === currentUserId;
        return <article key={message.id} className={`group-chat-message${own ? ' own' : ''}`}>
          <div className="group-chat-meta"><strong>{message.sender_name}</strong><span>{formatTime(message.created_at)}</span></div>
          <p className="group-chat-body">{message.body}</p>
        </article>;
      })}
    </div>}

    {sendError && <p className="group-chat-error">{sendError}</p>}
    <form className="group-chat-form" onSubmit={(event) => void sendMessage(event)}>
      <input
        type="text"
        value={draft}
        maxLength={MAX_MESSAGE_LENGTH}
        placeholder="Share a strategy with your clan…"
        aria-label="Message"
        onChange={(event) => setDraft(event.target.value)}
        disabled={loading || loadError}
      />
      <button type="submit" disabled={sending || !draft.trim() || loading || loadError}>
        {sending ? <Loader2 className="spin" size={18} /> : <Send size={18} />} Send
      </button>
    </form>
  </section>;
}
