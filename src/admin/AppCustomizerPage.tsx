import { useEffect, useRef, useState } from 'react';
import {
  Aperture,
  ArrowDown,
  ArrowUp,
  Check,
  CircleDot,
  Film,
  GripVertical,
  Image,
  Layers,
  LayoutGrid,
  Monitor,
  Palette,
  RotateCcw,
  Save,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Upload,
  Users,
  Video,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import CustomizerPreviewOverlay from '@/admin/CustomizerPreviewOverlay';
import '@/admin/customizer-overlay.css';
import { PAGE_KEYS, PAGE_LABELS, defaultPageCustomization, type CustomizationMap, type ElementOverride, type ElementOverrides, type PageCustomization } from '@/lib/customizations';

type Props = { onNotice: (message: string) => void };
type BackgroundType = 'image' | 'solid' | 'gradient' | 'video';

const sectionLabels: Record<string, string> = {
  hero: 'Hero Banner',
  cta: 'Primary Actions',
  stats: 'Live Statistics',
  feed: 'Activity Feed',
};
const defaultSections = Object.keys(sectionLabels);
const icons: Record<string, LucideIcon> = {
  home: Aperture,
  community: Users,
  tournaments: Trophy,
  arena: CircleDot,
  profile: Settings2,
  wallet: WalletCards,
  rewards: Sparkles,
  clan: Users,
  team: Users,
  chats: CircleDot,
  auth: Monitor,
  'admin-login': Settings2,
  join: Trophy,
};

function pageIcon(key: string, size = 16) {
  const Icon = icons[key] ?? LayoutGrid;
  return <Icon size={size} strokeWidth={1.8} />;
}

export default function AppCustomizerPage({ onNotice }: Props) {
  const [customizations, setCustomizations] = useState<CustomizationMap>({});
  const [selectedPage, setSelectedPage] = useState('home');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const previewFrame = useRef<HTMLIFrameElement | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const result = await supabase.from('page_customizations').select('*');
      if (result.error) {
        onNotice('Could not load page customizations.');
        setLoading(false);
        return;
      }
      const map: CustomizationMap = {};
      for (const row of (result.data ?? []) as Array<Partial<PageCustomization> & { id: string }>) {
        map[row.id] = {
          ...defaultPageCustomization,
          ...row,
          section_order: Array.isArray(row.section_order) && row.section_order.length > 0 ? row.section_order as string[] : defaultSections,
          element_overrides: (row.element_overrides && typeof row.element_overrides === 'object' && !Array.isArray(row.element_overrides)) ? row.element_overrides as ElementOverrides : {},
        } as PageCustomization;
      }
      for (const key of PAGE_KEYS) {
        if (!map[key]) map[key] = { ...defaultPageCustomization, id: key, page_label: PAGE_LABELS[key], section_order: defaultSections };
      }
      setCustomizations(map);
      setLoading(false);
    };
    void load();
  }, [onNotice]);

  const draft = customizations[selectedPage] ?? { ...defaultPageCustomization, id: selectedPage, page_label: PAGE_LABELS[selectedPage], section_order: defaultSections };

  useEffect(() => {
    previewFrame.current?.contentWindow?.postMessage({ type: 'customizer-preview', customization: draft }, window.location.origin);
  }, [draft, selectedPage]);
  const update = (changes: Partial<PageCustomization>) => setCustomizations((current) => ({ ...current, [selectedPage]: { ...current[selectedPage], ...changes } }));

  const uploadBackground = async (file: File, isVideo: boolean) => {
    const validTypes = isVideo ? ['video/mp4'] : ['image/jpeg', 'image/png', 'image/webp'];
    const maxSize = isVideo ? 100 * 1024 * 1024 : 50 * 1024 * 1024;
    if (!validTypes.includes(file.type) || file.size > maxSize) {
      onNotice(isVideo ? 'Choose an MP4 video under 100MB.' : 'Choose a JPG, PNG, or WebP image under 50MB.');
      return;
    }
    setUploading(true);
    const extension = isVideo ? 'mp4' : file.type.split('/')[1];
    const path = `backgrounds/${selectedPage}-${Date.now()}.${extension}`;
    const result = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (result.error) {
      onNotice('The upload could not be completed.');
      setUploading(false);
      return;
    }
    update({ background_url: supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl, background_type: isVideo ? 'video' : 'image' });
    setUploading(false);
  };

  const save = async () => {
    setSaving(true);
    const result = await supabase.from('page_customizations').upsert({ ...draft, id: selectedPage, page_label: PAGE_LABELS[selectedPage], updated_at: new Date().toISOString() }).select().maybeSingle();
    setSaving(false);
    onNotice(result.error ? 'Could not publish customization.' : `${PAGE_LABELS[selectedPage]} is now live.`);
  };

  const resetPage = async () => {
    const reset = { ...defaultPageCustomization, id: selectedPage, page_label: PAGE_LABELS[selectedPage], section_order: defaultSections };
    update(reset);
    const result = await supabase.from('page_customizations').upsert({ ...reset, updated_at: new Date().toISOString() }).select().maybeSingle();
    onNotice(result.error ? 'Could not reset this page.' : `${PAGE_LABELS[selectedPage]} restored to default.`);
  };

  const moveSection = (from: number, to: number) => {
    const order = [...draft.section_order];
    if (to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    update({ section_order: order });
  };
  if (loading) return <div className="command-loading">Loading customizer…</div>;

  return <section className="hud-customizer">
    <header className="hud-customizer-topbar">
      <div className="hud-title-lockup"><div className="hud-logo"><Layers size={22} /></div><div><span>MONARCH COMMAND / VISUAL SYSTEM</span><h1>App Customizer</h1></div></div>
      <div className="hud-topbar-meta"><span className="hud-live-dot"><i /> LIVE PREVIEW</span><span className="hud-divider" /><span>UNSAVED CHANGES ARE LOCAL</span><button className="hud-publish" onClick={() => void save()} disabled={saving}><Save size={15} /> {saving ? 'Publishing…' : 'Publish Live'}</button></div>
    </header>

    <div className="hud-workspace">
      <aside className="hud-page-rail">
        <div className="hud-rail-heading"><span>01</span><b>SCREENS</b></div>
        <div className="hud-page-list">{PAGE_KEYS.map((key, index) => <button key={key} className={`hud-page-item ${selectedPage === key ? 'active' : ''}`} onClick={() => { setSelectedPage(key); setSelectedElementId(null); }}><span className="hud-page-index">{String(index + 1).padStart(2, '0')}</span><span className="hud-page-icon">{pageIcon(key)}</span><span>{PAGE_LABELS[key]}</span>{selectedPage === key && <span className="hud-page-pip" />}</button>)}</div>
        <div className="hud-rail-footer"><span className="hud-live-dot"><i /> SYSTEM READY</span><small>ADMIN ACCESS ONLY</small></div>
      </aside>

      <main className="hud-preview-zone">
        <div className="hud-zone-head"><div><span className="hud-eyebrow">CANVAS / {selectedPage.toUpperCase()}</span><h2>{PAGE_LABELS[selectedPage]} <em>•</em> Live Canvas</h2></div><div className="hud-canvas-tools"><button title="Preview desktop"><Monitor size={15} /></button><button title="Preview mobile"><LayoutGrid size={15} /></button><span>100%</span></div></div>
        <div className="hud-canvas-frame hud-real-canvas">
          <div className="hud-canvas-corners"><i /><i /><i /><i /></div>
          <div className="hud-iframe-wrap">
            <iframe ref={previewFrame} title={`${PAGE_LABELS[selectedPage]} live preview`} src={`/?customizer-preview=${encodeURIComponent(selectedPage)}`} onLoad={() => previewFrame.current?.contentWindow?.postMessage({ type: 'customizer-preview', customization: draft }, window.location.origin)} />
            <CustomizerPreviewOverlay
              frameRef={previewFrame}
              overrides={draft.element_overrides ?? {}}
              selectedId={selectedElementId}
              onSelect={setSelectedElementId}
              onOverrideChange={(id, change) => update({ element_overrides: { ...(draft.element_overrides ?? {}), [id]: { ...(draft.element_overrides?.[id] ?? {}), ...change } } })}
            />
          </div>
        </div>
        <div className="hud-canvas-caption"><span><GripVertical size={14} /> Drag any block to reposition it</span><span>Changes preview instantly <i /></span></div>
      </main>

      <aside className="hud-inspector">
        <div className="hud-inspector-head"><div><span className="hud-eyebrow">02 / INSPECTOR</span><h2>Page Settings</h2></div><span className="hud-inspector-icon">{pageIcon(selectedPage, 18)}</span></div>
        <div className="hud-inspector-scroll">
          <section className="hud-panel"><div className="hud-panel-title"><Palette size={15} /><span>Color System</span><b>LIVE</b></div><div className="hud-color-grid">{[['primary_color', 'Primary', '#f5c518'], ['secondary_color', 'Secondary', '#00e6d0'], ['text_color', 'Text', '#f7f4ee']].map(([key, label, fallback]) => <label className="hud-color-field" key={key}><span>{label}</span><div><input type="color" value={(draft[key as keyof PageCustomization] as string | null) ?? fallback} onChange={(event) => update({ [key]: event.target.value })} /><code>{(draft[key as keyof PageCustomization] as string | null) ?? fallback}</code></div></label>)}</div></section>

          <section className="hud-panel"><div className="hud-panel-title"><Image size={15} /><span>Background Layer</span><b>{draft.background_type.toUpperCase()}</b></div><div className="hud-mode-tabs">{(['solid', 'gradient', 'image', 'video'] as BackgroundType[]).map((type) => <button key={type} className={draft.background_type === type ? 'active' : ''} onClick={() => update({ background_type: type })}>{type === 'video' ? <Video size={13} /> : type === 'image' ? <Image size={13} /> : type === 'gradient' ? <Sparkles size={13} /> : <Palette size={13} />}{type}</button>)}</div>
            {draft.background_type === 'solid' && <div className="hud-inline-color"><input type="color" value={draft.background_color} onChange={(event) => update({ background_color: event.target.value })} /><code>{draft.background_color}</code></div>}
            {draft.background_type === 'gradient' && <div className="hud-gradient-colors"><input type="color" value={draft.gradient_from} onChange={(event) => update({ gradient_from: event.target.value })} /><span /><input type="color" value={draft.gradient_to} onChange={(event) => update({ gradient_to: event.target.value })} /></div>}
            {(draft.background_type === 'image' || draft.background_type === 'video') && <div className="hud-upload-stack"><label className="hud-upload"><Upload size={15} /><span>{uploading ? 'Uploading…' : draft.background_type === 'video' ? 'Upload MP4 video' : 'Upload image asset'}</span><input type="file" accept={draft.background_type === 'video' ? 'video/mp4' : 'image/jpeg,image/png,image/webp'} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadBackground(file, draft.background_type === 'video'); event.currentTarget.value = ''; }} /></label><input className="hud-url-input" placeholder="Paste asset URL" value={draft.background_url ?? ''} onChange={(event) => update({ background_url: event.target.value })} />{draft.background_type === 'video' && <div className="hud-toggle-line"><label><button className={`hud-toggle ${draft.video_muted ? 'on' : ''}`} onClick={() => update({ video_muted: !draft.video_muted })}><i /></button> Autoplay muted</label><label><button className={`hud-toggle ${draft.video_controls ? 'on' : ''}`} onClick={() => update({ video_controls: !draft.video_controls })}><i /></button> Controls</label></div>}</div>}
            <label className="hud-slider-label"><span>Overlay opacity</span><b>{draft.overlay_opacity}%</b></label><input className="hud-slider" type="range" min="0" max="100" value={draft.overlay_opacity} onChange={(event) => update({ overlay_opacity: Number(event.target.value) })} />
          </section>

          <section className="hud-panel"><div className="hud-panel-title"><SlidersHorizontal size={15} /><span>Layout & Spacing</span><b>GLOBAL</b></div><div className="hud-option-row"><span>Card geometry</span><div className="hud-segmented">{(['rounded', 'sharp', 'pill'] as const).map((style) => <button key={style} className={draft.card_style === style ? 'active' : ''} onClick={() => update({ card_style: style })}>{style}</button>)}</div></div><div className="hud-option-row"><span>Section order</span><small>Drag blocks on canvas</small></div><div className="hud-section-list">{draft.section_order.map((section, index) => <div className="hud-section-row" key={section}><GripVertical size={14} /><span>{sectionLabels[section] ?? section}</span><button disabled={index === 0} onClick={() => moveSection(index, index - 1)}><ArrowUp size={12} /></button><button disabled={index === draft.section_order.length - 1} onClick={() => moveSection(index, index + 1)}><ArrowDown size={12} /></button></div>)}</div></section>
        </div>
        <div className="hud-inspector-actions"><button className="hud-reset" onClick={() => void resetPage()}><RotateCcw size={14} /> Reset page</button><button className="hud-save" onClick={() => void save()} disabled={saving}><Check size={14} /> {saving ? 'Publishing…' : 'Save changes'}</button></div>
      </aside>
    </div>
  </section>;
}
