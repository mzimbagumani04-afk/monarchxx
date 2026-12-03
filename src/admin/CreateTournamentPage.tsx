import { useEffect, useState } from 'react';
import { Calculator, Crown, DollarSign, Gift, Image as ImageIcon, Minus, Plus, Trash2, Trophy, Upload, User, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { loadLiveUsdRate } from './currency';
import './edit-tournament.css';

type TournamentType = 'solo' | 'team';
import { TOURNAMENT_GAMES, type TournamentGame } from '@/lib/tournament-games';
type GameMode = 'Standard' | 'Battle Royale (BR)' | 'Free for All (FFA)';

type Props = { onCancel: () => void; onCreated: (notice?: string) => Promise<void> | void; subAdmin?: boolean };
type Split = [number, number, number];
const isBracketless = (mode: string) => /battle.?royale|\bbr\b|free.?for.?all|\bffa\b/i.test(mode);

export default function CreateTournamentPage({ onCancel, onCreated, subAdmin = false }: Props) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<TournamentType>('solo');
  const [gameMode, setGameMode] = useState<GameMode>('Standard');
  const [game, setGame] = useState<TournamentGame | ''>('');
  const [count, setCount] = useState(50);
  const [zar, setZar] = useState('50');
  const [usd, setUsd] = useState('');
  const [rate, setRate] = useState<number | null>(null);
  const [split, setSplit] = useState<Split>([48, 33, 19]);
  const [winner, setWinner] = useState(false);
  const [isFree, setIsFree] = useState(false);
  const [freePrizes, setFreePrizes] = useState<[string, string, string]>(['', '', '']);
  const freePrizesText = freePrizes.map((prize) => prize.trim()).filter(Boolean).join('\n');
  const anyFreePrize = freePrizes.some((prize) => prize.trim());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  const uploadImage = async (file: File) => {
    if (!file.type.startsWith('image/') || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessage('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMessage('Image must be smaller than 10 MB.');
      return;
    }
    setUploading(true);
    setMessage('');
    const path = `covers/tournament-${Date.now()}.${file.name.split('.').pop() ?? 'jpg'}`;
    const upload = await supabase.storage.from('tournament-media').upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) { setMessage('The image upload could not be completed.'); setUploading(false); return; }
    setImageUrl(supabase.storage.from('tournament-media').getPublicUrl(path).data.publicUrl);
    setUploading(false);
  };

  useEffect(() => { void loadLiveUsdRate().then((value) => { setRate(value); if (value) setUsd(String(Math.round(50 / value))); }); }, []);
  const fee = Math.max(0, Number(zar) || 0);
  const total = fee * count;
  const pool = total * .85;
  const subShare = total * .09;
  const adminShare = total * (subAdmin ? .06 : .15);
  const active = winner ? [100, 0, 0] : split;
  const prizes = active.map((part) => pool * part / 100) as Split;
  const changeZar = (value: string) => { setZar(value); if (rate) setUsd(String(Math.round((Number(value) || 0) / rate))); };
  const changeUsd = (value: string) => { setUsd(value); if (rate) setZar(((Number(value) || 0) * rate).toFixed(2)); };
  const save = async () => {
    if (!title.trim()) { setMessage('Enter a tournament name.'); return; }
    if (!game) { setMessage('Choose the game this tournament is for.'); return; }
    if (isFree && !anyFreePrize) { setMessage('Enter at least a 1st place prize for this free tournament.'); return; }
    setSaving(true); setMessage('');
    const result = await supabase.from('homepage_tournaments').insert({ id: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${Math.floor(Date.now() / 1000)}`, title: title.trim(), subtitle: gameMode, game, prize_amount: prizes[0], prize_currency: 'R', mode: isBracketless(gameMode) ? gameMode : type === 'solo' ? 'Solo' : 'Team', starts: 'Schedule to be announced', players: `${count}`, image_url: imageUrl, featured: false, is_live: false, sort_order: Math.floor(Date.now() / 1000), entry_fee: isFree ? 0 : fee, prize_first: prizes[0], prize_second: prizes[1], prize_third: prizes[2], tournament_type: type, team_count: count, is_free: isFree, custom_prizes: freePrizesText }).select('id').maybeSingle();
    setSaving(false);
    if (result.error) { setMessage(`Publish failed: ${result.error.message}`); return; }
    await onCreated(subAdmin ? 'Tournament submitted for admin approval. It opens for entries once approved.' : undefined);
  };
  return <main className="edit-tournament-page create-tournament-page">
    <header className="edit-tournament-header"><div className="edit-brand"><div className="edit-brand-mark"><Crown size={34} fill="currentColor" /></div><div><strong>MONARCH</strong><small>ESPORTS</small></div></div><div className="edit-header-title"><strong>CREATE TOURNAMENT</strong><small>Publish a new competition to the arena.</small></div></header>
    <section className="edit-tournament-shell"><header className="edit-tournament-identity"><Crown size={68} fill="currentColor" /><div><h1>CREATE TOURNAMENT</h1><p>Build the next Monarch event</p></div></header>
      <section className="edit-settings"><h2><Trophy size={24} /> TOURNAMENT SETTINGS</h2><label className="create-title-field">TOURNAMENT NAME<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Enter tournament name" /></label>
        <div className="edit-tournament-type-row"><span className="edit-section-icon"><Trophy size={30} /></span><div><h3>TOURNAMENT TYPE</h3><p>{type === 'solo' ? 'Solo requires Player ID.' : 'Team requires Leader ID + Clan/Team ID.'}</p></div><div className="edit-type-toggle"><button className={type === 'solo' ? 'active' : ''} onClick={() => setType('solo')}><User size={18} /> Solo</button><button className={type === 'team' ? 'active' : ''} onClick={() => setType('team')}><Users size={18} /> Team</button></div></div>
        <div className="edit-tournament-type-row"><span className="edit-section-icon"><Trophy size={30} /></span><div><h3>GAME MODE</h3><p>{isBracketless(gameMode) ? 'No elimination bracket — results determined by final standings.' : 'Standard single-elimination bracket.'}</p></div><div className="edit-type-toggle"><select className="edit-mode-select" value={gameMode} onChange={(event) => setGameMode(event.target.value as GameMode)}><option value="Standard">Standard (Bracket)</option><option value="Battle Royale (BR)">Battle Royale (BR)</option><option value="Free for All (FFA)">Free for All (FFA)</option></select></div></div>
        <div className="edit-tournament-type-row"><span className="edit-section-icon"><Trophy size={30} /></span><div><h3>GAME</h3><p>Players see this tournament on that game's page.</p></div><div className="edit-type-toggle"><select className="edit-mode-select" value={game} onChange={(event) => setGame(event.target.value as TournamentGame | '')} aria-label="Game"><option value="">Select a game</option>{TOURNAMENT_GAMES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div></div>
        <div className="edit-fee-row"><span className="edit-section-icon"><ImageIcon size={30} /></span><div><h3>TOURNAMENT PICTURE</h3><p>Shown on the tournament card and details page. JPEG, PNG, or WebP. Max 10 MB.</p></div><div className="edit-fee-inputs">
          {imageUrl ? <div className="create-cover-preview"><img src={imageUrl} alt="Tournament cover preview" /><button type="button" className="edit-media-remove" onClick={() => setImageUrl('')}><Trash2 size={14} /> Remove</button></div> : <div className="edit-media-empty create-cover-empty"><ImageIcon size={28} /><span>No picture uploaded</span></div>}
          <label className="edit-media-upload">
            <Upload size={16} /> {uploading ? 'Uploading…' : imageUrl ? 'Replace picture' : 'Upload picture'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(file); event.currentTarget.value = ''; }} />
          </label>
        </div></div>
        <div className="edit-tournament-type-row"><span className="edit-section-icon"><Gift size={30} /></span><div><h3>FREE TOURNAMENT</h3><p>{isFree ? 'Free entry — prizes are custom items, not cash.' : 'Standard paid entry with a cash prize pool.'}</p></div><div className="edit-type-toggle"><button className={isFree ? 'active' : ''} onClick={() => setIsFree(true)}>Free</button><button className={!isFree ? 'active' : ''} onClick={() => setIsFree(false)}>Paid</button></div></div>
        {isFree ? <div className="edit-fee-row"><span className="edit-section-icon"><Gift size={30} /></span><div><h3>FREE PRIZES (1ST, 2ND, 3RD)</h3><p>Type any custom prize per position — COD points, tablet, skin, voucher, anything.</p></div><div className="edit-free-prizes-stack"><label className="edit-fee-input"><span>1st</span><input value={freePrizes[0]} onChange={(event) => setFreePrizes((current) => [event.target.value, current[1], current[2]])} placeholder="1000 COD Points" aria-label="1st place prize" /></label><label className="edit-fee-input"><span>2nd</span><input value={freePrizes[1]} onChange={(event) => setFreePrizes((current) => [current[0], event.target.value, current[2]])} placeholder="Gaming Tablet" aria-label="2nd place prize" /></label><label className="edit-fee-input"><span>3rd</span><input value={freePrizes[2]} onChange={(event) => setFreePrizes((current) => [current[0], current[1], event.target.value])} placeholder="Legendary Skin" aria-label="3rd place prize" /></label></div></div> : <>
        <div className="edit-fee-row"><span className="edit-section-icon"><DollarSign size={30} /></span><div><h3>ENTRANCE FEE</h3><p>{rate ? `1 USD = R${rate.toFixed(2)}` : `1 USD = R${(16.65).toFixed(2)} (cached)`}</p></div><div className="edit-fee-inputs"><label className="edit-fee-input"><span>R</span><input type="number" min="0" step=".01" value={zar} onChange={(event) => changeZar(event.target.value)} /></label><label className="edit-fee-input"><span>$</span><input type="number" min="0" step="1" value={usd} onChange={(event) => changeUsd(event.target.value)} /></label></div></div>
        <div className="edit-team-count-row"><span className="edit-section-icon"><Users size={30} /></span><div><h3>NUMBER OF {type === 'solo' ? 'PLAYERS' : 'TEAMS'}</h3><p>{count} × Fee = Total Collected</p></div><div className="create-count-control"><button onClick={() => setCount((value) => Math.max(0, value - 1))}><Minus size={18} /></button><strong>{count}</strong><button onClick={() => setCount((value) => value + 1)}><Plus size={18} /></button></div></div>
        <div className="edit-allocation-heading"><span className="edit-section-icon"><Trophy size={28} /></span><div><h3>PRIZE ALLOCATION</h3><p>Adjust each percentage independently.</p></div></div><div className="edit-sliders">{(['1ST', '2ND', '3RD'] as const).map((label, index) => <label className="edit-slider-row" key={label}><strong>{label}</strong><input type="range" min="0" max="100" value={winner ? (index === 0 ? 100 : 0) : split[index]} disabled={winner} onChange={(event) => setSplit((current) => current.map((value, item) => item === index ? Number(event.target.value) : value) as Split)} /><b>{winner ? (index === 0 ? 100 : 0) : split[index]}%</b></label>)}</div>
        </>}
      </section>{!isFree && <><button className={`winner-toggle ${winner ? 'on' : ''}`} onClick={() => setWinner((value) => !value)}><span>Winner Takes All</span><i /></button>
      <section className="edit-calculator"><h2><Calculator size={28} /> PRIZE CALCULATOR</h2><p className="edit-calculator-subtitle">Live preview • {subAdmin ? 'Sub-admin 9% • Admin 6%' : '15% Admin Fee'}</p><div className="edit-calculator-grid"><div className="edit-calculator-summary"><div><span>{count} {type === 'solo' ? 'PLAYERS' : 'TEAMS'} × R{fee.toLocaleString()}</span><strong>R{total.toLocaleString()}</strong></div><div><span>TOTAL COLLECTED</span><strong>R{total.toLocaleString()} {`(${Math.round(total / (rate ?? 16.65)).toLocaleString()} USD)`}</strong></div>{subAdmin && <div><span>SUB-ADMIN 9% • ADMIN 6%</span><strong>R{Math.round(subShare).toLocaleString()} • R{Math.round(adminShare).toLocaleString()}</strong></div>}<div className="edit-prize-total"><span>PRIZE POOL</span><strong>R{pool.toLocaleString()} {`(${Math.round(pool / (rate ?? 16.65)).toLocaleString()} USD)`}</strong></div></div><div className="edit-distribution"><h3>DISTRIBUTION</h3>{prizes.map((prize, index) => <div key={index}><b>{index + 1}</b><strong>{['1ST PLACE', '2ND PLACE', '3RD PLACE'][index]}</strong><strong>R{Math.round(prize).toLocaleString()} {`(${Math.round(prize / (rate ?? 16.65)).toLocaleString()} USD)`}</strong></div>)}</div></div></section></>}
      {isFree && <section className="edit-calculator"><h2><Gift size={28} /> FREE TOURNAMENT PRIZES</h2><p className="edit-calculator-subtitle">Live preview • No entry fee • Custom item prizes</p><div className="edit-calculator-grid"><div className="edit-calculator-summary"><div><span>{count} {type === 'solo' ? 'PLAYERS' : 'TEAMS'} × FREE ENTRY</span><strong>NO ENTRY FEE</strong></div><div className="edit-prize-total"><span>PRIZES</span><strong>{anyFreePrize ? 'CUSTOM PRIZES SET' : 'NO PRIZES ENTERED'}</strong></div></div><div className="edit-distribution"><h3>PRIZE LIST</h3>{(['1ST PLACE', '2ND PLACE', '3RD PLACE'] as const).map((label, index) => <div key={label}><b>{index + 1}</b><strong>{label}</strong><strong>{freePrizes[index].trim() || '—'}</strong></div>)}</div></div></section>}
      {message && <p className="auth-message" role="alert">{message}</p>}<div className="create-tournament-actions"><button className="edit-cancel" onClick={onCancel}>CANCEL</button><button className="edit-save" onClick={() => void save()} disabled={saving}>{saving ? 'PUBLISHING…' : 'CREATE TOURNAMENT'}</button></div>
    </section>
  </main>;
}
