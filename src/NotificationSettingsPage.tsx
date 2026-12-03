import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Bell, CalendarClock, Check, ChevronLeft, Home, Medal, Shield, Users, WalletCards, X } from 'lucide-react';
import StatusBar from '@/components/StatusBar';
import PushNotificationToggle from '@/components/PushNotificationToggle';
import { supabase } from '@/lib/supabase';
import { battlefieldImage } from '@/lib/theme';
import '@/components/push-prompt.css';

type NotificationSettings = {
  id: string;
  tournament_alerts: boolean;
  wallet_alerts: boolean;
  social_alerts: boolean;
};

type NotificationSettingsPageProps = {
  onNavigateHome: () => void;
  onNavigateProfile: () => void;
  onOpenWallet: () => void;
  onOpenRewards: () => void;
};

const defaultSettings: Omit<NotificationSettings, 'id'> = {
  tournament_alerts: true,
  wallet_alerts: true,
  social_alerts: true,
};

function NotificationSettingsPage({ onNavigateHome, onNavigateProfile, onOpenWallet, onOpenRewards }: NotificationSettingsPageProps) {
  const [settings, setSettings] = useState<NotificationSettings>({ id: '', ...defaultSettings });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [userId, setUserId] = useState<string | undefined>();

  useEffect(() => {
    const loadSettings = async () => {
      const session = await supabase.auth.getSession();
      const id = session.data.session?.user.id;
      if (!id) { setNotice('Please sign in to manage alerts.'); setLoading(false); return; }
      setUserId(id);
      const result = await supabase.from('player_notification_settings').select('id, tournament_alerts, wallet_alerts, social_alerts').eq('id', id).maybeSingle();
      if (result.data) setSettings(result.data as NotificationSettings);
      if (result.error) setNotice('Notification settings could not be loaded.');
      setLoading(false);
    };
    void loadSettings();
  }, []);

  const updateSetting = (key: keyof Omit<NotificationSettings, 'id'>, value: boolean) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const saveSettings = async () => {
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user.id;
    if (!userId) { setNotice('Please sign in to save alert settings.'); return; }
    setSaving(true);
    const result = await supabase.from('player_notification_settings').upsert({ id: userId, tournament_alerts: settings.tournament_alerts, wallet_alerts: settings.wallet_alerts, social_alerts: settings.social_alerts, updated_at: new Date().toISOString() }).select('id, tournament_alerts, wallet_alerts, social_alerts').maybeSingle();
    if (result.error || !result.data) setNotice('Notification settings could not be saved.');
    else { setSettings(result.data as NotificationSettings); setNotice('Notification settings saved.'); }
    setSaving(false);
  };

  const style = { backgroundImage: `url(${battlefieldImage})` } as CSSProperties;
  return <main className="privacy-stage notification-stage" style={style}>
    <div className="privacy-overlay" />
    <div className="privacy-shell">
      <StatusBar className="privacy-status" onNavigateProfile={onNavigateProfile} batteryClassName="privacy-battery" />
      <section className="privacy-brand"><button className="privacy-back" onClick={onNavigateProfile} aria-label="Back to profile"><ChevronLeft size={20} /></button><div className="privacy-logo"><Bell size={28} /><b>MG</b></div><div className="privacy-brand-copy"><strong>Monarch Gaming</strong><small>ALERT CENTER</small></div><div className="privacy-avatar"><Bell size={27} /><i /></div></section>
      <div className="privacy-content notification-content">
        <h1 className="privacy-title"><Bell size={29} /> Notification Settings</h1>
        <p className="notification-intro">Choose which live updates you want to receive while you play.</p>
        <section className="privacy-section notification-section"><h2><Bell size={23} /> Push Notifications</h2><PushNotificationToggle userId={userId} /></section>
        <section className="privacy-section notification-section"><h2><Bell size={23} /> Alert Categories</h2><div className="notification-list"><NotificationToggle icon={<CalendarClock size={23} />} label="Tournament alerts" description="Starts, match rooms, pairings, results, and round advances." checked={settings.tournament_alerts} onChange={(value) => updateSetting('tournament_alerts', value)} className="gold-toggle" /><NotificationToggle icon={<WalletCards size={23} />} label="Wallet alerts" description="Entry fees, payouts, contributions, and clan or team transfers." checked={settings.wallet_alerts} onChange={(value) => updateSetting('wallet_alerts', value)} className="cyan-toggle" /><NotificationToggle icon={<Users size={23} />} label="Social alerts" description="Likes, comments, friend requests, messages, and mentions." checked={settings.social_alerts} onChange={(value) => updateSetting('social_alerts', value)} className="red-toggle" /></div></section>
        <button className="privacy-save" onClick={() => void saveSettings()} disabled={loading || saving}><Check size={20} /> {saving ? 'Saving Settings…' : 'Save Settings'}</button>
      </div>
      <nav className="privacy-bottom-nav" aria-label="Main navigation"><button onClick={onNavigateHome}><Home size={25} /><span>Home</span></button><button onClick={() => setNotice('Tournaments are coming soon.')}><Medal size={25} /><span>Tournaments</span></button><button onClick={onOpenRewards}><Shield size={25} /><span>Rewards</span></button><button onClick={onOpenWallet}><WalletCards size={25} /><span>Wallet</span></button><button className="active" onClick={onNavigateProfile}><Users size={25} /><span>Profile</span></button></nav>
    </div>
    {notice && <div className="privacy-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
  </main>;
}

function NotificationToggle({ icon, label, description, checked, onChange, className }: { icon: ReactNode; label: string; description: string; checked: boolean; onChange: (value: boolean) => void; className: string }) {
  return <label className="notification-toggle-row"><span className={`notification-toggle-icon ${className}`}>{icon}</span><span className="notification-toggle-copy"><strong>{label}</strong><small>{description}</small></span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i className={`notification-switch ${className}`}><b /></i></label>;
}

export default NotificationSettingsPage;
