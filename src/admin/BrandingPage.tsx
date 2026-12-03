import { useState } from 'react';
import { Image as ImageIcon, Loader2, RotateCcw, Save, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLogo } from '@/lib/logo-context';

type Props = { onNotice: (message: string) => void };

const DEFAULT_LOGO = '/IMG-20261025-WA6137.jpg';

export default function BrandingPage({ onNotice }: Props) {
  const currentLogo = useLogo();
  const [inputUrl, setInputUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const uploadLogo = async (file: File) => {
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type) || file.size > 10 * 1024 * 1024) {
      onNotice('Choose a JPG, PNG, or WebP image under 10MB.');
      return;
    }
    setUploading(true);
    const ext = file.type.split('/')[1];
    const path = `logos/monarch-logo-${Date.now()}.${ext}`;
    const result = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (result.error) {
      onNotice('The logo upload could not be completed.');
      setUploading(false);
      return;
    }
    const publicUrl = supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl;
    setInputUrl(publicUrl);
    setUploading(false);
    onNotice('Upload complete. Click "Save Logo" to apply it across the app.');
  };

  const saveLogo = async (url: string) => {
    setSaving(true);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'logo_url', p_value: url });
    setSaving(false);
    if (error) {
      onNotice('Could not save the logo.');
      return;
    }
    setInputUrl('');
    onNotice('Logo updated. It now appears everywhere in the app.');
  };

  const resetLogo = async () => {
    setSaving(true);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'logo_url', p_value: DEFAULT_LOGO });
    setSaving(false);
    if (error) {
      onNotice('Could not reset the logo.');
      return;
    }
    onNotice('Logo reset to default.');
  };

  return <div className="settings-page">
    <div className="settings-section">
      <div className="page-table-header"><h3>Monarch Logo</h3><span>The logo shown across the entire app — login pages, home screen, chat, admin dashboard, and menu</span></div>
      <div className="settings-list">
        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '1rem' }}>
          <div><b>Current Logo</b><small>This image appears on every page where the Monarch Gaming logo is shown</small></div>
          <div className="branding-logo-display">
            <img src={inputUrl || currentLogo} alt="Monarch Gaming logo preview" />
          </div>
          <div className="branding-controls">
            <label className="branding-upload-btn">
              {uploading ? <><Loader2 size={18} className="spin" /> Uploading…</> : <><Upload size={18} /> Upload Logo</>}
              <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadLogo(file); event.currentTarget.value = ''; }} />
            </label>
            <input type="url" className="branding-url-input" value={inputUrl} onChange={(e) => setInputUrl(e.target.value)} placeholder="Or paste an image URL" />
            <button className="branding-save-btn" onClick={() => { if (inputUrl.trim()) void saveLogo(inputUrl.trim()); }} disabled={saving || !inputUrl.trim()}>
              {saving ? <><Loader2 size={16} className="spin" /> Saving…</> : <><Save size={16} /> Save Logo</>}
            </button>
            <button className="branding-reset-btn" onClick={() => void resetLogo()} disabled={saving}>
              <><RotateCcw size={16} /> Reset to Default</>
            </button>
          </div>
          <div className="branding-hint">
            <ImageIcon size={16} />
            <span>Recommended: square image, JPG/PNG/WebP, up to 10MB. A transparent PNG looks best. The logo updates instantly everywhere once saved.</span>
          </div>
        </div>
      </div>
    </div>

    <div className="settings-section">
      <div className="page-table-header"><h3>Logo Locations</h3><span>Where the logo appears in the app</span></div>
      <div className="settings-list">
        <div className="settings-row"><div><b>Player Login Page</b><small>Large background watermark and brand logo on the login card</small></div><span className="status-pill green">Active</span></div>
        <div className="settings-row"><div><b>Admin Login Page</b><small>Centered emblem on the admin authentication screen</small></div><span className="status-pill green">Active</span></div>
        <div className="settings-row"><div><b>Home Screen</b><small>Welcome banner logo and the "More" menu background</small></div><span className="status-pill green">Active</span></div>
        <div className="settings-row"><div><b>Admin Dashboard</b><small>Top-left brand mark in the command bar</small></div><span className="status-pill green">Active</span></div>
        <div className="settings-row"><div><b>Chat & Notifications</b><small>Compact logo in chat and notification pages</small></div><span className="status-pill green">Active</span></div>
      </div>
    </div>
  </div>;
}
