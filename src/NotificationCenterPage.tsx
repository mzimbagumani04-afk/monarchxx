import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Check, ChevronLeft, ChevronDown, Gift, Home, MessageCircle, MessageSquare, ShieldAlert, Trophy, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import MonarchLogo from '@/components/MonarchLogo';
import { loadPlayerNotifications, setNotificationItemState, subscribeToPlayerNotifications, type NotificationAction, type NotificationCategory, type NotificationItem } from '@/lib/player-notifications';
type NotificationCenterPageProps = { onNavigateHome: () => void; onNavigateChats: () => void; onNavigateRewards: () => void; onNavigateProfile: () => void; onOpenPrivateChat?: (playerId: string) => void; onSelectTournament?: (id: string, title: string) => void };

const categoryConfig: Record<NotificationCategory, { label: string; description: string; color: string }> = {
  tournaments: { label: 'TOURNAMENTS', description: 'Registrations and match updates.', color: 'green' },
  rewards: { label: 'REWARDS', description: 'Wallet activity and earned rewards.', color: 'red' },
  messages: { label: 'MESSAGES', description: 'Direct messages, friend requests, and post activity.', color: 'blue' },
  system: { label: 'SYSTEM ALERTS', description: 'Important account and platform updates.', color: 'purple' },
};

function relativeTime(value: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 1000));
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function NotificationIcon({ category }: { category: NotificationCategory }) {
  if (category === 'tournaments') return <Trophy size={21} />;
  if (category === 'rewards') return <Gift size={21} />;
  if (category === 'messages') return <MessageCircle size={21} />;
  return <ShieldAlert size={21} />;
}

export default function NotificationCenterPage({ onNavigateHome, onNavigateChats, onNavigateRewards, onNavigateProfile, onOpenPrivateChat, onSelectTournament }: NotificationCenterPageProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'categorized' | 'simple'>('categorized');
  const [openSections, setOpenSections] = useState<Record<NotificationCategory, boolean>>({ tournaments: true, rewards: true, messages: true, system: true });
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const session = await supabase.auth.getSession();
    const id = session.data.session?.user.id;
    if (!id) { setLoading(false); return; }
    setUserId(id);
    setNotifications(await loadPlayerNotifications(id));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!userId) return undefined;
    return subscribeToPlayerNotifications(userId, `notification-center-${userId}`, () => { void load(); });
  }, [userId, load]);

  const unreadCount = useMemo(() => notifications.filter((item) => item.unread).length, [notifications]);
  const markAllRead = async () => {
    if (!userId) return;
    const now = new Date().toISOString();
    const result = await supabase.from('player_notification_read_state').upsert({ user_id: userId, last_read_at: now, updated_at: now });
    if (result.error) { setNotice('Notifications could not be marked as read.'); return; }
    setNotifications((current) => current.map((item) => ({ ...item, unread: false })));
  };
  const openNotification = async (item: NotificationItem) => {
    if (item.unread && userId) void setNotificationItemState(userId, item.id, 'read');
    if (item.category === 'tournaments' && item.relatedId && onSelectTournament) onSelectTournament(item.relatedId, item.title);
    else if (item.category === 'messages') { if (item.senderId && onOpenPrivateChat) onOpenPrivateChat(item.senderId); else onNavigateChats(); }
    else if (item.category === 'rewards') onNavigateRewards();
  };
  const respondToAction = async (action: NotificationAction, decision: 'accepted' | 'declined') => {
    const functionName = action.type === 'invite' ? 'respond_to_group_invite' : 'respond_to_group_join_request';
    const parameterName = action.type === 'invite' ? 'p_invite_id' : 'p_request_id';
    const result = await supabase.rpc(functionName, { [parameterName]: action.id, p_decision: decision });
    if (result.error) { setNotice(decision === 'accepted' ? 'This action could not be completed.' : 'This response could not be saved.'); return; }
    setNotice(decision === 'accepted' ? 'Accepted successfully.' : 'Declined successfully.');
    await load();
  };
  const updateItemState = async (item: NotificationItem, action: 'read' | 'dismiss') => {
    if (!userId) return;
    const result = await setNotificationItemState(userId, item.id, action);
    if (result.error) { setNotice('That update could not be saved.'); return; }
    await load();
  };
  const categories = (Object.keys(categoryConfig) as NotificationCategory[]).map((category) => ({ category, items: notifications.filter((item) => item.category === category) })).filter(({ items }) => items.length > 0);

  return <main className="notification-center-page"><header className="notification-center-header"><button className="notification-center-back" onClick={onNavigateProfile} aria-label="Back"><ChevronLeft size={21} /></button><MonarchLogo /><div><strong>NOTIFICATION CENTER</strong><small>{unreadCount ? `${unreadCount} unread updates` : 'All caught up'}</small></div><Bell className="notification-center-bell" size={27} /></header><div className="notification-center-content"><div className="notification-title-row"><div><p className="notification-kicker">LIVE PLAYER UPDATES</p><h1>Notifications</h1></div><button className="notification-mark-read" onClick={() => void markAllRead()}><Check size={17} /> Mark all as read</button></div><p className="notification-intro">Stay updated with tournaments, rewards, messages, and system alerts.</p><div className="notification-view-toggle"><button className={mode === 'categorized' ? 'active' : ''} onClick={() => setMode('categorized')}>CATEGORIZED</button><button className={mode === 'simple' ? 'active' : ''} onClick={() => setMode('simple')}>SIMPLE LIST</button></div>{loading ? <div className="notification-empty">Loading your live updates…</div> : notifications.length === 0 ? <div className="notification-empty"><Bell size={30} /><strong>No notifications yet</strong><span>New account activity will appear here.</span></div> : mode === 'simple' ? <section className="notification-simple-list">{notifications.map((item) => <NotificationRow item={item} onOpen={() => void openNotification(item)} onMarkRead={() => void updateItemState(item, 'read')} onDismiss={() => void updateItemState(item, 'dismiss')} onAction={(action, decision) => void respondToAction(action, decision)} />)}</section> : <div className="notification-category-list">{categories.map(({ category, items }) => { const config = categoryConfig[category]; const isOpen = openSections[category]; return <section className={`notification-category ${config.color}`} key={category}><button className="notification-category-heading" onClick={() => setOpenSections((current) => ({ ...current, [category]: !current[category] }))}><span className="notification-category-icon"><NotificationIcon category={category} /></span><span><strong>{config.label}</strong><small>{config.description}</small></span><i className={items.some((item) => item.unread) ? 'has-unread' : ''} /><ChevronDown className={isOpen ? '' : 'collapsed'} size={22} /></button>{isOpen && <div className="notification-category-items">{items.map((item) => <NotificationRow item={item} onOpen={() => void openNotification(item)} onMarkRead={() => void updateItemState(item, 'read')} onDismiss={() => void updateItemState(item, 'dismiss')} onAction={(action, decision) => void respondToAction(action, decision)} />)}</div>}</section>; })}</div>}<footer className="notification-center-footer"><MonarchLogo /><span>You’re all caught up! <b>Enjoy your game.</b></span><button onClick={onNavigateProfile}>View Settings</button></footer></div><nav className="notification-center-nav"><button onClick={onNavigateHome}><Home size={21} /><span>Home</span></button><button onClick={onNavigateChats}><MessageSquare size={21} /><span>Live</span></button><button className="active" onClick={() => undefined}><Bell size={21} /><span>Alerts</span></button></nav>{notice && <div className="notification-toast">{notice}<button onClick={() => setNotice('')} aria-label="Close"><X size={15} /></button></div>}</main>;
}

function NotificationRow({ item, onOpen, onMarkRead, onDismiss, onAction }: { item: NotificationItem; onOpen: () => void; onMarkRead: () => void; onDismiss: () => void; onAction: (action: NotificationAction, decision: 'accepted' | 'declined') => void }) {
  return <article className={`notification-row ${item.unread ? 'unread' : ''}`}><button className="notification-row-main" onClick={onOpen}><span className="notification-row-icon"><NotificationIcon category={item.category} /></span><span className="notification-row-copy"><strong>{item.title}</strong><small>{item.description}</small></span><time>{relativeTime(item.createdAt)}</time>{item.unread && <i className="notification-unread-dot" />}</button><div className="notification-row-tools">{item.unread && <button className="notification-tool-read" onClick={onMarkRead}><Check size={14} /> Mark read</button>}<button className="notification-tool-dismiss" onClick={onDismiss} aria-label="Clear notification"><X size={15} /></button></div>{item.action && <div className="notification-row-actions"><button className="notification-action-accept" onClick={() => onAction(item.action as NotificationAction, 'accepted')}>Accept</button><button className="notification-action-decline" onClick={() => onAction(item.action as NotificationAction, 'declined')}>Decline</button></div>}</article>;
}
