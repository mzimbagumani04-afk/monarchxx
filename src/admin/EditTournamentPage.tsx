import * as React from 'react';
import { Calculator, Crown, DollarSign, Film, Gift, Image as ImageIcon, Info, Link2, SlidersHorizontal, Trash2, Trophy, Upload, User, UserCircle, Users } from 'lucide-react';
import type { AdminTournament } from './types';
import { formatMoney, formatUsdWhole, loadLiveUsdRate } from './currency';
import { TOURNAMENT_GAMES, type TournamentGame } from '@/lib/tournament-games';
import { supabase } from '@/lib/supabase';
import './edit-tournament.css';

type TournamentType = 'solo' | 'team';
type EditTab = 'settings' | 'rooms' | 'background';
type GameMode = 'Standard' | 'Battle Royale (BR)' | 'Free for All (FFA)';
const isBracketless = (mode: string) => /battle.?royale|\bbr\b|free.?for.?all|\bffa\b/i.test(mode);

type Props = {
  tournament: AdminTournament;
  usdRate: number | null;
  onCancel: () => void;
  onSave: (values: { entry_fee: number; prize_first: number; prize_second: number; prize_third: number; tournament_type: TournamentType; team_count: number; registration_closes_at: string | null; room_link_a: string; room_link_b: string; room_link_c: string; room_link_d: string; room_link_e: string; game: string | null; background_image_url: string; background_video_url: string; is_free: boolean; custom_prizes: string; mode: string; subtitle: string }) => Promise<boolean>;
};

type Split = [number, number, number];
const initialSplit: Split = [40, 35, 25];

function startingSplit(tournament: AdminTournament): Split {
  const total = Number(tournament.prize_first) + Number(tournament.prize_second) + Number(tournament.prize_third);
  if (total <= 0) return initialSplit;
  return [
    Math.round((Number(tournament.prize_first) / total) * 100),
    Math.round((Number(tournament.prize_second) / total) * 100),
    Math.round((Number(tournament.prize_third) / total) * 100),
  ];
}

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function Pair({ amount, usdRate }: { amount: number; usdRate: number | null }) {
  const usd = formatUsdWhole(amount, usdRate);
  return <span className="edit-money-pair"><b>{usd}</b><small>{formatMoney(amount, 'ZAR', usdRate)}</small></span>;
}

export default function EditTournamentPage({ tournament, usdRate: propRate, onCancel, onSave }: Props) {
  const [localRate, setLocalRate] = React.useState<number | null>(propRate);
  const [zarFee, setZarFee] = React.useState(String(tournament.entry_fee));
  const [usdFee, setUsdFee] = React.useState(propRate ? String(Math.round(Number(tournament.entry_fee) / propRate)) : '');
  const [split, setSplit] = React.useState<Split>(() => startingSplit(tournament));
  const [winnerTakesAll, setWinnerTakesAll] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [game, setGame] = React.useState<TournamentGame | ''>(tournament.game ?? '');
  const [tournamentType, setTournamentType] = React.useState<TournamentType>(tournament.tournament_type ?? 'team');
  const [gameMode, setGameMode] = React.useState<GameMode>(isBracketless(tournament.mode) ? (tournament.mode as GameMode) : isBracketless(tournament.subtitle ?? '') ? (tournament.subtitle as GameMode) : 'Standard');
  const [teamCount, setTeamCount] = React.useState(String(tournament.team_count ?? 0));
  const [closesAtInput, setClosesAtInput] = React.useState(toLocalDateTimeInput(tournament.registration_closes_at));
  const [activeRoomTab, setActiveRoomTab] = React.useState<'A' | 'B' | 'C' | 'D' | 'E'>('A');
  const [roomLinks, setRoomLinks] = React.useState<Record<'A' | 'B' | 'C' | 'D' | 'E', string>>({
    A: tournament.room_link_a ?? '',
    B: tournament.room_link_b ?? '',
    C: tournament.room_link_c ?? '',
    D: tournament.room_link_d ?? '',
    E: tournament.room_link_e ?? '',
  });
  const [activeTab, setActiveTab] = React.useState<EditTab>('settings');
  const [bgImageUrl, setBgImageUrl] = React.useState(tournament.background_image_url ?? '');
  const [bgVideoUrl, setBgVideoUrl] = React.useState(tournament.background_video_url ?? '');
  const [imageUrl, setImageUrl] = React.useState(tournament.image_url ?? '');
  const [isFree, setIsFree] = React.useState(Boolean(tournament.is_free));
  const [freePrizes, setFreePrizes] = React.useState<[string, string, string]>(() => {
    const lines = (tournament.custom_prizes ?? '').split('\n').map((line) => line.trim());
    return [lines[0] ?? '', lines[1] ?? '', lines[2] ?? ''];
  });
  const freePrizesText = freePrizes.map((prize) => prize.trim()).filter(Boolean).join('\n');
  const anyFreePrize = freePrizes.some((prize) => prize.trim());
  const [uploading, setUploading] = React.useState(false);
  const [mediaError, setMediaError] = React.useState('');

  React.useEffect(() => {
    let cancelled = false;
    void loadLiveUsdRate().then((rate) => { if (!cancelled && rate) setLocalRate(rate); });
    return () => { cancelled = true; };
  }, []);

  const usdRate = localRate ?? propRate;

  React.useEffect(() => {
    if (usdRate) setUsdFee(String(Math.round((Number(zarFee) || 0) / usdRate)));
  }, [usdRate, zarFee]);

  const fee = Math.max(0, Number(zarFee) || 0);
  const entrantCount = Math.max(0, Math.round(Number(teamCount) || 0));
  const totalCollected = entrantCount * fee;
  const adminFee = totalCollected * 0.15;
  const prizePool = totalCollected - adminFee;
  const activeSplit: Split = winnerTakesAll ? [100, 0, 0] : split;
  const distribution = activeSplit.map((percentage) => prizePool * percentage / 100) as Split;

  const updateZarFee = (value: string) => {
    setZarFee(value);
    if (usdRate) setUsdFee(String(Math.round((Number(value) || 0) / usdRate)));
  };

  const updateUsdFee = (value: string) => {
    setUsdFee(value);
    if (usdRate) setZarFee(((Number(value) || 0) * usdRate).toFixed(2));
  };

  const updateSplit = (index: number, value: string) => {
    const nextValue = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
    setSplit((current) => current.map((item, itemIndex) => itemIndex === index ? nextValue : item) as Split);
  };

  const uploadImage = async (file: File) => {
    if (!file.type.startsWith('image/') || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMediaError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMediaError('Image must be smaller than 10 MB.');
      return;
    }
    setUploading(true);
    setMediaError('');
    const path = `backgrounds/${tournament.id}-img-${Date.now()}.${file.name.split('.').pop() ?? 'jpg'}`;
    const upload = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) { setMediaError('The image upload could not be completed.'); setUploading(false); return; }
    const publicUrl = supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl;
    setBgImageUrl(publicUrl);
    setUploading(false);
  };

  const removeImage = () => {
    setBgImageUrl('');
  };

  const uploadVideo = async (file: File) => {
    if (file.type !== 'video/mp4') {
      setMediaError('Choose an MP4 video.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setMediaError('Video must be smaller than 50 MB.');
      return;
    }
    setUploading(true);
    setMediaError('');
    const path = `backgrounds/${tournament.id}-vid-${Date.now()}.mp4`;
    const upload = await supabase.storage.from('tournament-media').upload(path, file, { contentType: 'video/mp4', upsert: false });
    if (upload.error) { setMediaError('The video upload could not be completed.'); setUploading(false); return; }
    const publicUrl = supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl;
    setBgVideoUrl(publicUrl);
    setUploading(false);
  };

  const removeVideo = () => {
    setBgVideoUrl('');
  };

  const uploadCover = async (file: File) => {
    if (!file.type.startsWith('image/') || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMediaError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMediaError('Image must be smaller than 10 MB.');
      return;
    }
    setUploading(true);
    setMediaError('');
    const path = `covers/${tournament.id}-cover-${Date.now()}.${file.name.split('.').pop() ?? 'jpg'}`;
    const upload = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) { setMediaError('The image upload could not be completed.'); setUploading(false); return; }
    setImageUrl(supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl);
    setUploading(false);
  };

  const save = async () => {
    setSaving(true);
    const closesAtDate = closesAtInput ? new Date(closesAtInput) : null;
    const registrationClosesAt = closesAtDate && !Number.isNaN(closesAtDate.getTime()) ? closesAtDate.toISOString() : null;
    const saved = await onSave({ entry_fee: fee, prize_first: distribution[0], prize_second: distribution[1], prize_third: distribution[2], tournament_type: tournamentType, team_count: entrantCount, registration_closes_at: registrationClosesAt, room_link_a: roomLinks.A, room_link_b: roomLinks.B, room_link_c: roomLinks.C, room_link_d: roomLinks.D, room_link_e: roomLinks.E, game: game || null, background_image_url: bgImageUrl, background_video_url: bgVideoUrl, image_url: imageUrl, is_free: isFree, custom_prizes: freePrizesText, mode: isBracketless(gameMode) ? gameMode : tournamentType === 'solo' ? 'Solo' : 'Team', subtitle: gameMode });
    setSaving(false);
    if (saved) onCancel();
  };

  return <main className="edit-tournament-page">
    <header className="edit-tournament-header"><div className="edit-brand"><div className="edit-brand-mark"><Crown size={34} fill="currentColor" /></div><div><strong>MONARCH</strong><small>ESPORTS</small></div></div><div className="edit-header-title"><strong>EDIT TOURNAMENT</strong><small>Configure tournament settings and prize structure.</small></div><div className="edit-admin"><b>ADMIN</b><span>Tournament Director</span><UserCircle size={46} /></div></header>
    <section className="edit-tournament-shell">
      <header className="edit-tournament-identity"><Crown size={68} fill="currentColor" /><div><h1>{tournament.title}</h1><p>{tournament.mode} Championship</p></div><span className="edit-active-badge"><i /> ACTIVE</span></header>

      <div className="edit-tab-bar">
        <button className={`edit-tab-btn ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => setActiveTab('settings')}><SlidersHorizontal size={16} /> Settings</button>
        <button className={`edit-tab-btn ${activeTab === 'rooms' ? 'active' : ''}`} onClick={() => setActiveTab('rooms')}><Link2 size={16} /> Room Links</button>
        <button className={`edit-tab-btn ${activeTab === 'background' ? 'active' : ''}`} onClick={() => setActiveTab('background')}><ImageIcon size={16} /> Background</button>
      </div>

      {activeTab === 'settings' && <>
      <section className="edit-settings">
        <h2><SlidersHorizontal size={24} /> TOURNAMENT SETTINGS</h2>
        <div className="edit-fee-row"><span className="edit-section-icon"><ImageIcon size={30} /></span><div><h3>TOURNAMENT PICTURE</h3><p>Shown on the tournament card and details page. JPEG, PNG, or WebP. Max 10 MB.</p></div><div className="edit-fee-inputs">
          {imageUrl ? <div className="edit-cover-preview"><img src={imageUrl} alt="Tournament cover preview" /><button type="button" className="edit-media-remove" onClick={() => setImageUrl('')}><Trash2 size={14} /> Remove</button></div> : <div className="edit-media-empty create-cover-empty"><ImageIcon size={28} /><span>No picture uploaded</span></div>}
          <label className="edit-media-upload">
            <Upload size={16} /> {uploading ? 'Uploading…' : imageUrl ? 'Replace picture' : 'Upload picture'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadCover(file); event.currentTarget.value = ''; }} />
          </label>
        </div></div>
        <div className="edit-tournament-type-row">
          <span className="edit-section-icon"><Trophy size={30} /></span>
          <div><h3>TOURNAMENT TYPE</h3><p>Solo requires Player ID. Team requires Leader ID + Clan/Team ID.</p></div>
          <div className="edit-type-toggle">
            <button className={tournamentType === 'solo' ? 'active' : ''} onClick={() => setTournamentType('solo')}><User size={18} /> Solo</button>
            <button className={tournamentType === 'team' ? 'active' : ''} onClick={() => setTournamentType('team')}><Users size={18} /> Team</button>
          </div>
        </div>
        <div className="edit-tournament-type-row"><span className="edit-section-icon"><Trophy size={30} /></span><div><h3>GAME MODE</h3><p>{isBracketless(gameMode) ? 'No elimination bracket — results determined by final standings.' : 'Standard single-elimination bracket.'}</p></div><div className="edit-type-toggle"><select className="edit-mode-select" value={gameMode} onChange={(event) => setGameMode(event.target.value as GameMode)} aria-label="Game mode"><option value="Standard">Standard (Bracket)</option><option value="Battle Royale (BR)">Battle Royale (BR)</option><option value="Free for All (FFA)">Free for All (FFA)</option></select></div></div>
        <div className="edit-fee-row"><span className="edit-section-icon"><Trophy size={30} /></span><div><h3>GAME</h3><p>Choose the game this tournament is for. This determines which game page it appears on.</p></div><div className="edit-fee-inputs"><label className="edit-fee-input"><select value={game} onChange={(event) => setGame(event.target.value as TournamentGame | '')} aria-label="Tournament game"><option value="">No game assigned</option>{TOURNAMENT_GAMES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label></div></div>
        <div className="edit-tournament-type-row">
          <span className="edit-section-icon"><Gift size={30} /></span>
          <div><h3>FREE TOURNAMENT</h3><p>{isFree ? 'Free entry — prizes are custom items, not cash.' : 'Standard paid entry with a cash prize pool.'}</p></div>
          <div className="edit-type-toggle">
            <button className={isFree ? 'active' : ''} onClick={() => setIsFree(true)}>Free</button>
            <button className={!isFree ? 'active' : ''} onClick={() => setIsFree(false)}>Paid</button>
          </div>
        </div>
        {isFree && <div className="edit-fee-row"><span className="edit-section-icon"><Gift size={30} /></span><div><h3>FREE PRIZES (1ST, 2ND, 3RD)</h3><p>Type any custom prize per position — COD points, tablet, skin, voucher, anything.</p></div><div className="edit-free-prizes-stack"><label className="edit-fee-input"><span>1st</span><input value={freePrizes[0]} onChange={(event) => setFreePrizes((current) => [event.target.value, current[1], current[2]])} placeholder="1000 COD Points" aria-label="1st place prize" /></label><label className="edit-fee-input"><span>2nd</span><input value={freePrizes[1]} onChange={(event) => setFreePrizes((current) => [current[0], event.target.value, current[2]])} placeholder="Gaming Tablet" aria-label="2nd place prize" /></label><label className="edit-fee-input"><span>3rd</span><input value={freePrizes[2]} onChange={(event) => setFreePrizes((current) => [current[0], current[1], event.target.value])} placeholder="Legendary Skin" aria-label="3rd place prize" /></label></div></div>}
        {!isFree && <div className="edit-fee-row"><span className="edit-section-icon"><DollarSign size={30} /></span><div><h3>ENTRANCE FEE</h3><p>Set either currency. The other value updates live.</p></div><div className="edit-fee-inputs"><label className="edit-fee-input"><span>R</span><input type="number" min="0" step="0.01" value={zarFee} onChange={(event) => updateZarFee(event.target.value)} aria-label="Entrance fee in ZAR" /></label><label className="edit-fee-input"><span>$</span><input type="number" min="0" step="1" value={usdFee} onChange={(event) => updateUsdFee(event.target.value)} aria-label="Entrance fee in USD" /></label></div></div>}
        <div className="edit-team-count-row"><span className="edit-section-icon"><Users size={30} /></span><div><h3>{tournamentType === 'solo' ? 'NUMBER OF PLAYERS' : 'NUMBER OF TEAMS'}</h3><p>Multiplier for the prize calculator: {tournamentType === 'solo' ? 'Players' : 'Teams'} × Fee = Total Collected.</p></div><div className="edit-team-count-input"><input type="number" min="0" step="1" value={teamCount} onChange={(event) => setTeamCount(event.target.value)} aria-label={tournamentType === 'solo' ? 'Number of players' : 'Number of teams'} /></div></div>
        <div className="edit-fee-row"><span className="edit-section-icon"><Info size={30} /></span><div><h3>REGISTRATION CLOSES</h3><p>Shows a live countdown on the tournament card. Leave empty for no countdown.</p></div><div className="edit-fee-inputs"><label className="edit-fee-input"><input type="datetime-local" value={closesAtInput} onChange={(event) => setClosesAtInput(event.target.value)} aria-label="Registration closes at" /></label></div></div>
        {!isFree && <>
        <div className="edit-allocation-heading"><span className="edit-section-icon"><Trophy size={28} /></span><div><h3>PRIZE ALLOCATION</h3><p>Total prize pool is calculated after admin fee</p></div></div>
        <div className="edit-sliders">{(['1ST', '2ND', '3RD'] as const).map((label, index) => <label className="edit-slider-row" key={label}><strong>{label}</strong><input type="range" min="0" max="100" value={split[index]} disabled={winnerTakesAll} onChange={(event) => updateSplit(index, event.target.value)} /><b>{winnerTakesAll ? (index === 0 ? 100 : 0) : split[index]}%</b></label>)}</div>
        <p className="edit-slider-note">Adjust each percentage independently. Values do not need to total 100%.</p>
        </>}
      </section>
      {!isFree && <>
      <button className={`winner-toggle ${winnerTakesAll ? 'on' : ''}`} onClick={() => setWinnerTakesAll((current) => !current)}><span>Winner Takes All</span><i /></button><small className="winner-toggle-note">{winnerTakesAll ? '(Enabled — 100% to 1st place)' : '(Disabled — Using manual split)'}</small>
      <section className="edit-calculator"><h2><Calculator size={28} /> PRIZE CALCULATOR</h2><p className="edit-calculator-subtitle">Live preview • 15% Admin Fee • Saved to tournament</p><p className="edit-live-rate">{usdRate ? `1 USD = R${usdRate.toFixed(2)}` : `1 USD = R${(16.65).toFixed(2)} (cached)`}</p><div className="edit-calculator-grid"><div className="edit-calculator-summary"><div><span>{entrantCount} {tournamentType === 'solo' ? 'PLAYERS' : 'TEAMS'} × {formatMoney(fee, 'ZAR', usdRate)}</span><Pair amount={totalCollected} usdRate={usdRate} /></div><div><span>TOTAL COLLECTED</span><Pair amount={totalCollected} usdRate={usdRate} /></div><div><span>ADMIN FEE <small>/ 15%</small></span><Pair amount={adminFee} usdRate={usdRate} /></div><div className="edit-prize-total"><span>PRIZE POOL TO DISTRIBUTE</span><Pair amount={prizePool} usdRate={usdRate} /></div></div><div className="edit-distribution"><h3>DISTRIBUTION <small>(Split of Prize Pool)</small></h3>{(['1ST PLACE', '2ND PLACE', '3RD PLACE'] as const).map((label, index) => <div key={label}><b>{index + 1}</b><strong>{label}</strong><Pair amount={distribution[index]} usdRate={usdRate} /></div>)}</div></div><p className="edit-calculator-note"><Info size={25} /> Calculations update automatically as you change values above.<br />15% admin fee is deducted first. Prize values are saved in ZAR and converted to whole-dollar display values.</p></section>
      </>}
      {isFree && <section className="edit-calculator"><h2><Gift size={28} /> FREE TOURNAMENT PRIZES</h2><p className="edit-calculator-subtitle">Live preview • No entry fee • Custom item prizes</p><div className="edit-calculator-grid"><div className="edit-calculator-summary"><div><span>{entrantCount} {tournamentType === 'solo' ? 'PLAYERS' : 'TEAMS'} × FREE ENTRY</span><strong>NO ENTRY FEE</strong></div><div className="edit-prize-total"><span>PRIZES</span><strong>{anyFreePrize ? 'CUSTOM PRIZES SET' : 'NO PRIZES ENTERED'}</strong></div></div><div className="edit-distribution"><h3>PRIZE LIST</h3>{(['1ST PLACE', '2ND PLACE', '3RD PLACE'] as const).map((label, index) => <div key={label}><b>{index + 1}</b><strong>{label}</strong><strong>{freePrizes[index].trim() || '—'}</strong></div>)}</div></div></section>}
      </>}

      {activeTab === 'rooms' && <section className="edit-room-links">
        <h2><Link2 size={24} /> ROOM LINKS</h2>
        <p className="edit-room-links-subtitle">Paste up to five in-game room links. Each bracket pair is tagged with a letter (A, B, C, D, E) that matches these tabs.</p>
        <div className="edit-room-tabs">
          {(['A', 'B', 'C', 'D', 'E'] as const).map((letter) => <button key={letter} className={`edit-room-tab ${activeRoomTab === letter ? 'active' : ''}`} onClick={() => setActiveRoomTab(letter)}>Room {letter}</button>)}
        </div>
        <div className="edit-room-input-wrap">
          <Link2 size={20} />
          <input type="url" placeholder={`Paste Room ${activeRoomTab} link…`} value={roomLinks[activeRoomTab]} onChange={(event) => setRoomLinks((current) => ({ ...current, [activeRoomTab]: event.target.value }))} aria-label={`Room ${activeRoomTab} link`} />
        </div>
        <div className="edit-room-all-links">{(['A', 'B', 'C', 'D', 'E'] as const).map((letter) => <div key={letter} className="edit-room-summary"><b>{letter}</b><span>{roomLinks[letter] || 'Not set'}</span></div>)}</div>
      </section>}

      {activeTab === 'background' && <section className="edit-background-media">
        <h2><ImageIcon size={24} /> BACKGROUND MEDIA</h2>
        <p className="edit-background-subtitle">Upload a background photo or video that appears behind the tournament card. If both are set, the video takes priority.</p>
        {mediaError && <div className="edit-media-error" role="alert">{mediaError}</div>}

        <div className="edit-media-grid">
          <div className="edit-media-card">
            <div className="edit-media-card-header"><ImageIcon size={18} /><h3>BACKGROUND PHOTO</h3></div>
            <p>JPEG, PNG, or WebP. Max 10 MB.</p>
            <div className="edit-media-preview">
              {bgImageUrl ? <>
                <img src={bgImageUrl} alt="Tournament background preview" />
                <div className="edit-media-actions">
                  <button className="edit-media-remove" onClick={removeImage}><Trash2 size={14} /> Remove</button>
                </div>
              </> : <div className="edit-media-empty"><ImageIcon size={28} /><span>No photo uploaded</span></div>}
            </div>
            <label className="edit-media-upload">
              <Upload size={16} /> {uploading ? 'Uploading…' : bgImageUrl ? 'Replace photo' : 'Upload photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(file); event.currentTarget.value = ''; }} />
            </label>
          </div>

          <div className="edit-media-card">
            <div className="edit-media-card-header"><Film size={18} /><h3>BACKGROUND VIDEO</h3></div>
            <p>MP4 only. Max 50 MB. Plays behind the tournament card.</p>
            <div className="edit-media-preview edit-media-preview-video">
              {bgVideoUrl ? <>
                <video src={bgVideoUrl} controls playsInline preload="metadata" />
                <div className="edit-media-actions">
                  <button className="edit-media-remove" onClick={removeVideo}><Trash2 size={14} /> Remove</button>
                </div>
              </> : <div className="edit-media-empty"><Film size={28} /><span>No video uploaded</span></div>}
            </div>
            <label className="edit-media-upload">
              <Upload size={16} /> {uploading ? 'Uploading…' : bgVideoUrl ? 'Replace video' : 'Upload video'}
              <input type="file" accept="video/mp4" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadVideo(file); event.currentTarget.value = ''; }} />
            </label>
          </div>
        </div>
      </section>}
    </section>
    <footer className="edit-tournament-footer"><div><button className="edit-cancel" onClick={onCancel}>× &nbsp; CANCEL</button><button className="edit-save" onClick={() => void save()} disabled={saving}>♛ &nbsp; {saving ? 'SAVING…' : 'SAVE CHANGES'}</button></div><p>♢ &nbsp; All changes are saved securely and logged.</p></footer>
  </main>;
}
