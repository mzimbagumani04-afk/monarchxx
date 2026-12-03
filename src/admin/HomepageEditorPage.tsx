import { useEffect, useState, type CSSProperties } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock3,
  Crown,
  Film,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  Trophy,
  Upload,
  Users as UsersIcon,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { battlefieldImage } from '@/lib/theme';

type HomepageTournament = {
  id: string; title: string; subtitle: string; prize_amount: number; prize_currency: string;
  mode: string; starts: string; players: string; image_url: string; featured: boolean; is_live: boolean; sort_order: number;
};
type TournamentMedia = { id: string; tournament_id: string; storage_path: string; video_url: string; duration_seconds: number };
type PrizePool = { id: string; amount: number; currency: string; countdown_text: string; players_joined: number };

type Props = { onNotice: (message: string) => void };

function formatDuration(seconds: number): string { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; }

function getVideoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => { URL.revokeObjectURL(video.src); resolve(Math.round(video.duration)); };
    video.onerror = () => resolve(0);
    video.src = URL.createObjectURL(file);
  });
}

export default function HomepageEditorPage({ onNotice }: Props) {
  const [tournaments, setTournaments] = useState<HomepageTournament[]>([]);
  const [media, setMedia] = useState<Record<string, TournamentMedia>>({});
  const [prizePool, setPrizePool] = useState<PrizePool>({ id: 'global', amount: 1500, currency: 'R', countdown_text: 'Ends in 2d 14h 32m', players_joined: 128 });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<HomepageTournament | null>(null);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState<string | null>(null);
  const [prizeDraft, setPrizeDraft] = useState<PrizePool | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    const [tRes, mRes, pRes] = await Promise.all([
      supabase.from('homepage_tournaments').select('*').order('sort_order', { ascending: true }),
      supabase.from('tournament_media').select('*'),
      supabase.from('homepage_prize_pool').select('*').eq('id', 'global').maybeSingle(),
    ]);
    if (tRes.data) setTournaments(tRes.data as HomepageTournament[]);
    if (mRes.data) setMedia(Object.fromEntries((mRes.data as TournamentMedia[]).map((m) => [m.tournament_id, m])));
    if (pRes.data) setPrizePool(pRes.data as PrizePool);
  };

  useEffect(() => { void loadData(); }, []);

  // --- Tournament CRUD ---
  const startEdit = (t: HomepageTournament) => { setEditingId(t.id); setDraft({ ...t }); };
  const cancelEdit = () => { setEditingId(null); setDraft(null); };

  const saveEdit = async () => {
    if (!draft) return;
    setSaving(true);
    const result = await supabase.from('homepage_tournaments').update({
      title: draft.title, subtitle: draft.subtitle, prize_amount: draft.prize_amount,
      prize_currency: draft.prize_currency, mode: draft.mode, starts: draft.starts,
      players: draft.players, image_url: draft.image_url, featured: draft.featured,
      is_live: draft.is_live, updated_at: new Date().toISOString(),
    }).eq('id', draft.id).select().maybeSingle();
    if (result.error) { onNotice('Could not save tournament.'); setSaving(false); return; }
    if (result.data) setTournaments((curr) => curr.map((t) => t.id === draft.id ? result.data as HomepageTournament : t));
    setEditingId(null); setDraft(null); setSaving(false);
    onNotice(`${draft.title} saved and published.`);
  };

  const deleteTournament = async (t: HomepageTournament) => {
    const m = media[t.id];
    if (m) { await supabase.storage.from('tournament-media').remove([m.storage_path]); await supabase.from('tournament_media').delete().eq('id', m.id); }
    const result = await supabase.from('homepage_tournaments').delete().eq('id', t.id);
    if (result.error) { onNotice('Could not delete tournament.'); return; }
    setTournaments((curr) => curr.filter((x) => x.id !== t.id));
    onNotice(`${t.title} deleted.`);
  };

  const addTournament = async () => {
    if (!newTitle.trim()) return;
    const id = `t-${Date.now()}`;
    const sortOrder = (tournaments[tournaments.length - 1]?.sort_order ?? 0) + 1;
    const result = await supabase.from('homepage_tournaments').insert({
      id, title: newTitle.trim(), subtitle: '', prize_amount: 0, prize_currency: 'R', mode: '',
      starts: '', players: '', image_url: '', featured: false, is_live: false, sort_order: sortOrder,
    }).select().maybeSingle();
    if (result.error) { onNotice('Could not add tournament.'); return; }
    if (result.data) setTournaments((curr) => [...curr, result.data as HomepageTournament]);
    setAdding(false); setNewTitle('');
    onNotice(`${newTitle.trim()} added. Edit it to set details.`);
  };

  const reorder = async (t: HomepageTournament, direction: 'up' | 'down') => {
    const index = tournaments.findIndex((x) => x.id === t.id);
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= tournaments.length) return;
    const swapTarget = tournaments[swapIndex];
    await Promise.all([
      supabase.from('homepage_tournaments').update({ sort_order: swapTarget.sort_order, updated_at: new Date().toISOString() }).eq('id', t.id),
      supabase.from('homepage_tournaments').update({ sort_order: t.sort_order, updated_at: new Date().toISOString() }).eq('id', swapTarget.id),
    ]);
    setTournaments((curr) => {
      const next = [...curr];
      [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
      return next;
    });
    onNotice('Tournament order updated.');
  };

  // --- Image upload ---
  const uploadImage = async (tournamentId: string, file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 50 * 1024 * 1024) {
      onNotice('Choose a JPG, PNG, or WebP image under 50 MB.'); return;
    }
    setUploadingImage(true);
    const path = `images/${tournamentId}-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`;
    const result = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (result.error) { onNotice('Image upload failed.'); setUploadingImage(false); return; }
    const url = supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl;
    const updateResult = await supabase.from('homepage_tournaments').update({ image_url: url, updated_at: new Date().toISOString() }).eq('id', tournamentId).select().maybeSingle();
    if (updateResult.data) {
      setTournaments((curr) => curr.map((t) => t.id === tournamentId ? updateResult.data as HomepageTournament : t));
      if (draft?.id === tournamentId) setDraft((d) => d ? { ...d, image_url: url } : d);
    }
    onNotice('Tournament image updated.');
    setUploadingImage(false);
  };

  // --- Video upload ---
  const uploadVideo = async (tournamentId: string, file: File) => {
    if (file.type !== 'video/mp4' || file.size > 50 * 1024 * 1024) {
      onNotice('Choose an MP4 video under 50 MB.'); return;
    }
    setUploadingVideo(tournamentId);
    const duration = await getVideoDuration(file);
    const existing = media[tournamentId];
    if (existing) { await supabase.storage.from('tournament-media').remove([existing.storage_path]); }
    const path = `videos/${tournamentId}-${Date.now()}.mp4`;
    const upload = await supabase.storage.from('tournament-media').upload(path, file, { contentType: 'video/mp4', upsert: false });
    if (upload.error) { onNotice('Video upload failed.'); setUploadingVideo(null); return; }
    const videoUrl = supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl;
    const saved = await supabase.from('tournament_media').upsert(
      { tournament_id: tournamentId, storage_path: path, video_url: videoUrl, duration_seconds: duration, updated_at: new Date().toISOString() },
      { onConflict: 'tournament_id' },
    ).select().maybeSingle();
    if (saved.data) setMedia((curr) => ({ ...curr, [tournamentId]: saved.data as TournamentMedia }));
    onNotice('Tournament video uploaded and published.');
    setUploadingVideo(null);
  };

  const removeVideo = async (tournamentId: string) => {
    const m = media[tournamentId];
    if (!m) return;
    await supabase.storage.from('tournament-media').remove([m.storage_path]);
    await supabase.from('tournament_media').delete().eq('id', m.id);
    setMedia((curr) => { const next = { ...curr }; delete next[tournamentId]; return next; });
    onNotice('Tournament video removed.');
  };

  // --- Prize pool ---
  const savePrizePool = async () => {
    if (!prizeDraft) return;
    setSaving(true);
    const result = await supabase.from('homepage_prize_pool').upsert({
      id: 'global', amount: prizeDraft.amount, currency: prizeDraft.currency,
      countdown_text: prizeDraft.countdown_text, players_joined: prizeDraft.players_joined,
      updated_at: new Date().toISOString(),
    }).select().maybeSingle();
    if (result.error) { onNotice('Could not save prize pool.'); setSaving(false); return; }
    if (result.data) setPrizePool(result.data as PrizePool);
    setPrizeDraft(null); setSaving(false);
    onNotice('Weekly prize pool updated and published.');
  };

  // --- Live preview ---
  const previewStyle = {
    backgroundImage: `url(${battlefieldImage})`,
    '--theme-primary': '#F5C518',
    '--theme-secondary': '#E8B923',
    '--theme-text': '#F7F4EE',
    '--theme-glow': '0.55',
  } as CSSProperties;

  const previewTournaments = editingId && draft ? tournaments.map((t) => t.id === editingId ? draft : t) : tournaments;

  return <div className="homepage-editor">
    {/* Prize Pool Section */}
    <section className="command-panel editor-prize-section">
      <div className="page-table-header"><h3>Weekly Prize Pool</h3><span>Homepage banner</span></div>
      <div className="prize-pool-editor">
        {prizeDraft ? <>
          <label className="editor-field"><span>Amount</span><input type="number" min="0" value={prizeDraft.amount} onChange={(e) => setPrizeDraft({ ...prizeDraft, amount: Number(e.target.value) })} /></label>
          <label className="editor-field"><span>Currency</span><input value={prizeDraft.currency} onChange={(e) => setPrizeDraft({ ...prizeDraft, currency: e.target.value })} /></label>
          <label className="editor-field"><span>Countdown text</span><input value={prizeDraft.countdown_text} onChange={(e) => setPrizeDraft({ ...prizeDraft, countdown_text: e.target.value })} /></label>
          <label className="editor-field"><span>Players joined</span><input type="number" min="0" value={prizeDraft.players_joined} onChange={(e) => setPrizeDraft({ ...prizeDraft, players_joined: Number(e.target.value) })} /></label>
          <div className="prize-pool-editor-actions">
            <button onClick={() => setPrizeDraft(null)}>Cancel</button>
            <button className="gold" onClick={() => void savePrizePool()} disabled={saving}><Check size={14} /> Save</button>
          </div>
        </> : <>
          <div className="prize-pool-display"><strong>{prizePool.currency}{prizePool.amount.toLocaleString()}</strong><small>{prizePool.countdown_text} • {prizePool.players_joined} players</small></div>
          <button className="editor-edit-btn" onClick={() => setPrizeDraft({ ...prizePool })}>Edit Prize Pool</button>
        </>}
      </div>
    </section>

    {/* Tournament Cards Editor */}
    <section className="command-panel editor-tournaments-section">
      <div className="page-table-header">
        <h3>Tournament Cards Editor</h3>
        <button className="editor-add-btn" onClick={() => setAdding(true)}><Plus size={15} /> Add Tournament</button>
      </div>

      {adding && <div className="editor-add-row">
        <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Tournament title (e.g. EA FC 26)" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') void addTournament(); }} />
        <button className="gold" onClick={() => void addTournament()}><Check size={14} /> Add</button>
        <button onClick={() => { setAdding(false); setNewTitle(''); }}><X size={14} /></button>
      </div>}

      <div className="editor-cards-list">
        {tournaments.map((t, index) => {
          const isEditing = editingId === t.id && draft;
          const m = media[t.id];
          return <div className="editor-card-row" key={t.id}>
            <div className="editor-card-preview">
              {m ? <video src={m.video_url} muted loop autoPlay playsInline preload="metadata" /> : t.image_url ? <img src={t.image_url} alt={t.title} /> : <div className="editor-card-noimg"><ImagePlus size={20} /></div>}
              {m && <span className="video-badge sm">VIDEO {formatDuration(m.duration_seconds)}</span>}
              {t.is_live && <span className="live-pill sm"><span />LIVE</span>}
            </div>
            <div className="editor-card-info">
              {isEditing ? <div className="editor-form-grid">
                <label className="editor-field"><span>Title</span><input value={draft!.title} onChange={(e) => setDraft({ ...draft!, title: e.target.value })} /></label>
                <label className="editor-field"><span>Subtitle</span><input value={draft!.subtitle} onChange={(e) => setDraft({ ...draft!, subtitle: e.target.value })} /></label>
                <label className="editor-field"><span>Prize amount</span><input type="number" min="0" value={draft!.prize_amount} onChange={(e) => setDraft({ ...draft!, prize_amount: Number(e.target.value) })} /></label>
                <label className="editor-field"><span>Currency</span><input value={draft!.prize_currency} onChange={(e) => setDraft({ ...draft!, prize_currency: e.target.value })} /></label>
                <label className="editor-field"><span>Mode</span><input value={draft!.mode} onChange={(e) => setDraft({ ...draft!, mode: e.target.value })} /></label>
                <label className="editor-field"><span>Start time</span><input value={draft!.starts} onChange={(e) => setDraft({ ...draft!, starts: e.target.value })} /></label>
                <label className="editor-field"><span>Players</span><input value={draft!.players} onChange={(e) => setDraft({ ...draft!, players: e.target.value })} /></label>
                <div className="editor-field"><span>Featured</span><button className={`toggle-btn ${draft!.featured ? 'on' : ''}`} onClick={() => setDraft({ ...draft!, featured: !draft!.featured })}>{draft!.featured ? 'Featured' : 'Not featured'}</button></div>
                <div className="editor-field"><span>Live badge</span><button className={`toggle-btn ${draft!.is_live ? 'on' : ''}`} onClick={() => setDraft({ ...draft!, is_live: !draft!.is_live })}>{draft!.is_live ? 'LIVE' : 'Hidden'}</button></div>
                <label className="editor-field image-upload-field"><span>Card image</span><div className="image-upload-row"><label className="media-upload-button sm"><ImagePlus size={14} /> {uploadingImage ? 'Uploading…' : 'Upload'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImage} onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadImage(t.id, f); e.currentTarget.value = ''; }} /></label>{draft!.image_url && <img src={draft!.image_url} alt="" className="image-thumb" />}</div></label>
              </div> : <>
                <div className="editor-card-title-row"><b>{t.title}</b>{t.featured && <span className="featured-tag">Featured</span>}</div>
                {t.subtitle && <small>{t.subtitle}</small>}
                <div className="editor-card-meta">
                  <span>{t.prize_currency}{t.prize_amount} • {t.mode}</span>
                  <span>{t.players}</span>
                  {m && <span className="video-status"><Film size={12} /> Video {formatDuration(m.duration_seconds)}</span>}
                </div>
              </>}
            </div>
            <div className="editor-card-actions">
              {isEditing ? <>
                <button className="gold" onClick={() => void saveEdit()} disabled={saving}><Save size={14} /> Save</button>
                <button onClick={cancelEdit}><X size={14} /> Cancel</button>
              </> : <>
                <button onClick={() => startEdit(t)}><Trophy size={14} /> Edit</button>
                <div className="reorder-btns">
                  <button disabled={index === 0} onClick={() => void reorder(t, 'up')}><ArrowUp size={14} /></button>
                  <button disabled={index === tournaments.length - 1} onClick={() => void reorder(t, 'down')}><ArrowDown size={14} /></button>
                </div>
                <button className="danger-sm" onClick={() => void deleteTournament(t)}><Trash2 size={14} /></button>
              </>}
            </div>
            {/* Video controls row (always visible) */}
            <div className="editor-video-row">
              <label className="media-upload-button sm"><Upload size={14} /> {uploadingVideo === t.id ? 'Uploading…' : m ? 'Replace video' : 'Upload video'}<input type="file" accept="video/mp4" disabled={uploadingVideo === t.id} onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadVideo(t.id, f); e.currentTarget.value = ''; }} /></label>
              {m && <button className="danger-sm" onClick={() => void removeVideo(t.id)}><Trash2 size={13} /> Remove video</button>}
            </div>
          </div>;
        })}
      </div>
    </section>

    {/* Live Preview */}
    <section className="command-panel editor-preview-section">
      <div className="page-table-header"><h3>Live Homepage Preview</h3><span>Updates as you edit</span></div>
      <div className="theme-phone" style={previewStyle}>
        <div className="theme-phone-overlay" />
        <div className="theme-phone-content">
          <div className="theme-phone-brand"><Crown size={21} /> Monarch Gaming</div>
          <div className="theme-phone-banner">
            <small>Weekly Prize Pool</small>
            <strong>{(prizeDraft ?? prizePool).currency}{(prizeDraft ?? prizePool).amount.toLocaleString()}</strong>
            <span>{(prizeDraft ?? prizePool).countdown_text}</span>
          </div>
          <div className="theme-phone-tabs"><b>Official</b><span>Community</span><span>My Tournaments</span></div>
          <h4>Live Tournaments</h4>
          <div className="editor-preview-cards">
            {previewTournaments.map((t) => {
              const m = media[t.id];
              return <div className={`editor-preview-card ${t.featured ? 'featured' : ''}`} key={t.id}>
                <div className="epc-image">
                  {m ? <video src={m.video_url} muted loop autoPlay playsInline preload="metadata" /> : t.image_url ? <img src={t.image_url} alt={t.title} /> : <div className="editor-card-noimg sm"><ImagePlus size={16} /></div>}
                  {m && <span className="video-badge sm">VIDEO</span>}
                  {t.is_live && <span className="live-pill sm"><span />LIVE</span>}
                </div>
                <div className="epc-content">
                  <b>{t.title}</b>
                  <small>{t.prize_currency}{t.prize_amount} • {t.mode}</small>
                  <span><Clock3 size={10} /> {t.starts}</span>
                  <span><UsersIcon size={10} /> {t.players}</span>
                </div>
              </div>;
            })}
          </div>
        </div>
      </div>
    </section>
  </div>;
}
