import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bookmark, BookmarkCheck, Download, Loader2, Lock, NotebookPen, Send, StickyNote, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { TOURNAMENT_GAMES, gameLabel } from '@/lib/tournament-games';
import type { AdminRole } from '@/admin/roles';
import './group-chat.css';

export type ChatSenderRole = 'player' | AdminRole;
type ChatMessage = { id: string; sender_id: string; sender_role: ChatSenderRole; body: string; created_at: string };
type ThreadInfo = { assigned_admin_id: string | null; admin_display_name: string | null; status: string; game_tag: string | null };
type ChatNote = { id: string; admin_id: string; body: string; created_at: string };

type Props = {
  playerId: string;
  viewerId: string;
  viewerRole: ChatSenderRole;
  title: string;
  onSavedChange?: (isSaved: boolean) => void;
};

const MESSAGE_LIMIT = 200;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_NOTE_LENGTH = 1000;

const formatTime = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const formatFull = (iso: string) => new Date(iso).toLocaleString([], { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const senderLabel = (message: ChatMessage, viewerId: string, adminName: string | null) => {
  if (message.sender_id === viewerId) return 'You';
  if (message.sender_role === 'player') return 'Player';
  return adminName ?? 'Monarch Team';
};

export default function AdminChatThread({ playerId, viewerId, viewerRole, title, onSavedChange }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [threadInfo, setThreadInfo] = useState<ThreadInfo | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [savingChat, setSavingChat] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notes, setNotes] = useState<ChatNote[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSending, setNoteSending] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [gameTag, setGameTag] = useState<string | null>(null);
  const [savingTag, setSavingTag] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const isStaff = viewerRole !== 'player';
  const canReply = !isStaff || !threadInfo || threadInfo.assigned_admin_id === null || threadInfo.assigned_admin_id === viewerId;

  useEffect(() => {
    let active = true;
    setLoading(true);
    const loadMessages = async () => {
      const [msgRes, threadRes, savedRes] = await Promise.all([
        supabase
          .from('admin_chat_messages')
          .select('id, sender_id, sender_role, body, created_at')
          .eq('player_id', playerId)
          .order('created_at', { ascending: false })
          .limit(MESSAGE_LIMIT),
        supabase
          .from('admin_chat_threads')
          .select('assigned_admin_id, admin_display_name, status, game_tag')
          .eq('player_id', playerId)
          .maybeSingle(),
        isStaff
          ? supabase.from('admin_saved_chats').select('id').eq('admin_id', viewerId).eq('player_id', playerId).maybeSingle()
          : Promise.resolve({ data: null, error: null } as { data: { id: string } | null; error: unknown }),
      ]);
      if (!active) return;
      if (msgRes.error) {
        setLoadError(true);
      } else {
        setLoadError(false);
        setMessages(((msgRes.data ?? []) as ChatMessage[]).reverse());
      }
      if (!threadRes.error && threadRes.data) {
        const info = threadRes.data as ThreadInfo;
        setThreadInfo(info);
        setGameTag(info.game_tag);
      }
      setIsSaved(Boolean(savedRes.data));
      setLoading(false);
    };
    void loadMessages();

    const channel = supabase
      .channel(`admin-chat-${playerId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_chat_messages', filter: `player_id=eq.${playerId}` }, (payload) => {
        const row = payload.new as ChatMessage;
        setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_chat_threads', filter: `player_id=eq.${playerId}` }, (payload) => {
        const row = payload.new as ThreadInfo;
        setThreadInfo(row);
        setGameTag(row.game_tag);
      })
      .subscribe();

    return () => { active = false; void supabase.removeChannel(channel); };
  }, [playerId, isStaff, viewerId]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    onSavedChange?.(isSaved);
  }, [isSaved, onSavedChange]);

  useEffect(() => {
    if (!isStaff || !showNotes) return;
    let active = true;
    const loadNotes = async () => {
      const res = await supabase
        .from('admin_chat_notes')
        .select('id, admin_id, body, created_at')
        .eq('player_id', playerId)
        .order('created_at', { ascending: false });
      if (active && !res.error) setNotes((res.data ?? []) as ChatNote[]);
    };
    void loadNotes();

    const channel = supabase
      .channel(`admin-chat-notes-${playerId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_chat_notes', filter: `player_id=eq.${playerId}` }, (payload) => {
        const row = payload.new as ChatNote;
        setNotes((prev) => (prev.some((n) => n.id === row.id) ? prev : [row, ...prev]));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'admin_chat_notes', filter: `player_id=eq.${playerId}` }, (payload) => {
        const row = payload.old as { id: string };
        setNotes((prev) => prev.filter((n) => n.id !== row.id));
      })
      .subscribe();

    return () => { active = false; void supabase.removeChannel(channel); };
  }, [isStaff, showNotes, playerId]);

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    if (body.length > MAX_MESSAGE_LENGTH) { setSendError(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters.`); return; }

    setSending(true);
    setSendError('');
    const res = await supabase
      .from('admin_chat_messages')
      .insert({ player_id: playerId, sender_id: viewerId, sender_role: viewerRole, body })
      .select('id, sender_id, sender_role, body, created_at')
      .maybeSingle();
    setSending(false);

    if (res.error || !res.data) {
      const hint = res.error?.message?.includes('handled by another admin')
        ? 'This conversation is being handled by another admin. You can view it but cannot reply.'
        : 'Message could not be sent. Please try again.';
      setSendError(hint);
      return;
    }
    const row = res.data as ChatMessage;
    setDraft('');
    setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
  };

  const toggleSave = async () => {
    if (savingChat) return;
    setSavingChat(true);
    if (isSaved) {
      const res = await supabase.from('admin_saved_chats').delete().eq('admin_id', viewerId).eq('player_id', playerId);
      if (!res.error) setIsSaved(false);
    } else {
      const displayName = threadInfo?.admin_display_name ?? null;
      const usernameRes = await supabase.from('player_profiles').select('username').eq('id', playerId).maybeSingle();
      const username = (usernameRes.data as { username: string } | null)?.username ?? 'Player';
      const res = await supabase.from('admin_saved_chats').insert({
        admin_id: viewerId,
        player_id: playerId,
        player_username: username,
        admin_display_name: displayName,
      });
      if (!res.error) setIsSaved(true);
    }
    setSavingChat(false);
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    let exportMessages = messages;
    if (messages.length >= MESSAGE_LIMIT) {
      const fullRes = await supabase
        .from('admin_chat_messages')
        .select('id, sender_id, sender_role, body, created_at')
        .eq('player_id', playerId)
        .order('created_at', { ascending: true });
      if (!fullRes.error && fullRes.data) exportMessages = (fullRes.data as ChatMessage[]);
    }
    const name = threadInfo?.admin_display_name ?? 'Unassigned';
    const game = gameTag ? gameLabel(gameTag) : 'N/A';
    const header = [
      'MONARCH GAMING — ADMIN CHAT TRANSCRIPT',
      `Conversation: ${title}`,
      `Admin: ${name}`,
      `Game tag: ${game}`,
      `Status: ${threadInfo?.status ?? 'unknown'}`,
      `Messages: ${exportMessages.length}`,
      `Exported: ${new Date().toLocaleString()}`,
      '='.repeat(50),
      '',
    ].join('\n');
    const body = exportMessages.map((m) => {
      const sender = senderLabel(m, viewerId, threadInfo?.admin_display_name ?? null);
      return `[${formatFull(m.created_at)}] ${sender}:\n${m.body}\n`;
    }).join('\n');
    const content = header + body;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admin-chat-${playerId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExporting(false);
  };

  const addNote = async (event: FormEvent) => {
    event.preventDefault();
    const body = noteDraft.trim();
    if (!body || noteSending) return;
    if (body.length > MAX_NOTE_LENGTH) { setNoteError(`Notes can be up to ${MAX_NOTE_LENGTH} characters.`); return; }
    setNoteSending(true);
    setNoteError('');
    const res = await supabase
      .from('admin_chat_notes')
      .insert({ player_id: playerId, admin_id: viewerId, body })
      .select('id, admin_id, body, created_at')
      .maybeSingle();
    setNoteSending(false);
    if (res.error || !res.data) { setNoteError('Could not save note. Please try again.'); return; }
    const row = res.data as ChatNote;
    setNotes((prev) => (prev.some((n) => n.id === row.id) ? prev : [row, ...prev]));
    setNoteDraft('');
  };

  const deleteNote = async (noteId: string) => {
    const res = await supabase.from('admin_chat_notes').delete().eq('id', noteId).eq('admin_id', viewerId);
    if (!res.error) setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const updateGameTag = async (value: string) => {
    if (savingTag) return;
    const newTag = value === '__none' ? null : value;
    setSavingTag(true);
    const res = await supabase
      .from('admin_chat_threads')
      .update({ game_tag: newTag })
      .eq('player_id', playerId);
    setSavingTag(false);
    if (!res.error) {
      setGameTag(newTag);
      setThreadInfo((prev) => prev ? { ...prev, game_tag: newTag } : prev);
    }
  };

  const displayName = threadInfo?.admin_display_name ?? null;
  const headerTitle = isStaff ? title : (displayName ? `${displayName} · Monarch Admin` : title);
  const headerStatus = isStaff && threadInfo
    ? threadInfo.assigned_admin_id === null
      ? 'Waiting for response'
      : threadInfo.assigned_admin_id === viewerId
        ? 'You are handling this chat'
        : `Handled by ${displayName ?? 'another admin'}`
    : null;

  return <section className="group-chat">
    <header className="group-chat-header">
      <div>
        <h2>{headerTitle}</h2>
        {headerStatus && <span className="group-chat-status">{headerStatus}</span>}
      </div>
      <div className="group-chat-header-actions">
        {isStaff && <button type="button" className="group-chat-save-btn" onClick={() => void handleExport()} disabled={exporting || loading} aria-label="Export transcript" title="Export full transcript as text file">
          {exporting ? <Loader2 className="spin" size={16} /> : <Download size={16} />}
          Export
        </button>}
        {isStaff && <button type="button" className={`group-chat-save-btn${isSaved ? ' saved' : ''}`} onClick={() => void toggleSave()} disabled={savingChat || loading} aria-label={isSaved ? 'Unsave chat' : 'Save chat'} title={isSaved ? 'Saved — click to remove' : 'Save this chat for later'}>
          {savingChat ? <Loader2 className="spin" size={16} /> : isSaved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
          {isSaved ? 'Saved' : 'Save'}
        </button>}
        <span className="group-chat-live"><i />LIVE</span>
      </div>
    </header>

    {isStaff && (
      <div className="group-chat-tag-bar">
        <label className="group-chat-tag-label"><StickyNote size={14} /> Game tag</label>
        <select
          className="group-chat-tag-select"
          value={gameTag ?? '__none'}
          onChange={(e) => void updateGameTag(e.target.value)}
          disabled={savingTag}
        >
          <option value="__none">No game tag</option>
          {TOURNAMENT_GAMES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
        {savingTag && <Loader2 className="spin" size={14} />}
      </div>
    )}

    {loading ? <div className="group-chat-locked"><Loader2 className="spin" size={26} /><p>Loading messages…</p></div>
    : loadError ? <div className="group-chat-locked"><p>Messages could not be loaded right now.</p></div>
    : <div className="group-chat-list" ref={listRef}>
      {messages.length === 0 && <div className="group-chat-empty"><p>No messages yet. Send a message to start the conversation.</p></div>}
      {messages.map((message) => {
        const own = message.sender_id === viewerId;
        return <article key={message.id} className={`group-chat-message${own ? ' own' : ''}`}>
          <div className="group-chat-meta"><strong>{senderLabel(message, viewerId, displayName)}</strong><span>{formatTime(message.created_at)}</span></div>
          <p className="group-chat-body">{message.body}</p>
        </article>;
      })}
    </div>}

    {!canReply && <div className="group-chat-locked"><Lock size={20} /><p>This conversation is being handled by {displayName ?? 'another admin'}. You can view the messages but cannot reply.</p></div>}
    {sendError && <p className="group-chat-error">{sendError}</p>}

    {isStaff && showNotes && (
      <div className="group-chat-notes-panel">
        <div className="group-chat-notes-header">
          <strong><NotebookPen size={15} /> Internal notes (staff only)</strong>
          <button type="button" className="group-chat-notes-close" onClick={() => setShowNotes(false)} aria-label="Close notes"><X size={16} /></button>
        </div>
        <form className="group-chat-notes-form" onSubmit={(e) => void addNote(e)}>
          <input
            type="text"
            value={noteDraft}
            maxLength={MAX_NOTE_LENGTH}
            placeholder="Add a private note visible only to staff…"
            aria-label="Internal note"
            onChange={(e) => setNoteDraft(e.target.value)}
            disabled={noteSending}
          />
          <button type="submit" disabled={noteSending || !noteDraft.trim()}>
            {noteSending ? <Loader2 className="spin" size={16} /> : <Send size={16} />}
          </button>
        </form>
        {noteError && <p className="group-chat-error">{noteError}</p>}
        <div className="group-chat-notes-list">
          {notes.length === 0
            ? <p className="group-chat-notes-empty">No notes yet. Add a note to keep track of context for this player.</p>
            : notes.map((note) => (
              <div key={note.id} className="group-chat-note-item">
                <div className="group-chat-note-meta">
                  <span>{formatTime(note.created_at)}</span>
                  {note.admin_id === viewerId && <button type="button" className="group-chat-note-delete" onClick={() => void deleteNote(note.id)} aria-label="Delete note"><Trash2 size={13} /></button>}
                </div>
                <p>{note.body}</p>
              </div>
            ))}
        </div>
      </div>
    )}

    <div className="group-chat-actions-bar">
      {canReply && <form className="group-chat-form" onSubmit={(event) => void sendMessage(event)}>
        <input
          type="text"
          value={draft}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Type your message…"
          aria-label="Message"
          onChange={(event) => setDraft(event.target.value)}
          disabled={loading || loadError || sending}
        />
        <button type="submit" disabled={sending || !draft.trim() || loading || loadError}>
          {sending ? <Loader2 className="spin" size={18} /> : <Send size={18} />} Send
        </button>
      </form>}
      {isStaff && !showNotes && <button type="button" className="group-chat-notes-toggle" onClick={() => setShowNotes(true)}>
        <NotebookPen size={16} /> Notes {notes.length > 0 && <span className="group-chat-notes-count">{notes.length}</span>}
      </button>}
    </div>
  </section>;
}
