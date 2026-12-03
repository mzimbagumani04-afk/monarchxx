import { useEffect, useState, type CSSProperties } from 'react';
import { ChevronLeft, Crown, Gift, Trophy, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { CurrencyCode, formatDualCurrency, loadLiveUsdRate, loadPlayerCurrency } from '@/admin/currency';
import StatusBar from '@/components/StatusBar';
import { battlefieldImage } from '@/lib/theme';

type Reward = { id: string; title: string; description: string; coins_needed: number; image_url: string | null; accent: string };
type PrizePool = { amount: number; currency: string; countdown_text: string; players_joined: number };
type RewardsPageProps = { onNavigateHome: () => void; onNavigateProfile: () => void; onOpenWallet: () => void };

const iconForAccent = (accent: string) => {
  if (accent === 'purple') return Crown;
  if (accent === 'cyan') return Users;
  return Trophy;
};

function RewardsPage({ onNavigateHome, onNavigateProfile }: RewardsPageProps) {
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [prizePool, setPrizePool] = useState<PrizePool | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [playerCurrency, setPlayerCurrency] = useState<CurrencyCode>('ZAR');
  const [claimedIds, setClaimedIds] = useState<string[]>([]);
  const [claiming, setClaiming] = useState(false);

  const showNoticeFor = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  useEffect(() => {
    const load = async () => {
      const session = await supabase.auth.getSession();
      const userId = session.data.session?.user?.id;
      const [rewardsRes, prizeRes, liveUsdRate, currency, claimsRes] = await Promise.all([
        supabase.from('rewards').select('*').order('created_at', { ascending: true }),
        supabase.from('homepage_prize_pool').select('*').eq('id', 'global').maybeSingle(),
        loadLiveUsdRate(),
        loadPlayerCurrency(),
        userId ? supabase.from('reward_claims').select('reward_id').eq('user_id', userId) : Promise.resolve({ data: [] }),
      ]);
      setUsdRate(liveUsdRate);
      setPlayerCurrency(currency);
      if (rewardsRes.data) setRewards(rewardsRes.data as Reward[]);
      if (prizeRes.data) setPrizePool(prizeRes.data as PrizePool);
      setClaimedIds(((claimsRes.data ?? []) as Array<{ reward_id: string }>).map((c) => c.reward_id));
      setLoading(false);
    };
    void load();
  }, []);

  const handleRewardAction = async (reward: Reward) => {
    if (claimedIds.includes(reward.id)) { showNoticeFor('You have already claimed this reward.'); return; }
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user?.id;
    if (!userId) { showNoticeFor('Please sign in to claim rewards.'); return; }
    if (reward.coins_needed > 0) {
      const { data: profile } = await supabase.from('player_profiles').select('earnings').eq('id', userId).maybeSingle();
      const playerEarnings = Number(profile?.earnings ?? 0);
      if (playerEarnings < reward.coins_needed) { showNoticeFor(`You need ${reward.coins_needed} coins to claim this reward. You have ${playerEarnings}.`); return; }
    }
    setClaiming(true);
    const { error } = await supabase.from('reward_claims').insert({ reward_id: reward.id, user_id: userId });
    setClaiming(false);
    if (error) {
      if (error.code === '23505') { setClaimedIds((prev) => [...prev, reward.id]); showNoticeFor('You have already claimed this reward.'); return; }
      showNoticeFor('Could not claim this reward. Please try again.'); return;
    }
    if (reward.coins_needed === 0) {
      const { error: creditError } = await supabase.rpc('credit_player_wallet', { p_user_id: userId, p_amount: 50, p_currency: 'ZAR', p_reason: 'Welcome bonus reward' });
      if (creditError) showNoticeFor('Reward claimed, but the wallet credit is pending.');
      else showNoticeFor(`"${reward.title}" claimed! R50 has been added to your wallet.`);
    } else {
      showNoticeFor(`"${reward.title}" claimed! Your request is being processed.`);
    }
    setClaimedIds((prev) => [...prev, reward.id]);
  };

  const style = { backgroundImage: `url(${battlefieldImage})` } as CSSProperties;
  const poolAmount = prizePool ? Number(prizePool.amount) : 0;
  const poolCountdown = prizePool?.countdown_text ?? '';
  const poolPlayers = prizePool?.players_joined ?? 0;
  const seasonProgress = 0;

  return <main className="rewards-stage" style={style}><div className="rewards-overlay" /><div className="rewards-shell">
    <StatusBar className="rewards-status" onNavigateProfile={onNavigateProfile} />
    <section className="rewards-brand"><button onClick={onNavigateHome} aria-label="Back to home"><ChevronLeft size={20} /></button><div className="rewards-logo"><Crown size={29} /><b>MG</b></div><strong>Monarch Gaming</strong></section>
    <div className="rewards-content">
      <h1><Gift size={29} /> Rewards <span>•</span> Prize Vault</h1>
      <section className="rewards-hero"><Trophy size={45} /><div><small>WEEKLY PRIZE POOL</small><strong>{formatDualCurrency(poolAmount, usdRate)}</strong><span>{poolCountdown || 'No active prize pool'}</span></div></section>
      <h2>Available Rewards</h2>
      <div className="reward-grid">
        {loading ? <div className="rewards-loading">Loading rewards…</div> :
         rewards.length === 0 ? <div className="rewards-empty"><Gift size={28} /><p>No rewards available yet. Earn rewards by competing in tournaments and events.</p></div> :
         rewards.map((reward) => {
           const Icon = iconForAccent(reward.accent);
           const isClaimed = claimedIds.includes(reward.id);
           const actionLabel = isClaimed ? 'Claimed' : reward.coins_needed > 0 ? `Claim (${reward.coins_needed} coins)` : 'Claim reward';
           return <button key={reward.id} data-btn-key="rewards:claim" onClick={() => void handleRewardAction(reward)} disabled={isClaimed || claiming} className={isClaimed ? 'reward-claimed' : ''}>
             <span className={`reward-icon ${reward.accent}`}><Icon size={25} /></span>
             <b>{reward.title}</b>
             <small>{reward.description || 'Reward earned'}</small>
             <em>{actionLabel}</em>
           </button>;
         })}
      </div>
      <section className="reward-progress">
        <div><span>Season progress</span><b>{seasonProgress}%</b></div>
        <i><b style={{ width: `${seasonProgress}%` }} /></i>
        <small>{seasonProgress > 0 ? 'Keep playing to unlock the next reward' : 'Season progress will appear here once data is available'}</small>
      </section>
    </div>
    <div className="page-back-footer"><button className="page-back-btn" onClick={onNavigateHome}><ChevronLeft size={18} /> Back to Home</button></div>
  </div>
  {notice && <div className="rewards-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close"><X size={15} /></button></div>}
  </main>;
}

export default RewardsPage;
