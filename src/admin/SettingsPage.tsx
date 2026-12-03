import { useEffect, useState } from 'react';
import { AlertTriangle, HelpCircle, Image as ImageIcon, Loader2, RotateCcw, Save, ShieldAlert, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import ThemeEditor from '@/ThemeEditor';
import { useLogo } from '@/lib/logo-context';

type Props = { onNotice: (message: string) => void; onDataChanged?: () => Promise<void> | void };

const WIPE_CODE = '9808175959086';
const STATS_RESET_CODE = 'AZWIHANGWISIDZANGAWILSONJADE';

export default function SettingsPage({ onNotice, onDataChanged }: Props) {
  const logoUrl = useLogo();
  const [whatsappLink, setWhatsappLink] = useState('');
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoSaving, setLogoSaving] = useState(false);
  const [logoInputUrl, setLogoInputUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedConfirmation, setSavedConfirmation] = useState(false);
  const [savedUrl, setSavedUrl] = useState('');

  const [depositMessage, setDepositMessage] = useState('');
  const [withdrawalMessage, setWithdrawalMessage] = useState('');
  const [savingDeposit, setSavingDeposit] = useState(false);
  const [savingWithdrawal, setSavingWithdrawal] = useState(false);

  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeCode, setWipeCode] = useState('');
  const [wipeStep, setWipeStep] = useState<'idle' | 'confirm' | 'running'>('idle');
  const [wipeError, setWipeError] = useState('');
  const [wipeResult, setWipeResult] = useState<{ count: number } | null>(null);
  const [wiping, setWiping] = useState(false);

  const [statsOpen, setStatsOpen] = useState(false);
  const [statsCode, setStatsCode] = useState('');
  const [statsStep, setStatsStep] = useState<'idle' | 'confirm' | 'running'>('idle');
  const [statsError, setStatsError] = useState('');
  const [statsResult, setStatsResult] = useState<{ count: number } | null>(null);
  const [resettingStats, setResettingStats] = useState(false);

  useEffect(() => {
    const load = async () => {
      const [waRes, depRes, wdRes] = await Promise.all([
        supabase.from('admin_settings').select('value').eq('key', 'whatsapp_help_link').maybeSingle(),
        supabase.from('admin_settings').select('value').eq('key', 'deposit_instruction_message').maybeSingle(),
        supabase.from('admin_settings').select('value').eq('key', 'withdrawal_instruction_message').maybeSingle(),
      ]);
      if (waRes.data) { setWhatsappLink((waRes.data as { value: string }).value); setSavedUrl((waRes.data as { value: string }).value); }
      if (depRes.data) setDepositMessage((depRes.data as { value: string }).value);
      if (wdRes.data) setWithdrawalMessage((wdRes.data as { value: string }).value);
      setLoading(false);
    };
    void load();
  }, []);

  const saveDepositMessage = async () => {
    if (!depositMessage.trim() || savingDeposit) return;
    setSavingDeposit(true);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'deposit_instruction_message', p_value: depositMessage.trim() });
    setSavingDeposit(false);
    if (error) { onNotice('Could not save the deposit message.'); return; }
    onNotice('Deposit message updated. Players will see the new message on the deposit screen.');
  };

  const saveWithdrawalMessage = async () => {
    if (!withdrawalMessage.trim() || savingWithdrawal) return;
    setSavingWithdrawal(true);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'withdrawal_instruction_message', p_value: withdrawalMessage.trim() });
    setSavingWithdrawal(false);
    if (error) { onNotice('Could not save the withdrawal message.'); return; }
    onNotice('Withdrawal message updated. Players will see the new message on the withdrawal screen.');
  };

  const uploadLogo = async (file: File) => {
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type) || file.size > 10 * 1024 * 1024) {
      onNotice('Choose a JPG, PNG, or WebP image under 10MB.');
      return;
    }
    setLogoUploading(true);
    const ext = file.type.split('/')[1];
    const path = `logos/monarch-logo-${Date.now()}.${ext}`;
    const result = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (result.error) {
      onNotice('The logo upload could not be completed.');
      setLogoUploading(false);
      return;
    }
    const publicUrl = supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl;
    setLogoInputUrl(publicUrl);
    await saveLogoUrl(publicUrl);
    setLogoUploading(false);
  };

  const saveLogoUrl = async (url: string) => {
    setLogoSaving(true);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'logo_url', p_value: url });
    setLogoSaving(false);
    if (error) {
      onNotice('Could not save the logo.');
      return;
    }
    onNotice('Logo updated. It will appear across the app.');
  };

  const saveLink = async () => {
    let parsed: URL;
    try {
      parsed = new URL(whatsappLink.trim());
    } catch {
      onNotice('Enter a WhatsApp link such as https://wa.me/27799211676.');
      return;
    }
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'wa.me' || !/^\/[0-9]{7,15}$/.test(parsed.pathname)) {
      onNotice('Enter a WhatsApp link such as https://wa.me/27799211676.');
      return;
    }
    setSaving(true);
    setSavedConfirmation(false);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'whatsapp_help_link', p_value: whatsappLink.trim() });
    if (error) {
      setSaving(false);
      onNotice(error.message.includes('valid WhatsApp link') ? 'Enter a WhatsApp link such as https://wa.me/27799211676.' : 'Could not save the WhatsApp link.');
      return;
    }
    const verify = await supabase.from('admin_settings').select('value').eq('key', 'whatsapp_help_link').maybeSingle();
    setSaving(false);
    if (verify.error || !verify.data) {
      onNotice('The link could not be confirmed after saving. Please try again.');
      return;
    }
    const confirmed = (verify.data as { value: string }).value;
    setSavedUrl(confirmed);
    setWhatsappLink(confirmed);
    setSavedConfirmation(true);
    onNotice('Link saved successfully. Players can use the updated Help link now.');
  };

  const openWipe = () => { setWipeOpen(true); setWipeCode(''); setWipeStep('idle'); setWipeError(''); setWipeResult(null); };
  const closeWipe = () => { if (wiping) return; setWipeOpen(false); setWipeCode(''); setWipeStep('idle'); setWipeError(''); setWipeResult(null); };

  const verifyCode = () => {
    setWipeError('');
    if (wipeCode.trim().length !== 13 || !/^\d{13}$/.test(wipeCode.trim())) { setWipeError('The code must be exactly 13 digits.'); return; }
    if (wipeCode.trim() !== WIPE_CODE) { setWipeError('Incorrect authentication code. Nothing was deleted.'); return; }
    setWipeStep('confirm');
  };

  const runWipe = async () => {
    setWiping(true); setWipeStep('running'); setWipeError('');
    const result = await supabase.rpc('admin_data_wipe', { p_code: wipeCode.trim() });
    setWiping(false);
    if (result.error) { setWipeStep('confirm'); setWipeError('The data wipe failed. No accounts were removed.'); return; }
    const data = result.data as { success: boolean; deleted: number; message: string } | null;
    if (data && data.success) { setWipeResult({ count: data.deleted }); setWipeStep('idle'); onNotice(`Data wipe complete. ${data.deleted} player account${data.deleted === 1 ? '' : 's'} removed.`); if (onDataChanged) void onDataChanged(); }
    else { setWipeStep('confirm'); setWipeError((data && data.message) || 'The data wipe failed.'); }
  };

  const openStatsReset = () => { setStatsOpen(true); setStatsCode(''); setStatsStep('idle'); setStatsError(''); setStatsResult(null); };
  const closeStatsReset = () => { if (resettingStats) return; setStatsOpen(false); setStatsCode(''); setStatsStep('idle'); setStatsError(''); setStatsResult(null); };

  const verifyStatsCode = () => {
    setStatsError('');
    if (statsCode.trim() !== STATS_RESET_CODE) { setStatsError('Incorrect authorization code. No stats were reset.'); return; }
    setStatsStep('confirm');
  };

  const runStatsReset = async () => {
    setResettingStats(true); setStatsStep('running'); setStatsError('');
    const result = await supabase.rpc('admin_reset_player_stats', { p_target_id: null, p_code: statsCode.trim() });
    setResettingStats(false);
    if (result.error) { setStatsStep('confirm'); setStatsError('The stats reset failed. No player stats were changed.'); return; }
    const data = result.data as { success: boolean; reset_count: number; message?: string } | null;
    if (data && data.success) { setStatsResult({ count: data.reset_count }); setStatsStep('idle'); onNotice(`Player stats reset complete. ${data.reset_count} player${data.reset_count === 1 ? '' : 's'} affected.`); if (onDataChanged) void onDataChanged(); }
    else { setStatsStep('confirm'); setStatsError((data && data.message) || 'The stats reset failed.'); }
  };

  return <div className="settings-page">
    <div className="settings-section">
      <div className="page-table-header"><h3>Monarch Logo</h3><span>The logo shown across the entire app — login pages, home screen, chat, admin dashboard, and menu</span></div>
      <div className="settings-list">
        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.75rem' }}>
          <div><b>App Logo</b><small>Upload an image or paste a URL. The logo updates instantly everywhere.</small></div>
          <div className="logo-manager-preview">
            <img src={logoInputUrl || logoUrl} alt="Current logo" />
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="logo-upload-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: '0.875rem', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}>
              {logoUploading ? <><Loader2 size={16} className="spin" /> Uploading…</> : <><Upload size={16} /> Upload Logo</>}
              <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadLogo(file); event.currentTarget.value = ''; }} />
            </label>
            <input type="url" value={logoInputUrl} onChange={(e) => setLogoInputUrl(e.target.value)} placeholder="Or paste image URL" style={{ flex: '1 1 280px', minWidth: '220px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: '0.875rem' }} />
            <button className="gold" onClick={() => { if (logoInputUrl.trim()) void saveLogoUrl(logoInputUrl.trim()); }} disabled={logoSaving || !logoInputUrl.trim()} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem', borderRadius: '8px', border: 'none', cursor: logoSaving || !logoInputUrl.trim() ? 'not-allowed' : 'pointer', fontWeight: 600, whiteSpace: 'nowrap', opacity: logoSaving || !logoInputUrl.trim() ? 0.6 : 1 }}>
              {logoSaving ? <><Loader2 size={16} className="spin" /> Saving…</> : <><Save size={16} /> Save URL</>}
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#9ca3af', fontSize: '0.8rem' }}>
            <ImageIcon size={15} />
            <span>Recommended: square image, JPG/PNG/WebP, up to 10MB. Use a transparent PNG for best results.</span>
          </div>
        </div>
      </div>
    </div>
    <div className="settings-section">
      <div className="page-table-header"><h3>Help WhatsApp Link</h3><span>Shown to players via the Help icon next to notifications</span></div>
      <div className="settings-list">
        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.75rem' }}>
          <div><b>WhatsApp Help Link</b><small>Players who tap the Help icon open this link directly in WhatsApp</small></div>
          {loading ? <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#9ca3af' }}><Loader2 size={18} className="spin" /> Loading current link…</div> : <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input type="url" value={whatsappLink} onChange={(e) => setWhatsappLink(e.target.value)} placeholder="https://wa.me/27123456789" style={{ flex: '1 1 280px', minWidth: '220px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: '0.875rem' }} />
            <button className="gold" onClick={() => void saveLink()} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}>
              {saving ? <><Loader2 size={16} className="spin" /> Saving…</> : <><Save size={16} /> Save Link</>}
            </button>
          </div>}
        </div>
      </div>
      {savedConfirmation && <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 0 0', color: '#34d399', fontSize: '0.8rem' }}>
        <HelpCircle size={15} />
        <span>Saved successfully. Players who tap the Help icon now open <strong style={{ color: '#f1d17c', wordBreak: 'break-all' }}>{savedUrl}</strong></span>
      </div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 0 0', color: '#9ca3af', fontSize: '0.8rem' }}>
        <HelpCircle size={15} />
        <span>Tip: use <code>https://wa.me/&lt;country_code&gt;&lt;number&gt;</code> or a full <code>https://wa.me/</code> link.</span>
      </div>
    </div>
    <div className="settings-section">
      <div className="page-table-header"><h3>Deposit Instruction Message</h3><span>Shown to players on the deposit screen, below the account details</span></div>
      <div className="settings-list">
        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.75rem' }}>
          <div><b>Deposit Message</b><small>This text appears under the bank account details. Tell players how to send funds and what reference to use.</small></div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <textarea value={depositMessage} onChange={(e) => setDepositMessage(e.target.value)} placeholder="Send/transfer/deposit funds into the account number above. Use your username plus ID as reference." rows={4} style={{ flex: '1 1 320px', minWidth: '240px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: '0.875rem', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }} />
            <button className="gold" onClick={() => void saveDepositMessage()} disabled={savingDeposit || !depositMessage.trim()} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap', opacity: savingDeposit || !depositMessage.trim() ? 0.6 : 1 }}>
              {savingDeposit ? <><Loader2 size={16} className="spin" /> Saving…</> : <><Save size={16} /> Save Message</>}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div className="settings-section">
      <div className="page-table-header"><h3>Withdrawal Instruction Message</h3><span>Shown to players on the withdrawal screen, below the payout form</span></div>
      <div className="settings-list">
        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.75rem' }}>
          <div><b>Withdrawal Message</b><small>This text appears under the withdrawal form. Tell players about processing times and payout requirements.</small></div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <textarea value={withdrawalMessage} onChange={(e) => setWithdrawalMessage(e.target.value)} placeholder="Withdrawals are processed within 24 to 48 hours. Make sure your payout details are correct before submitting." rows={4} style={{ flex: '1 1 320px', minWidth: '240px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(0,0,0,0.3)', color: '#fff', fontSize: '0.875rem', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }} />
            <button className="gold" onClick={() => void saveWithdrawalMessage()} disabled={savingWithdrawal || !withdrawalMessage.trim()} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap', opacity: savingWithdrawal || !withdrawalMessage.trim() ? 0.6 : 1 }}>
              {savingWithdrawal ? <><Loader2 size={16} className="spin" /> Saving…</> : <><Save size={16} /> Save Message</>}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div className="settings-section">
      <div className="page-table-header"><h3>General Settings</h3><span>Owner workspace configuration</span></div>
      <div className="settings-list">
        <div className="settings-row"><div><b>Owner Mode</b><small>Full administrative privileges enabled</small></div><span className="status-pill green">Active</span></div>
        <div className="settings-row"><div><b>Email Notifications</b><small>Receive alerts for new reports and bans</small></div><span className="status-pill green">Enabled</span></div>
        <div className="settings-row"><div><b>Two-Factor Authentication</b><small>Extra security for owner account</small></div><span className="status-pill gold">Recommended</span></div>
        <div className="settings-row"><div><b>Data Export</b><small>Export tournament and user data as CSV or JSON</small></div><span className="status-pill scheduled">Available</span></div>
      </div>
    </div>
    <div className="settings-section danger-zone">
      <div className="page-table-header"><h3>Danger Zone</h3><span>Irreversible platform-wide actions</span></div>
      <div className="settings-list">
        <div className="settings-row danger-row">
          <div><b>Data Wipe — Delete All Player Accounts</b><small>Permanently removes every player account and all associated data (profiles, wallets, tournament entries, posts, comments, chats, etc.). Your admin account is preserved.</small></div>
          <button className="danger-wipe-btn" onClick={openWipe}><Trash2 size={16} /> Data Wipe</button>
        </div>
      </div>
      {wipeResult && <div className="wipe-success-banner"><ShieldAlert size={18} /><span>Data wipe complete. <strong>{wipeResult.count}</strong> player account{wipeResult.count === 1 ? '' : 's'} and all associated data were removed.</span><button onClick={() => setWipeResult(null)}><X size={14} /></button></div>}
    </div>
    {wipeOpen && <div className="wipe-modal-overlay" role="dialog" aria-modal="true">
      <div className="wipe-modal">
        <div className="wipe-modal-head"><AlertTriangle size={26} /><h2>Data Wipe</h2><button className="wipe-close" onClick={closeWipe} disabled={wiping} aria-label="Close"><X size={18} /></button></div>
        {wipeStep === 'idle' && <div className="wipe-modal-body">
          <p className="wipe-warning">You are about to delete <strong>every player account</strong> on the platform. This removes profiles, wallets, tournament entries, posts, comments, chats, and all associated data. Your admin account is preserved.</p>
          <p className="wipe-sub">Enter the 13-digit authentication code to continue.</p>
          <input type="text" inputMode="numeric" maxLength={13} value={wipeCode} onChange={(e) => { setWipeCode(e.target.value.replace(/\D/g, '')); setWipeError(''); }} placeholder="13-digit code" className="wipe-code-input" />
          {wipeError && <div className="wipe-error">{wipeError}</div>}
          <div className="wipe-modal-actions"><button className="wipe-cancel" onClick={closeWipe} disabled={wiping}>Cancel</button><button className="wipe-verify-btn" onClick={verifyCode} disabled={wipeCode.length !== 13}>Verify Code</button></div>
        </div>}
        {wipeStep === 'confirm' && <div className="wipe-modal-body">
          <div className="wipe-confirm-warning"><AlertTriangle size={22} /><span>Code verified. This is your <strong>final confirmation</strong>. Once you proceed, all player data is permanently deleted and cannot be recovered.</span></div>
          {wipeError && <div className="wipe-error">{wipeError}</div>}
          <div className="wipe-modal-actions"><button className="wipe-cancel" onClick={() => setWipeStep('idle')} disabled={wiping}>Back</button><button className="wipe-confirm-btn" onClick={() => void runWipe()} disabled={wiping}>{wiping ? <><Loader2 size={16} className="spin" /> Wiping…</> : <><Trash2 size={16} /> Confirm & Wipe All Data</>}</button></div>
        </div>}
        {wipeStep === 'running' && <div className="wipe-modal-body"><div className="wipe-running"><Loader2 size={28} className="spin" /><span>Deleting all player accounts and associated data…</span></div></div>}
      </div>
    </div>}
    <div className="settings-section danger-zone">
      <div className="page-table-header"><h3>Player Stats Management</h3><span>Reset gameplay stats without affecting wallet balances</span></div>
      <div className="settings-list">
        <div className="settings-row danger-row">
          <div><b>Reset All Player Stats</b><small>Resets level, tier, matches, wins, K/D ratio, and earnings to default for every player. Wallet balances, transactions, and account data are not affected.</small></div>
          <button className="danger-wipe-btn" onClick={openStatsReset}><RotateCcw size={16} /> Reset Stats</button>
        </div>
      </div>
      {statsResult && <div className="wipe-success-banner"><RotateCcw size={18} /><span>Stats reset complete. <strong>{statsResult.count}</strong> player{statsResult.count === 1 ? '' : 's'} had their stats reset to defaults.</span><button onClick={() => setStatsResult(null)}><X size={14} /></button></div>}
    </div>
    {statsOpen && <div className="wipe-modal-overlay" role="dialog" aria-modal="true">
      <div className="wipe-modal">
        <div className="wipe-modal-head"><RotateCcw size={26} /><h2>Reset Player Stats</h2><button className="wipe-close" onClick={closeStatsReset} disabled={resettingStats} aria-label="Close"><X size={18} /></button></div>
        {statsStep === 'idle' && <div className="wipe-modal-body">
          <p className="wipe-warning">You are about to reset <strong>all gameplay stats</strong> for every player to their default values (level 1, Bronze Tier, 0 matches, 0 wins, 0 K/D, 0 earnings). <strong>Wallet balances and transactions will not be affected.</strong></p>
          <p className="wipe-sub">Enter the authorization code to continue.</p>
          <input type="text" value={statsCode} onChange={(e) => { setStatsCode(e.target.value); setStatsError(''); }} placeholder="Authorization code" className="wipe-code-input" style={{ letterSpacing: '1px', textTransform: 'none' }} />
          {statsError && <div className="wipe-error">{statsError}</div>}
          <div className="wipe-modal-actions"><button className="wipe-cancel" onClick={closeStatsReset} disabled={resettingStats}>Cancel</button><button className="wipe-verify-btn" onClick={verifyStatsCode} disabled={!statsCode.trim()}>Verify Code</button></div>
        </div>}
        {statsStep === 'confirm' && <div className="wipe-modal-body">
          <div className="wipe-confirm-warning"><AlertTriangle size={22} /><span>Code verified. This is your <strong>final confirmation</strong>. All player stats will be reset to defaults. Wallet balances and transactions are not affected.</span></div>
          {statsError && <div className="wipe-error">{statsError}</div>}
          <div className="wipe-modal-actions"><button className="wipe-cancel" onClick={() => setStatsStep('idle')} disabled={resettingStats}>Back</button><button className="wipe-confirm-btn" onClick={() => void runStatsReset()} disabled={resettingStats}>{resettingStats ? <><Loader2 size={16} className="spin" /> Resetting…</> : <><RotateCcw size={16} /> Confirm & Reset All Stats</>}</button></div>
        </div>}
        {statsStep === 'running' && <div className="wipe-modal-body"><div className="wipe-running"><Loader2 size={28} className="spin" /><span>Resetting all player stats…</span></div></div>}
      </div>
    </div>}
    <ThemeEditor onNotice={onNotice} />
  </div>;
}
