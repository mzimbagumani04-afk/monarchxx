import { useEffect, useState, type CSSProperties } from 'react';
import { Check, Crown, Eye, EyeOff, GripVertical, ImagePlus, Moon, Palette, RotateCcw, Save, Sparkles, Trophy } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { defaultTheme, type HomepageTheme, type NavItemSetting } from '@/lib/theme';

type ThemeEditorProps = { onNotice: (message: string) => void };
const accentPresets = ['#00E6D0', '#A855F7', '#FFD34E', '#19B96B', '#F58CBF', '#B9AAA0'];
const bannerFallback = 'https://images.pexels.com/photos/163452/war-desert-guns-military-163452.jpeg?auto=compress&cs=tinysrgb&w=900';

function ThemeEditor({ onNotice }: ThemeEditorProps) {
  const [draft, setDraft] = useState<HomepageTheme>({ ...defaultTheme, prize_pool: 250000, banner_url: null, banner_title: 'SEASON 3 PRIZE POOL', banner_subtitle: 'Monarch Invitational • Johannesburg', banner_overlay_enabled: true, color_saturation: 75, display_mode: 'dark', font_family: 'Orbitron', button_style: 'pill' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'logo' | 'banner' | null>(null);

  useEffect(() => {
    const loadTheme = async () => {
      const result = await supabase.from('homepage_theme_settings').select('*').eq('id', 'global').maybeSingle();
      if (result.data) setDraft({ ...defaultTheme, ...result.data, nav_items: result.data.nav_items ?? defaultTheme.nav_items } as HomepageTheme);
      setLoading(false);
    };
    void loadTheme();
  }, []);

  const update = <K extends keyof HomepageTheme>(key: K, value: HomepageTheme[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const previewStyle = { '--custom-primary': draft.primary_accent, '--custom-secondary': draft.secondary_accent, '--custom-glow': `${draft.glow_intensity / 100}`, fontFamily: draft.font_family } as CSSProperties;

  const uploadImage = async (file: File, kind: 'logo' | 'banner') => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 50 * 1024 * 1024) { onNotice('Choose a JPG, PNG, or WebP image smaller than 50 MB.'); return; }
    setUploading(kind);
    const path = `${kind}s/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`;
    const result = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (result.error) onNotice(`The ${kind} upload could not be completed.`);
    else update(kind === 'logo' ? 'logo_url' : 'banner_url', supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl);
    setUploading(null);
  };

  const save = async () => {
    setSaving(true);
    const result = await supabase.from('homepage_theme_settings').upsert({ ...draft, id: 'global', updated_at: new Date().toISOString() }).select().maybeSingle();
    onNotice(result.error ? 'The customizer could not be saved.' : 'Customizer saved and published to the public app.');
    setSaving(false);
  };

  const reset = async () => {
    const next = { ...defaultTheme, prize_pool: 250000, banner_url: null, banner_title: 'SEASON 3 PRIZE POOL', banner_subtitle: 'Monarch Invitational • Johannesburg', banner_overlay_enabled: true, color_saturation: 75, display_mode: 'dark', font_family: 'Orbitron', button_style: 'pill' };
    setDraft(next);
    const result = await supabase.from('homepage_theme_settings').upsert({ ...next, id: 'global', updated_at: new Date().toISOString() }).select().maybeSingle();
    onNotice(result.error ? 'The default could not be restored.' : 'Customizer restored to default.');
  };

  const updateNav = (key: string, changes: Partial<NavItemSetting>) => update('nav_items', draft.nav_items.map((item) => item.key === key ? { ...item, ...changes } : item));
  const moveNav = (index: number, direction: -1 | 1) => { const next = index + direction; if (next < 0 || next >= draft.nav_items.length) return; const items = [...draft.nav_items]; [items[index], items[next]] = [items[next], items[index]]; update('nav_items', items); };
  const prizeLabel = new Intl.NumberFormat('en-ZA').format(draft.prize_pool);

  return <section className="customizer-page" style={previewStyle}>
    <div className="customizer-editor-column">
      <header className="customizer-heading"><div className="customizer-brand"><div className="customizer-brand-mark">{draft.logo_url ? <img src={draft.logo_url} alt="Current app logo" /> : <Crown size={36} />}</div><div><h3>Monarch • Esports Tournament<br />App Customizer</h3><p>Customize your tournament app appearance and branding in real-time</p></div></div><span className="customizer-plan">PRO PLAN • LIVE</span></header>
      <section className="customizer-card logo-card"><div className="customizer-card-title"><ImagePlus size={23} /><h4>Logo Upload <small>Logo Upload</small></h4></div><div className="logo-upload-row"><div className="logo-thumb">{draft.logo_url ? <img src={draft.logo_url} alt="Current logo" /> : <Crown size={25} />}</div><span className="uploaded"><Check size={14} /> Uploaded</span><label className="customizer-outline-button">{uploading === 'logo' ? 'Uploading…' : 'Replace'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(file, 'logo'); event.currentTarget.value = ''; }} /></label></div><small className="recommendation">PNG, SVG • Recommended 512×512</small></section>
      <section className="customizer-card color-card"><div className="customizer-card-title"><Palette size={23} /><h4>Primary Color Picker</h4></div><div className="swatches">{accentPresets.map((color) => <button key={color} className={draft.primary_accent.toUpperCase() === color ? 'selected' : ''} style={{ background: color }} onClick={() => update('primary_accent', color)} aria-label={`Use ${color}`} />)}</div><div className="hex-input"><input type="color" value={draft.primary_accent} onChange={(event) => update('primary_accent', event.target.value)} /><input value={draft.primary_accent} onChange={(event) => update('primary_accent', event.target.value)} /></div><label className="customizer-range-label">Saturation <b>~{draft.color_saturation}%</b></label><input className="customizer-range" type="range" min="0" max="100" value={draft.color_saturation} onChange={(event) => update('color_saturation', Number(event.target.value))} /></section>
      <section className="customizer-card prize-card"><div className="customizer-card-title"><Trophy size={23} /><h4>Prize Pool Slider <small>Prize Pool (ZAR)</small></h4></div><input className="customizer-range prize-range" type="range" min="50000" max="500000" step="5000" value={draft.prize_pool} onChange={(event) => update('prize_pool', Number(event.target.value))} /><div className="range-ends"><span>R50K</span><strong>{prizeLabel}</strong><span>R500K</span></div></section>
      <section className="customizer-card banner-card"><div className="customizer-card-title"><ImagePlus size={23} /><h4>Tournament Banner Editor</h4></div><div className="banner-editor-preview" style={{ backgroundImage: `url(${draft.banner_url ?? bannerFallback})` }}><div><b>{draft.banner_title}</b><small>{draft.banner_subtitle}</small></div></div><div className="banner-actions"><label className="customizer-purple-button">Change Image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(file, 'banner'); event.currentTarget.value = ''; }} /></label><span>Text Overlay</span><button className={`toggle ${draft.banner_overlay_enabled ? 'on' : ''}`} onClick={() => update('banner_overlay_enabled', !draft.banner_overlay_enabled)}><i /></button></div></section>
      <div className="customizer-two-col"><section className="customizer-card theme-card"><div className="customizer-card-title"><Moon size={22} /><h4>Theme & Typography</h4></div><div className="mode-choice"><span>Mode</span><button className={draft.display_mode === 'dark' ? 'active' : ''} onClick={() => update('display_mode', 'dark')}>Dark</button><button className={draft.display_mode === 'light' ? 'active' : ''} onClick={() => update('display_mode', 'light')}>Light</button></div><label className="customizer-label">Font Selection<select value={draft.font_family} onChange={(event) => update('font_family', event.target.value)}><option>Orbitron</option><option>Inter</option><option>Rajdhani</option><option>Space Grotesk</option></select><small>Modern futuristic • Gaming</small></label></section><section className="customizer-card button-card"><div className="customizer-card-title"><Sparkles size={22} /><h4>Button Style Preview</h4></div><div className="button-style-options">{['pill', 'rounded', 'sharp'].map((style) => <button key={style} className={draft.button_style === style ? 'active' : ''} onClick={() => update('button_style', style)}>{style[0].toUpperCase() + style.slice(1)}</button>)}</div><button className={`preview-register ${draft.button_style}`}>REGISTER NOW</button></section></div>
      <section className="customizer-card nav-card"><div className="customizer-card-title"><GripVertical size={22} /><h4>Bottom Navigation</h4></div>{draft.nav_items.map((item, index) => <div className="customizer-nav-row" key={item.key}><button onClick={() => updateNav(item.key, { visible: !item.visible })}>{item.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button><b>{item.label}</b><select value={item.icon} onChange={(event) => updateNav(item.key, { icon: event.target.value })}><option value="home">Home</option><option value="trophy">Trophy</option><option value="users">Users</option><option value="gift">Gift</option><option value="wallet">Wallet</option><option value="user">User</option></select><button disabled={!index} onClick={() => moveNav(index, -1)}>↑</button><button disabled={index === draft.nav_items.length - 1} onClick={() => moveNav(index, 1)}>↓</button></div>)}</section>
      <div className="customizer-footer-actions"><button onClick={() => void reset()}><RotateCcw size={15} /> Reset to Default</button><button className="customizer-save" onClick={() => void save()} disabled={saving || loading}><Save size={15} /> {saving ? 'Saving…' : 'Save Changes'}</button></div>
    </div>
    <aside className="customizer-preview-column"><div className="preview-heading"><h2>Live App Preview</h2><p>Real-time preview • iPhone 15</p></div><div className="iphone"><div className="iphone-island" /><div className="iphone-screen"><div className="iphone-status">09:41 <span>▮▮▮ ◼</span></div><div className="iphone-brand">{draft.logo_url ? <img src={draft.logo_url} alt="Logo preview" /> : <Crown size={28} />}<div><b>Monarch Invitational</b><small>SA ESPORTS • Johannesburg</small></div></div><div className="iphone-banner" style={{ backgroundImage: `url(${draft.banner_url ?? bannerFallback})` }}>{draft.banner_overlay_enabled && <div><b>{draft.banner_title}</b><strong>R{Math.round(draft.prize_pool / 1000)}K</strong></div>}</div><div className="iphone-upcoming"><b>Upcoming Tournament</b><span>▣ 12–14 Oct 2024 • Cape Town Cup Arena</span><button className={`preview-register ${draft.button_style}`}>REGISTER NOW</button></div><nav className="iphone-nav"><span className="selected">⌂</span><span>◫</span><span>♟</span><span>Profile</span><span>●</span></nav></div></div><div className="preview-region">{draft.logo_url ? <img src={draft.logo_url} alt="Logo" /> : <Crown size={29} />}<span>Region: South Africa • ZAR Currency • UTC+2</span></div></aside>
  </section>;
}
export default ThemeEditor;
