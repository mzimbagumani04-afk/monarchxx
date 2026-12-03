import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Crown, Info, Loader2, Shield, Sparkles, Swords, Trophy, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { loadLiveUsdRate } from '@/admin/currency';
import TournamentRules from '@/components/TournamentRules';
import JoinMateIdsStep from '@/JoinMateIdsStep';

type JoinTournamentPageProps = {
  tournamentId: string;
  tournamentName: string;
  onJoined: () => void;
  onNavigateHome: () => void;
  onOpenProfile: () => void;
  onOpenRewards: () => void;
  onOpenLive: () => void;
};

type Tournament = { entry_fee: number; prize_currency: string; entries_closed: boolean; team_count: number; tournament_type: string; required_mates: number; image_url?: string; is_free?: boolean; custom_prizes?: string };
type GroupPreview = { id: string; name: string; tag: string | null; members: number; level: number | null; type: 'clan' | 'team'; ownerId: string; walletBalance: number };
type WalletCurrency = 'ZAR' | 'USD';

const isLeaderCode = (value: string) => /^M\d{5}B$/i.test(value.trim());
const isGroupCode = (value: string) => /^B\d{6}M$/i.test(value.trim());
const symbol = (currency: WalletCurrency) => currency === 'USD' ? '$' : 'R';

function formatDualCurrency(zarAmount: number, usdRate: number | null): string {
  const rate = usdRate ?? 16.65;
  const usd = Math.round((zarAmount / rate) * 100) / 100;
  return `R${zarAmount.toLocaleString()} / $${usd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
}

export default function JoinTournamentPage({ tournamentId, tournamentName, onJoined, onNavigateHome, onOpenProfile, onOpenRewards, onOpenLive }: JoinTournamentPageProps) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [leaderId, setLeaderId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [preview, setPreview] = useState<GroupPreview | null>(null);
  const [lookupMessage, setLookupMessage] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [walletCurrency, setWalletCurrency] = useState<WalletCurrency>('ZAR');
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [step, setStep] = useState<'details' | 'mates'>('details');
  const [mateIds, setMateIds] = useState<string[]>([]);

  useEffect(() => {
    const loadTournament = async () => {
      const result = await supabase.from('homepage_tournaments').select('entry_fee, prize_currency, entries_closed, team_count, tournament_type, required_mates, image_url, is_free, custom_prizes').eq('id', tournamentId).maybeSingle();
      if (result.data) setTournament(result.data as Tournament);
      const session = await supabase.auth.getSession();
      const uid = session.data.session?.user.id;
      const [profileResult, rate] = await Promise.all([
        uid ? supabase.from('player_profiles').select('currency').eq('id', uid).maybeSingle() : Promise.resolve({ data: null, error: null }),
        loadLiveUsdRate(),
      ]);
      setUsdRate(rate);
      if (profileResult.data) setWalletCurrency((profileResult.data as { currency: string }).currency === 'USD' ? 'USD' : 'ZAR');
      setLoading(false);
    };
    void loadTournament();
  }, [tournamentId]);

  useEffect(() => {
    const value = groupId.trim();
    setPreview(null);
    setLookupMessage('');
    if (!value) return;
    if (!isGroupCode(value)) {
      setLookupMessage('Enter a valid Clan or Team ID.');
      return;
    }
    let cancelled = false;
    const lookup = async () => {
      setLookingUp(true);
      const [clanResult, teamResult] = await Promise.all([
        supabase.from('community_clans').select('id, name, tag, members, owner_id, wallet_balance, clan_code').eq('clan_code', value.toUpperCase()).maybeSingle(),
        supabase.from('community_teams').select('id, name, members, owner_id, wallet_balance, team_code').eq('team_code', value.toUpperCase()).maybeSingle(),
      ]);
      if (cancelled) return;
      const row = clanResult.data
        ? { ...(clanResult.data as unknown as { id: string; name: string; tag?: string | null; members?: number; level?: number | null; owner_id: string; wallet_balance?: number; clan_code?: string | null }), type: 'clan' as const }
        : teamResult.data
          ? { ...(teamResult.data as unknown as { id: string; name: string; members?: number; level?: number | null; owner_id: string; wallet_balance?: number; team_code?: string | null }), type: 'team' as const }
          : null;
      setLookingUp(false);
      if (!row) {
        setLookupMessage('No Clan or Team was found with that ID.');
        return;
      }
      setPreview({
        id: row.id as string,
        name: row.name as string,
        tag: row.type === 'clan' ? (row.tag ?? row.clan_code ?? null) : (row.team_code ?? null),
        members: Number(row.members ?? 0),
        level: typeof row.level === 'number' ? row.level : null,
        type: row.type,
        ownerId: row.owner_id as string,
        walletBalance: Number(row.wallet_balance ?? 0),
      });
    };
    const timer = window.setTimeout(() => void lookup(), 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [groupId]);

  const requiredMates = Number(tournament?.required_mates ?? 0);

  const validateLeader = async (group: GroupPreview): Promise<boolean> => {
    const normalizedLeaderCode = leaderId.trim().toUpperCase();
    if (!isLeaderCode(normalizedLeaderCode)) { setMessage('Enter a valid Leader ID.'); return false; }
    const leaderResult = await supabase.from('player_profiles').select('id').eq('leader_code', normalizedLeaderCode).maybeSingle();
    if (leaderResult.error || !leaderResult.data || leaderResult.data.id.toLowerCase() !== group.ownerId.toLowerCase()) { setMessage('Leader ID does not match the leader of this Clan or Team.'); return false; }
    const session = await supabase.auth.getSession();
    if (session.data.session?.user.id.toLowerCase() !== leaderResult.data.id.toLowerCase()) { setMessage('Only the Clan or Team leader can complete the entry.'); return false; }
    return true;
  };

  const enterTournament = async (group: GroupPreview) => {
    setSubmitting(true);
    const { data, error } = await supabase.rpc('enter_tournament', { p_tournament_id: tournamentId, p_group_type: group.type, p_group_id: group.id });
    setSubmitting(false);
    if (error) {
      setMessage(error.message.includes('Sorry insufficient') ? 'Sorry insufficient, kindly add the funds and try again' : error.message);
      return;
    }
    const result = data as { success?: boolean; message?: string } | null;
    if (!result?.success) { setMessage(result?.message ?? 'The tournament entry could not be completed.'); return; }
    setSuccess(true);
    setMessage(result.message ?? 'Entry confirmed.');
    window.setTimeout(onJoined, 1200);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    if (!leaderId.trim() || !groupId.trim()) { setMessage('Leader ID and Clan or Team ID are required.'); return; }
    if (!preview) { setMessage('Enter a valid Clan or Team ID first.'); return; }
    if (!(await validateLeader(preview))) return;
    if (requiredMates > 0) {
      setMateIds(Array.from({ length: requiredMates }, () => ''));
      setStep('mates');
      return;
    }
    await enterTournament(preview);
  };

  const submitMates = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    if (!preview) return;
    setSubmitting(true);
    const { data, error } = await supabase.rpc('save_tournament_mates', {
      p_tournament_id: tournamentId,
      p_group_type: preview.type,
      p_group_id: preview.id,
      p_player_ids: mateIds.map((value) => value.trim().toUpperCase()),
    });
    if (error) { setSubmitting(false); setMessage(error.message); return; }
    const result = data as { success?: boolean; message?: string } | null;
    if (!result?.success) { setSubmitting(false); setMessage(result?.message ?? 'Your mates could not be saved.'); return; }
    await enterTournament(preview);
  };

  const currency = symbol(walletCurrency);
  const fee = Number(tournament?.entry_fee ?? 0);
  const isFree = Boolean(tournament?.is_free) || fee === 0;
  const customPrizes = (tournament?.custom_prizes ?? '').split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 3);
  const balanceIsEnough = preview ? preview.walletBalance >= fee : false;
  const tournamentFull = Boolean(tournament?.entries_closed);

  return <main className="join-premium-stage">
    <header className="join-premium-topbar">
      <button onClick={onNavigateHome} aria-label="Back to home"><ArrowLeft size={32} /></button>
      <div className="join-premium-rule" />
      <div className="join-premium-shield"><Crown size={34} fill="currentColor" /></div>
    </header>
    <section className="join-premium-content">
      <div className="join-premium-brand"><Crown size={67} fill="currentColor" /><strong>MONARCH</strong><span>GAMING</span></div>
      <h1>JOIN THE <b>TOURNAMENT</b></h1>
      <div className="join-premium-divider"><i /><Sparkles size={17} /><i /></div>
      <p className="join-premium-subtitle"><Shield size={25} /> Compete. Conquer. Claim Victory.</p>
      <p className="join-premium-event">{tournamentName}</p>
      {tournament?.image_url && <img className="join-tournament-cover" src={tournament.image_url} alt={`${tournamentName} artwork`} />}

      {step === 'details' ? <form onSubmit={submit} className="join-premium-form">
        <section className="join-premium-card join-fee-card">
          <div className="join-fee-icon"><Trophy size={26} /></div>
          <span>ENTRY FEE <small>(SET BY ADMIN)</small></span>
          <strong>{loading ? '—' : fee > 0 ? <>{formatDualCurrency(fee, usdRate)} <Crown size={25} fill="currentColor" /></> : 'FREE'}</strong>
        </section>

        {isFree && customPrizes.length > 0 && <section className="join-premium-card join-fee-card">
          <div className="join-fee-icon"><Trophy size={26} /></div>
          <span>PRIZES <small>(CUSTOM PRIZES)</small></span>
          <strong>{customPrizes.map((prize, index) => <span key={`${prize}-${index}`} style={{ display: 'block', fontSize: index === 0 ? 20 : 15 }}>{['1st: ', '2nd: ', '3rd: '][index]}{prize}</span>)}</strong>
        </section>}

        <label className="join-premium-field"><div className="join-field-icon"><Users size={28} /></div><span><b>LEADER ID</b><input value={leaderId} onChange={(event) => { setLeaderId(event.target.value.toUpperCase()); setMessage(''); }} placeholder="M12345B" aria-label="Leader ID" required /></span><Info size={23} /></label>
        <label className="join-premium-field"><div className="join-field-icon"><Users size={28} /></div><span><b>CLAN OR TEAM ID</b><input value={groupId} onChange={(event) => { setGroupId(event.target.value.toUpperCase()); setMessage(''); }} placeholder="B123456M" aria-label="Clan or Team ID" required /></span><Info size={23} /></label>

        {lookingUp && <div className="join-premium-lookup"><Loader2 size={16} className="spin" /> Checking live Clan/Team details…</div>}
        {lookupMessage && <p className="join-premium-message error" role="alert">{lookupMessage}</p>}

        {preview && <section className="join-group-preview">
          <div className="join-preview-crest"><Crown size={46} fill="currentColor" /></div>
          <div className="join-preview-main"><strong>{preview.name}</strong><span>{preview.type === 'clan' ? 'Clan' : 'Team'} {preview.tag ? `Tag: ${preview.tag}` : ''}</span><small>{preview.id}</small></div>
          <div className="join-preview-stats"><span><Users size={21} /><b>{preview.members}</b><small>Members</small></span>{preview.level !== null && <span><Trophy size={21} /><b>Level {preview.level}</b><small>Rank</small></span>}</div>
          <Check className="join-preview-check" size={24} />
        </section>}

        {preview && fee > 0 && <p className={`join-premium-balance ${balanceIsEnough ? 'ok' : 'low'}`}>{balanceIsEnough ? `Wallet balance ${currency}${preview.walletBalance.toLocaleString()} — ready for entry` : `Wallet balance ${currency}${preview.walletBalance.toLocaleString()} is below the ${currency}${fee.toLocaleString()} entry fee`}</p>}
        {message && <p className={`join-premium-message ${success ? 'success' : 'error'}`} role="alert">{message}</p>}
        {tournamentFull && !loading && <div className="join-premium-full-banner" role="alert"><Trophy size={26} /> <div><strong>This tournament is full.</strong><span>New entries are closed, but if your clan or team already paid you can still re-enter.</span></div></div>}
        <button className="join-premium-enter" type="submit" disabled={submitting || lookingUp || !preview}>{submitting ? <><Loader2 size={26} className="spin" /> PROCESSING</> : <><Crown size={40} fill="currentColor" /> {requiredMates > 0 ? 'CONTINUE' : 'ENTER'}</>}</button>
      </form> : preview && <>
        <JoinMateIdsStep groupName={preview.name} groupType={preview.type} mateIds={mateIds} submitting={submitting} onChange={(index, value) => { setMateIds((current) => current.map((item, itemIndex) => itemIndex === index ? value : item)); setMessage(''); }} onBack={() => { setStep('details'); setMessage(''); }} onSubmit={submitMates} />
        {message && <p className={`join-premium-message ${success ? 'success' : 'error'}`} role="alert">{message}</p>}
      </>}

      <p className="join-premium-note"><span>▣</span> Entry fee is non-refundable once the tournament begins.</p>
      <TournamentRules />
      <div className="join-premium-badges"><span><Shield size={23} /> FAIR PLAY</span><i /><span><Swords size={23} /> SECURE</span><i /><span><Trophy size={23} /> COMPETE</span></div>
    </section>
    <nav className="join-premium-nav"><button onClick={onNavigateHome}>Home</button><button onClick={onOpenProfile}>Profile</button><button onClick={onOpenRewards}>Rewards</button><button onClick={onOpenLive}>Live</button></nav>
  </main>;
}
