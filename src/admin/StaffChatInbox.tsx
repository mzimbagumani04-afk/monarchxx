import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, Filter, Lock, MessageCircle, Unlock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { TOURNAMENT_GAMES, gameLabel } from '@/lib/tournament-games';
import AdminChatThread, { type ChatSenderRole } from '@/components/AdminChatThread';
import type { AdminRole } from '@/admin/roles';
import './staff-chat.css';

type Props = { viewerRole: AdminRole };

type ThreadRow = {
  player_id: string;
  assigned_admin_id: string | null;
  admin_display_name: string | null;
  status: string;
  last_message_at: string | null;
  last_message_from: string | null;
  game_tag: string | null;
};

type SavedChatRow = {
  id: string;
  player_id: string;
  player_username: string;
  admin_display_name: string | null;
  created_at: string;
};

type ProfileRow = { id: string; username: string | null };
type ThreadSummary = {
  playerId: string;
  username: string;
  assignedAdminId: string | null;
  adminDisplayName: string | null;
  status: string;
  lastAt: string;
  lastFromPlayer: boolean;
  gameTag: string | null;
};
type SavedChat = {
  id: string;
  playerId: string;
  username: string;
  adminDisplayName: string | null;
  savedAt: string;
};

const formatTime = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function StaffChatInbox({ viewerRole }: Props) {
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [savedChats, setSavedChats] = useState<SavedChat[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [releasing, setReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState('');
  const [activeTab, setActiveTab] = useState<'inbox' | 'saved'>('inbox');
  const [newMessageBadge, setNewMessageBadge] = useState(0);
  const [currentIsSaved, setCurrentIsSaved] = useState(false);
  const [gameFilter, setGameFilter] = useState<string | '__all'>('__all');

  const loadThreads = useCallback(async () => {
    const threadRes = await supabase
      .from('admin_chat_threads')
      .select('player_id, assigned_admin_id, admin_display_name, status, last_message_at, last_message_from, game_tag')
      .order('last_message_at', { ascending: false, nullsFirst: false });

    if (threadRes.error) {
      setError('Conversations could not be loaded.');
      setLoading(false);
      return;
    }

    const threadRows = (threadRes.data ?? []) as ThreadRow[];
    const ids = threadRows.map((t) => t.player_id);
    const names = new Map<string, string>();
    if (ids.length > 0) {
      const profiles = await supabase.from('player_profiles').select('id, username').in('id', ids);
      if (!profiles.error) {
        for (const profile of (profiles.data ?? []) as ProfileRow[]) names.set(profile.id, profile.username ?? 'Player');
      }
    }

    setThreads(threadRows.map((row) => ({
      playerId: row.player_id,
      username: names.get(row.player_id) ?? 'Player',
      assignedAdminId: row.assigned_admin_id,
      adminDisplayName: row.admin_display_name,
      status: row.status,
      lastAt: row.last_message_at ?? new Date().toISOString(),
      lastFromPlayer: row.last_message_from === 'player',
      gameTag: row.game_tag,
    })));
    setError('');
    setLoading(false);
  }, []);

  const loadSavedChats = useCallback(async () => {
    if (!viewerId) return;
    const res = await supabase
      .from('admin_saved_chats')
      .select('id, player_id, player_username, admin_display_name, created_at')
      .eq('admin_id', viewerId)
      .order('created_at', { ascending: false });
    if (!res.error) {
      const rows = (res.data ?? []) as SavedChatRow[];
      setSavedChats(rows.map((row) => ({
        id: row.id,
        playerId: row.player_id,
        username: row.player_username,
        adminDisplayName: row.admin_display_name,
        savedAt: row.created_at,
      })));
    }
  }, [viewerId]);

  useEffect(() => {
    let active = true;
    const loadViewer = async () => {
      const session = await supabase.auth.getSession();
      if (active) setViewerId(session.data.session?.user.id ?? null);
    };
    void loadViewer();
    void loadThreads();

    const channel = supabase
      .channel('staff-admin-chat')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_chat_threads' }, () => { void loadThreads(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_chat_messages' }, (payload) => {
        void loadThreads();
        const row = payload.new as { sender_role: string };
        if (row.sender_role === 'player') {
          setNewMessageBadge((prev) => prev + 1);
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_saved_chats' }, () => { void loadSavedChats(); })
      .subscribe();

    return () => { active = false; void supabase.removeChannel(channel); };
  }, [loadThreads, loadSavedChats]);

  useEffect(() => { void loadSavedChats(); }, [loadSavedChats]);

  const availableGames = useMemo(() => {
    const set = new Set<string>();
    for (const t of threads) { if (t.gameTag) set.add(t.gameTag); }
    return TOURNAMENT_GAMES.filter((g) => set.has(g.value));
  }, [threads]);

  const filteredThreads = useMemo(() => {
    if (gameFilter === '__all') return threads;
    return threads.filter((t) => t.gameTag === gameFilter);
  }, [threads, gameFilter]);

  const selected = threads.find((thread) => thread.playerId === selectedId) ?? null;
  const waitingCount = threads.filter((t) => t.status === 'waiting').length;
  const myAssignedCount = viewerId ? threads.filter((t) => t.assignedAdminId === viewerId).length : 0;

  const handleRelease = async () => {
    if (!selectedId || releasing) return;
    setReleasing(true);
    setReleaseError('');
    const res = await supabase.rpc('release_admin_chat_thread', { p_player_id: selectedId });
    setReleasing(false);
    if (res.error) {
      setReleaseError(res.error.message.includes('assigned to you') ? 'You can only release chats assigned to you.' : 'Could not release this chat.');
      return;
    }
    setReleaseError('');
    void loadThreads();
  };

  const isAssignedToMe = selected && viewerId && selected.assignedAdminId === viewerId;
  const isAssignedToOther = selected && selected.assignedAdminId !== null && selected.assignedAdminId !== viewerId;

  const handleSelectThread = (playerId: string) => {
    setSelectedId(playerId);
    setReleaseError('');
    setNewMessageBadge(0);
  };

  const listItems: Array<{ key: string; label: string; subLabel: string; time: string; badge?: string; badgeClass?: string; gameTag?: string; onClick: () => void; isSelected: boolean; extraClass: string }> = [];

  if (activeTab === 'inbox') {
    for (const thread of filteredThreads) {
      const isMine = thread.assignedAdminId === viewerId;
      const isOther = thread.assignedAdminId !== null && thread.assignedAdminId !== viewerId;
      let badge: string | undefined;
      let badgeClass: string | undefined;
      if (thread.status === 'waiting') { badge = 'Waiting'; badgeClass = 'waiting-badge'; }
      else if (isMine) { badge = 'You'; badgeClass = 'mine-badge'; }
      else if (isOther) { badge = thread.adminDisplayName ?? 'Taken'; badgeClass = 'other-badge'; }
      listItems.push({
        key: thread.playerId,
        label: thread.username,
        subLabel: thread.gameTag ? gameLabel(thread.gameTag) : '',
        time: formatTime(thread.lastAt),
        badge, badgeClass,
        gameTag: thread.gameTag ?? undefined,
        onClick: () => handleSelectThread(thread.playerId),
        isSelected: thread.playerId === selectedId,
        extraClass: `${thread.status === 'waiting' ? 'is-waiting' : ''} ${isMine ? 'is-mine' : ''} ${isOther ? 'is-other' : ''}`,
      });
    }
  } else {
    for (const chat of savedChats) {
      listItems.push({
        key: chat.id,
        label: chat.username,
        subLabel: chat.adminDisplayName ? `Handled by ${chat.adminDisplayName}` : 'Saved chat',
        time: `Saved ${formatTime(chat.savedAt)}`,
        badge: 'Saved',
        badgeClass: 'saved-badge',
        onClick: () => handleSelectThread(chat.playerId),
        isSelected: chat.playerId === selectedId,
        extraClass: 'is-saved',
      });
    }
  }

  return <section className="staff-chat">
    <aside className="staff-chat-list">
      <header>
        <div className="staff-chat-tabs">
          <button type="button" className={activeTab === 'inbox' ? 'active' : ''} onClick={() => setActiveTab('inbox')}>
            <MessageCircle size={16} /> Inbox
            {newMessageBadge > 0 && activeTab !== 'inbox' && <b className="staff-chat-new-badge">{newMessageBadge}</b>}
          </button>
          <button type="button" className={activeTab === 'saved' ? 'active' : ''} onClick={() => setActiveTab('saved')}>
            <Bookmark size={16} /> Saved
            {savedChats.length > 0 && <span className="staff-chat-saved-count">{savedChats.length}</span>}
          </button>
        </div>
      </header>
      {activeTab === 'inbox' && waitingCount > 0 && <div className="staff-chat-waiting-banner">{waitingCount} waiting for response</div>}
      {activeTab === 'inbox' && myAssignedCount > 0 && <div className="staff-chat-my-count">You are handling {myAssignedCount} chat{myAssignedCount !== 1 ? 's' : ''}</div>}
      {activeTab === 'inbox' && newMessageBadge > 0 && <div className="staff-chat-new-notice">{newMessageBadge} new player message{newMessageBadge !== 1 ? 's' : ''}</div>}
      {activeTab === 'inbox' && availableGames.length > 0 && (
        <div className="staff-chat-filters">
          <span className="staff-chat-filters-label"><Filter size={13} /> Filter by game</span>
          <div className="staff-chat-filter-tags">
            <button type="button" className={gameFilter === '__all' ? 'active' : ''} onClick={() => setGameFilter('__all')}>All</button>
            {availableGames.map((g) => (
              <button key={g.value} type="button" className={gameFilter === g.value ? 'active' : ''} onClick={() => setGameFilter(g.value)}>{g.label}</button>
            ))}
          </div>
        </div>
      )}
      {loading && activeTab === 'inbox' ? <p className="staff-chat-note">Loading conversations…</p>
      : error ? <p className="staff-chat-note" role="alert">{error}</p>
      : listItems.length === 0 ? <div className="staff-chat-empty">{activeTab === 'saved' ? <Bookmark size={26} /> : <MessageCircle size={26} />}<p>{activeTab === 'saved' ? 'No saved chats yet. Save a chat to keep it for later.' : gameFilter !== '__all' ? 'No conversations tagged with this game.' : 'No player messages yet.'}</p></div>
      : <ul>{listItems.map((item) => (
        <li key={item.key}>
          <button type="button" className={`${item.isSelected ? 'selected' : ''} ${item.extraClass}`} onClick={item.onClick}>
            <strong>{item.label}</strong>
            {item.subLabel && <span className="staff-chat-sub-label">{item.subLabel}</span>}
            {item.badge && <span className="staff-chat-thread-status"><em className={item.badgeClass}>{item.badge}</em></span>}
            <small>{item.time}</small>
          </button>
        </li>
      ))}</ul>}
    </aside>
    <div className="staff-chat-pane">
      {selected && viewerId
        ? <>
            <div className="staff-chat-pane-toolbar">
              {isAssignedToMe && <button type="button" className="staff-chat-release-btn" onClick={() => void handleRelease()} disabled={releasing}>
                {releasing ? 'Releasing…' : <><Unlock size={15} /> Release chat</>}
              </button>}
              {isAssignedToOther && <span className="staff-chat-locked-notice"><Lock size={14} /> Handled by {selected.adminDisplayName ?? 'another admin'}</span>}
              {selected.status === 'waiting' && <span className="staff-chat-waiting-notice">Waiting — first reply claims this chat</span>}
              {currentIsSaved && <span className="staff-chat-saved-tag"><Bookmark size={14} /> Saved</span>}
            </div>
            {releaseError && <p className="staff-chat-release-error">{releaseError}</p>}
            <AdminChatThread key={selected.playerId} playerId={selected.playerId} viewerId={viewerId} viewerRole={viewerRole as ChatSenderRole} title={`Chat with ${selected.username}`} onSavedChange={setCurrentIsSaved} />
          </>
        : <div className="staff-chat-empty"><MessageCircle size={26} /><p>Select a {activeTab === 'saved' ? 'saved chat' : 'player'} to open the conversation.</p></div>}
    </div>
  </section>;
}
