import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, HelpCircle, MessageCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { loadPlayerNotifications, subscribeToPlayerNotifications, type NotificationItem } from '@/lib/player-notifications';

type PadProps = { onOpenChats: () => void; onOpenNotifications: () => void };

export default function HomeCommunicationPads({ onOpenChats, onOpenNotifications }: PadProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [userId, setUserId] = useState('');
  const [whatsappLink, setWhatsappLink] = useState<string | null>(null);

  const load = useCallback(async () => {
    const session = await supabase.auth.getSession();
    const id = session.data.session?.user.id;
    if (!id) return;
    setUserId(id);
    setNotifications(await loadPlayerNotifications(id));
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void supabase.from('admin_settings').select('value').eq('key', 'whatsapp_help_link').maybeSingle().then((result) => {
      setWhatsappLink(result.data ? (result.data as { value: string }).value : null);
    });
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    const refreshHelpLink = async () => {
      const result = await supabase.from('admin_settings').select('value').eq('key', 'whatsapp_help_link').maybeSingle();
      setWhatsappLink(result.data ? (result.data as { value: string }).value : null);
    };
    const unsubscribeNotifications = subscribeToPlayerNotifications(userId, `home-notifications-${userId}`, () => { void load(); });
    const helpChannel = supabase.channel(`home-help-link-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_settings', filter: 'key=eq.whatsapp_help_link' }, () => { void refreshHelpLink(); })
      .subscribe();
    return () => { unsubscribeNotifications(); void supabase.removeChannel(helpChannel); };
  }, [userId, load]);

  const unreadCount = useMemo(() => notifications.filter((item) => item.unread).length, [notifications]);

  const openHelp = () => {
    if (whatsappLink) window.open(whatsappLink, '_blank', 'noopener,noreferrer');
  };

  return <div className="home-communication-wrap">
    <div className="home-communication-actions">
      <button className="home-communication-button" onClick={onOpenNotifications} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}><Bell size={23} />{unreadCount > 0 && <b>{unreadCount > 99 ? '99+' : unreadCount}</b>}</button>
      <button className="home-communication-button" onClick={openHelp} aria-label="Get help on WhatsApp" disabled={!whatsappLink} title={whatsappLink ? 'Get help on WhatsApp' : 'Help is not available right now'}><HelpCircle size={23} /></button>
      <button className="home-communication-button" onClick={onOpenChats} aria-label="Open messages"><MessageCircle size={23} /></button>
    </div>
  </div>;
}
