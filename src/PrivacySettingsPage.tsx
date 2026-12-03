import { useEffect, useState, type CSSProperties } from 'react';
import {
  Check,
  ChevronLeft,
  Crown,
  Eye,
  Home,
  LockKeyhole,
  Medal,
  Search,
  Shield,
  SlidersHorizontal,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import StatusBar from '@/components/StatusBar';
import LoginHistoryCard from '@/components/LoginHistoryCard';
import { battlefieldImage } from '@/lib/theme';

type PrivacyMode = 'public' | 'friends' | 'private';
type PrivacySettings = { id: string; privacy_mode: PrivacyMode; show_kd: boolean; show_earnings: boolean; allow_friend_requests: boolean; allow_clan_invites: boolean };
type PrivacySettingsPageProps = { onNavigateHome: () => void; onNavigateProfile: () => void; onOpenWallet: () => void; onOpenRewards: () => void };

const modes: { id: PrivacyMode; title: string; description: string; className: string }[] = [
  { id: 'public', title: 'Public', description: 'Visible to everyone • Searchable • Appears in global leaderboards', className: 'public-mode' },
  { id: 'friends', title: 'Friends + Clan Only', description: 'Visible to friends and clan members • Searchable by ID only', className: 'friends-mode' },
  { id: 'private', title: 'Private', description: 'Hidden profile • Only searchable by exact ID', className: 'private-mode' },
];

function PrivacySettingsPage({ onNavigateHome, onNavigateProfile, onOpenWallet, onOpenRewards }: PrivacySettingsPageProps) {
  const [settings, setSettings] = useState<PrivacySettings>({ id: 'global', privacy_mode: 'public', show_kd: true, show_earnings: true, allow_friend_requests: true, allow_clan_invites: false });
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const loadSettings = async () => {
      const result = await supabase.from('player_privacy_settings').select('*').eq('id', 'global').maybeSingle();
      if (result.data) setSettings(result.data as PrivacySettings);
      setLoading(false);
    };
    void loadSettings();
  }, []);

  const updateSetting = <K extends keyof PrivacySettings>(key: K, value: PrivacySettings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  const saveSettings = async () => {
    setSaving(true);
    const result = await supabase.from('player_privacy_settings').upsert({ ...settings, id: 'global', updated_at: new Date().toISOString() }).select().maybeSingle();
    if (result.error) setNotice('Your privacy settings could not be saved. Please try again.');
    else setNotice('Privacy settings saved.');
    setSaving(false);
  };
  const style = { backgroundImage: `url(${battlefieldImage})` } as CSSProperties;

  return <main className="privacy-stage" style={style}>
    <div className="privacy-overlay" />
    <div className="privacy-shell">
      <StatusBar className="privacy-status" onNavigateProfile={onNavigateProfile} batteryClassName="privacy-battery" />
      <section className="privacy-brand"><button className="privacy-back" onClick={onNavigateProfile} aria-label="Back to profile"><ChevronLeft size={20} /></button><div className="privacy-logo"><Crown size={29} /><b>MG</b></div><div className="privacy-brand-copy"><strong>Monarch Gaming</strong><small>EST 2024</small></div><div className="privacy-avatar"><Shield size={27} /><i /></div></section>
      <div className="privacy-content">
        <h1 className="privacy-title"><Search size={29} /> Players <span>•</span> Search &amp; Privacy</h1>
        <section className="privacy-search-section"><h2><Search size={23} /> Search Bar</h2><label className="privacy-search"><Search size={25} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search players by username, ID, K/D, Rank..." /></label></section>
        <section className="privacy-section"><h2><Shield size={23} /> Privacy Mode Selector</h2><div className="privacy-modes">{modes.map((mode) => <button key={mode.id} className={`privacy-mode ${mode.className} ${settings.privacy_mode === mode.id ? 'active' : ''}`} onClick={() => updateSetting('privacy_mode', mode.id)}><span className="privacy-mode-icon">{mode.id === 'public' ? <LockKeyhole size={27} /> : mode.id === 'friends' ? <Users size={28} /> : <LockKeyhole size={27} />}</span><span className="privacy-mode-copy"><strong>{mode.title}</strong><small>{mode.description}</small></span>{settings.privacy_mode === mode.id && <b className="privacy-active">ACTIVE</b>}</button>)}</div></section>
        <section className="privacy-section preview-section"><h2><Eye size={23} /> Player Card Preview — What Others See</h2><div className="privacy-preview-grid"><article className="privacy-preview public-preview"><strong>Public View</strong><div className="preview-avatar gold-avatar"><Shield size={32} /></div><b>ShadowStrike</b><span>Lv. 47 <i>✥ K/D 3.42</i></span><span>Wins: 128</span><small>♜ [MONARCH]</small></article><article className="privacy-preview friends-preview"><strong>Friends/Clan Only View</strong><div className="preview-avatar purple-avatar"><Shield size={32} /></div><b>Ally_Storm</b><span>Lv. 29 <i>⚔ Hidden</i></span><span>Clan: [UNIT-X]</span><small>Limited info — wins hidden</small></article></div></section>
        <section className="privacy-section"><h2><SlidersHorizontal size={23} /> Privacy Toggles</h2><div className="privacy-toggles"><ToggleRow label="Show K/D publicly" checked={settings.show_kd} onChange={(value) => updateSetting('show_kd', value)} className="gold-toggle" /><ToggleRow label="Show Earnings publicly" checked={settings.show_earnings} onChange={(value) => updateSetting('show_earnings', value)} className="cyan-toggle" /><ToggleRow label="Allow Friend Requests" checked={settings.allow_friend_requests} onChange={(value) => updateSetting('allow_friend_requests', value)} className="purple-toggle" /><ToggleRow label="Allow Clan Invites" checked={settings.allow_clan_invites} onChange={(value) => updateSetting('allow_clan_invites', value)} className="gray-toggle" /></div></section>
        <LoginHistoryCard />
        <button className="privacy-save" onClick={() => void saveSettings()} disabled={loading || saving}><Check size={20} /> {saving ? 'Saving Settings…' : 'Save Settings'}</button>
      </div>
      <nav className="privacy-bottom-nav" aria-label="Main navigation"><button onClick={onNavigateHome}><Home size={25} /><span>Home</span></button><button onClick={() => setNotice('Tournaments are coming soon.')}><Medal size={25} /><span>Tournaments</span></button><button onClick={onOpenRewards}><Shield size={25} /><span>Rewards</span></button><button onClick={onOpenWallet}><WalletCards size={25} /><span>Wallet</span></button><button className="active" onClick={onNavigateProfile}><Users size={25} /><span>Profile</span></button></nav>
    </div>
    {notice && <div className="privacy-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
  </main>;
}

function ToggleRow({ label, checked, onChange, className }: { label: string; checked: boolean; onChange: (value: boolean) => void; className: string }) {
  return <label className="privacy-toggle-row"><span>{label}</span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><i className={className}><b /></i></label>;
}

export default PrivacySettingsPage;
