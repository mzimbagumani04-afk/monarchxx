import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Crown, Gift, Home, Loader2, Medal, Trophy, UserRound, Users, WalletCards } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { loadLiveUsdRate } from '@/admin/currency';
import TournamentRules from '@/components/TournamentRules';
import './solo-entry.css';

type Props = {
  tournamentId: string;
  tournamentName: string;
  onJoined: () => void;
  onNavigateHome: () => void;
  onNavigateProfile: () => void;
  onOpenWallet: () => void;
  onOpenRewards: () => void;
};

type Tournament = { entry_fee: number; prize_currency: string; entries_closed: boolean; image_url?: string; is_free?: boolean; custom_prizes?: string };
type WalletCurrency = 'ZAR' | 'USD';

const playerIdPattern = /^CM\d{5}MC$/i;
const symbol = (currency: WalletCurrency) => currency === 'USD' ? '$' : 'R';

function formatDualCurrency(zarAmount: number, usdRate: number | null): string {
  const rate = usdRate ?? 16.65;
  const usd = Math.round((zarAmount / rate) * 100) / 100;
  return `R${zarAmount.toLocaleString()} / $${usd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
}

export default function SoloTournamentEntryPage({ tournamentId, tournamentName, onJoined, onNavigateHome, onNavigateProfile, onOpenWallet, onOpenRewards }: Props) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [playerId, setPlayerId] = useState('');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState<WalletCurrency>('ZAR');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [usdRate, setUsdRate] = useState<number | null>(null);

  useEffect(() => {
    const load = async () => {
      const session = await supabase.auth.getSession();
      const userId = session.data.session?.user.id;
      const [tournamentResult, profileResult, rate] = await Promise.all([
        supabase.from('homepage_tournaments').select('entry_fee, prize_currency, entries_closed, image_url, is_free, custom_prizes').eq('id', tournamentId).maybeSingle(),
        userId ? supabase.from('player_profiles').select('player_id, wallet_balance, wallet_balance_usd, currency').eq('id', userId).maybeSingle() : Promise.resolve({ data: null, error: null }),
        loadLiveUsdRate(),
      ]);
      setUsdRate(rate);
      if (tournamentResult.data) setTournament(tournamentResult.data as Tournament);
      if (profileResult.data) {
        const profile = profileResult.data as { player_id: string; wallet_balance: number; wallet_balance_usd: number; currency: string };
        setPlayerId(profile.player_id);
        const currency: WalletCurrency = profile.currency === 'USD' ? 'USD' : 'ZAR';
        setWalletCurrency(currency);
        setWalletBalance(Number(currency === 'USD' ? profile.wallet_balance_usd : profile.wallet_balance));
      }
      setLoading(false);
    };
    void load();
  }, [tournamentId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    const normalized = playerId.trim().toUpperCase();
    if (!playerIdPattern.test(normalized)) {
      setMessage('Enter your valid Player ID in the CM#####MC format.');
      return;
    }
    setSubmitting(true);
    const result = await supabase.rpc('enter_solo_tournament', { p_tournament_id: tournamentId, p_player_id: normalized });
    setSubmitting(false);
    if (result.error) {
      setMessage('The tournament entry could not be completed. Please try again.');
      return;
    }
    const data = result.data as { success?: boolean; message?: string } | null;
    if (!data?.success) {
      setMessage(data?.message ?? 'The tournament entry could not be completed.');
      return;
    }
    setSuccess(true);
    setMessage(data.message ?? 'Entry confirmed.');
    window.setTimeout(onJoined, 1000);
  };

  const fee = Number(tournament?.entry_fee ?? 0);
  const isFree = Boolean(tournament?.is_free) || fee === 0;
  const customPrizes = (tournament?.custom_prizes ?? '').split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 3);
  const currency = symbol(walletCurrency);
  const balanceIsEnough = walletBalance !== null && walletBalance >= fee;
  const tournamentFull = Boolean(tournament?.entries_closed);

  return <main className="solo-entry-stage">
    <header className="solo-entry-header"><button onClick={onNavigateHome} aria-label="Back to home"><ArrowLeft size={26} /></button><span aria-hidden="true" /></header>
    <section className="solo-entry-content">
      <div className="solo-entry-hero"><Crown size={88} fill="currentColor" /><strong>MONARCH GAMING</strong><h1>Compete. Conquer. Claim Victory.</h1><span>SOLO TOURNAMENT</span></div>
      <p className="solo-entry-tournament">{tournamentName}</p>
      {tournament?.image_url && <img className="solo-entry-cover" src={tournament.image_url} alt={`${tournamentName} artwork`} />}
      <form onSubmit={submit} className="solo-entry-form">
        <section className="solo-entry-card"><Trophy size={42} /><div><span>ENTRY FEE <small>(SET BY ADMIN)</small></span><strong>{loading ? '—' : fee > 0 ? formatDualCurrency(fee, usdRate) : 'FREE'}</strong></div></section>
        {isFree && customPrizes.length > 0 && <section className="solo-entry-card"><Trophy size={42} /><div><span>PRIZES <small>(CUSTOM PRIZES)</small></span><strong>{customPrizes.map((prize, index) => <span key={`${prize}-${index}`} style={{ display: 'block', fontSize: index === 0 ? 18 : 14 }}>{['1st: ', '2nd: ', '3rd: '][index]}{prize}</span>)}</strong></div></section>}
        <label className="solo-entry-field"><UserRound size={30} /><span><b>PLAYER ID</b><input value={playerId} onChange={(event) => { setPlayerId(event.target.value.toUpperCase()); setMessage(''); }} placeholder="CM12345MC" aria-label="Player ID" required /></span></label>
        {walletBalance !== null && fee > 0 && <p className={`solo-entry-balance ${balanceIsEnough ? 'ok' : 'low'}`}>{balanceIsEnough ? `Wallet balance ${currency}${walletBalance.toLocaleString()} — ready for entry` : `Wallet balance ${currency}${walletBalance.toLocaleString()} is below the ${currency}${fee.toLocaleString()} entry fee`}</p>}
        {message && <p className={`solo-entry-message ${success ? 'success' : 'error'}`} role="alert">{message}</p>}
        {tournamentFull && !loading && <p className="solo-entry-message error" role="alert">This tournament is full. New entries are closed, but if you already paid you can still re-enter.</p>}
        <button type="submit" className="solo-entry-submit" disabled={loading || submitting}>{submitting ? <><Loader2 size={25} className="spin" /> PROCESSING</> : <><Crown size={33} fill="currentColor" /> ENTER</>}</button>
      </form>
      <p className="solo-entry-footer">Entry fee is non-refundable <b>•</b> FAIR PLAY <b>•</b> SECURE <b>•</b> COMPETE</p>
      <TournamentRules />
    </section>
    <nav className="solo-entry-bottom-nav"><button onClick={onNavigateHome}><Home size={24} /><span>Home</span></button><button className="active"><Medal size={24} /><span>Tournaments</span></button><button onClick={onOpenRewards}><Gift size={24} /><span>Rewards</span></button><button onClick={onOpenWallet}><WalletCards size={24} /><span>Wallet</span></button><button onClick={onNavigateProfile}><UserRound size={24} /><span>Profile</span></button></nav>
  </main>;
}
