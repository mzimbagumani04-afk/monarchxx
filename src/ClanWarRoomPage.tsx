import { useEffect, useState, type CSSProperties } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  HandCoins,
  Home,
  LogOut,
  Megaphone,
  Plus,
  Shield,
  Swords,
  ThumbsUp,
  Trophy,
  Users,
  Vote,
  WalletCards,
  X,
} from 'lucide-react';
import FriendInviteModal from '@/components/FriendInviteModal';
import { supabase } from '@/lib/supabase';
import StatusBar from '@/components/StatusBar';
import { battlefieldImage } from '@/lib/theme';
import {
  convertGroupContribution,
  loadGroupWalletCurrency,
  previewGroupContribution,
  distributeGroupWallet,
  getGroupVoteStatus,
  previewFairDistribution,
  setGroupEntryFee,
  voteAutoDistribution,
  type DistributionShare,
  type VoteStatus,
  type WalletContribution,
  type WalletDistribution,
} from '@/lib/wallet-helpers';
import { ensureLeaderCode, generateUniqueClanCode } from '@/lib/id-helpers';

type ClanMember = { id: string; username: string; role: string; is_online: boolean; last_seen: string | null; accent: string };
type ClanWar = { id: string; opponent: string; map_name: string; score_for: number; score_against: number; time_left: string; is_live: boolean; joined: boolean; accent: string };
type MyClan = { id: string; name: string; tag: string | null; description: string | null; clan_code: string | null; owner_id: string; entry_fee_amount: number; entry_fee_currency: 'ZAR' | 'USD'; entry_fee_posted_at: string | null };
type ClanWallet = { id: string; wallet_balance: number };
type ClanWarRoomPageProps = { onNavigateHome: () => void; onNavigateProfile: () => void; onOpenWallet: () => void; onOpenRewards: () => void };

function ClanWarRoomPage({ onNavigateHome, onNavigateProfile, onOpenWallet, onOpenRewards }: ClanWarRoomPageProps) {
  const [myClan, setMyClan] = useState<MyClan | null>(null);
  const [members, setMembers] = useState<ClanMember[]>([]);
  const [wars, setWars] = useState<ClanWar[]>([]);
  const [wallet, setWallet] = useState<ClanWallet | null>(null);
  const [contributions, setContributions] = useState<WalletContribution[]>([]);
  const [distributions, setDistributions] = useState<WalletDistribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [showCreateClan, setShowCreateClan] = useState(false);
  const [clanForm, setClanForm] = useState({ name: '', tag: '', description: '' });
  const [formBusy, setFormBusy] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [showContribute, setShowContribute] = useState(false);
  const [contributeAmount, setContributeAmount] = useState('');
  const [contributeReason, setContributeReason] = useState('Clan wallet contribution');
  const [personalBalance, setPersonalBalance] = useState(0);
  const [playerCurrency, setPlayerCurrency] = useState<'ZAR' | 'USD'>('ZAR');
  const [usdZarRate, setUsdZarRate] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState<'ZAR' | 'USD' | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [showDistribute, setShowDistribute] = useState(false);
  const [distributionPreview, setDistributionPreview] = useState<DistributionShare[]>([]);
  const [showDistHistory, setShowDistHistory] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [feeInput, setFeeInput] = useState('');
  const [feeCurrency, setFeeCurrency] = useState<'ZAR' | 'USD'>('ZAR');
  const [feeBusy, setFeeBusy] = useState(false);
  const [voteStatus, setVoteStatus] = useState<VoteStatus | null>(null);
  const [voteBusy, setVoteBusy] = useState(false);
  const [myVote, setMyVote] = useState<'yes' | 'no' | null>(null);

  const loadClan = async () => {
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user?.id;
    if (!userId) { setLoading(false); return; }
    setCurrentUserId(userId);
    const username = (session.data.session?.user.user_metadata?.display_name as string) ?? session.data.session?.user.email?.split('@')[0] ?? 'You';

    const profileCurrency = await supabase.from('player_profiles').select('currency, wallet_balance, wallet_balance_usd').eq('id', userId).maybeSingle();
    const selectedCurrency = profileCurrency.data?.currency === 'USD' ? 'USD' : 'ZAR';
    setPlayerCurrency(selectedCurrency);
    setPersonalBalance(Number(selectedCurrency === 'USD' ? profileCurrency.data?.wallet_balance_usd : profileCurrency.data?.wallet_balance ?? 0));
    const ownedClan = await supabase.from('community_clans').select('id, name, tag, description, clan_code, owner_id, entry_fee_amount, entry_fee_currency, entry_fee_posted_at').eq('owner_id', userId).maybeSingle();
    let clan = ownedClan.data as (MyClan & { owner_id?: string }) | null;
    if (!clan) {
      const membership = await supabase.from('clan_members').select('clan_id').eq('user_id', userId).maybeSingle();
      if (membership.data?.clan_id) {
        const memberClan = await supabase.from('community_clans').select('id, name, tag, description, clan_code, owner_id, entry_fee_amount, entry_fee_currency, entry_fee_posted_at').eq('id', membership.data.clan_id).maybeSingle();
        clan = memberClan.data as (MyClan & { owner_id?: string }) | null;
      }
    }
    setMyClan(clan ? { id: clan.id, name: clan.name, tag: clan.tag, description: clan.description, clan_code: clan.clan_code, owner_id: clan.owner_id ?? '', entry_fee_amount: Number(clan.entry_fee_amount ?? 0), entry_fee_currency: (clan.entry_fee_currency ?? 'ZAR') as 'ZAR' | 'USD', entry_fee_posted_at: clan.entry_fee_posted_at } : null);

    setWalletCurrency(clan ? await loadGroupWalletCurrency('clan', clan.id) : null);

    if (clan) {
      const [membersRes, warsRes, walletRes, contribRes, distRes] = await Promise.all([
        supabase.from('clan_members').select('*').eq('clan_id', clan.id).order('created_at', { ascending: true }),
        supabase.from('clan_wars').select('*').eq('clan_id', clan.id).order('created_at', { ascending: true }),
        supabase.from('community_clans').select('id, wallet_balance').eq('id', clan.id).maybeSingle(),
        supabase.from('clan_wallet_contributions').select('*').eq('clan_id', clan.id).order('created_at', { ascending: false }),
        supabase.from('wallet_distributions').select('*').eq('source_type', 'clan').eq('source_id', clan.id).order('created_at', { ascending: false }),
      ]);
      if (membersRes.data) setMembers(membersRes.data as ClanMember[]);
      if (warsRes.data) setWars(warsRes.data as ClanWar[]);
      if (walletRes.data) setWallet(walletRes.data as ClanWallet);
      else setWallet(null);
      if (contribRes.data) {
        const contributorIds = [...new Set((contribRes.data as Array<{ user_id: string }>).map((c) => c.user_id).filter(Boolean))];
        const { data: profilesData } = await supabase.from('player_profiles_public').select('id, username').in('id', contributorIds);
        const nameMap = new Map<string, string>((profilesData ?? []).map((p: { id: string; username: string }) => [p.id, p.username]));
        setContributions((contribRes.data as Array<{ id: string; user_id: string; amount: number; reason: string; created_at: string }>).map((item) => ({ id: item.id, contributor_name: item.user_id === userId ? username : (nameMap.get(item.user_id) ?? 'Clan member'), contributor_user_id: item.user_id, amount: Number(item.amount), created_at: item.created_at, reason: item.reason })));
      }
      if (distRes.data) setDistributions((distRes.data as Array<{ id: string; recipient_name: string; amount: number; created_at: string }>).map((item) => ({ ...item, share_type: 'contribution', share_percentage: 0 })));
      setFeeInput(clan.entry_fee_amount > 0 ? String(clan.entry_fee_amount) : '');
      setFeeCurrency((clan.entry_fee_currency ?? 'ZAR') as 'ZAR' | 'USD');
      const votesRes = await supabase.from('clan_vote_distribution').select('vote').eq('clan_id', clan.id).eq('user_id', userId).maybeSingle();
      setMyVote((votesRes.data as { vote: 'yes' | 'no' } | null)?.vote ?? null);
      const status = await getGroupVoteStatus('clan', clan.id);
      setVoteStatus(status);
    } else {
      setMembers([]); setWars([]); setWallet(null); setContributions([]); setDistributions([]);
    }
    setLoading(false);
  };

  useEffect(() => { void loadClan(); }, []);

  const showNoticeFor = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  const isLeader = myClan?.owner_id === currentUserId;

  const totalContributed = contributions.reduce((sum, c) => sum + Number(c.amount), 0);
  const walletBalance = wallet ? Number(wallet.wallet_balance) : 0;
  const entryFeeInWalletCurrency = myClan && myClan.entry_fee_amount > 0
    ? myClan.entry_fee_currency === walletCurrency
      ? myClan.entry_fee_amount
      : usdZarRate
        ? myClan.entry_fee_currency === 'USD' ? myClan.entry_fee_amount * usdZarRate : myClan.entry_fee_amount / usdZarRate
        : 0
    : 0;
  const contributionShareBase = entryFeeInWalletCurrency > 0 ? entryFeeInWalletCurrency : totalContributed;

  const getContributionPercent = (contributorUserId: string | null) => {
    if (contributionShareBase <= 0) return 0;
    const amount = contributions.filter((c) => c.contributor_user_id === contributorUserId).reduce((sum, c) => sum + Number(c.amount), 0);
    return Math.round((amount / contributionShareBase) * 100);
  };

  const submitContribution = async () => {
    if (!myClan) return;
    const amount = Number(contributeAmount);
    if (!Number.isFinite(amount) || amount <= 0) { showNoticeFor('Enter a valid amount.'); return; }

    setWalletBusy(true);
    if (!currentUserId || amount > personalBalance) { setWalletBusy(false); showNoticeFor('Please check your balance and amount.'); return; }
    if (!contributionPreview) { setWalletBusy(false); showNoticeFor('Exchange rate is still loading. Try again in a moment.'); return; }
    const result = await convertGroupContribution('clan', myClan.id, amount, contributeReason);
    if (!result.success) { setWalletBusy(false); showNoticeFor(result.error ?? 'Could not contribute.'); return; }
    await loadClan();
    setWalletBusy(false);
    setShowContribute(false);
    setContributeAmount('');
    const symbol = playerCurrency === 'USD' ? '$' : 'R';
    showNoticeFor(`${symbol}${amount.toLocaleString()} contributed to ${myClan.name}.`);
  };

  const previewDistribution = async () => {
    if (!myClan || walletBalance <= 0) { showNoticeFor('No funds to distribute.'); return; }
    setWalletBusy(true);
    const shares = await previewFairDistribution('clan', myClan.id, walletBalance);
    setWalletBusy(false);
    if (shares.length === 0) { showNoticeFor('No contributors or members to distribute to.'); return; }
    setDistributionPreview(shares);
    setShowDistribute(true);
  };

  const confirmDistribution = async () => {
    if (!myClan || !wallet || distributionPreview.length === 0) return;
    setWalletBusy(true);
    const result = await distributeGroupWallet('clan', myClan.id);
    if (!result.success) { setWalletBusy(false); showNoticeFor(result.error ?? 'Could not distribute.'); return; }
    await loadClan();
    setWalletBusy(false);
    setShowDistribute(false);
    setDistributionPreview([]);
    showNoticeFor(`Clan wallet distributed. R${result.distributed?.toLocaleString()} paid out, R${result.retained?.toLocaleString()} retained.`);
  };

  const postEntryFee = async () => {
    if (!myClan) return;
    const amount = Number(feeInput);
    if (!Number.isFinite(amount) || amount < 0) { showNoticeFor('Enter a valid amount.'); return; }
    setFeeBusy(true);
    const result = await setGroupEntryFee('clan', myClan.id, amount, feeCurrency);
    setFeeBusy(false);
    if (!result.success) { showNoticeFor(result.error ?? 'Could not post the entry fee.'); return; }
    await loadClan();
    const sym = feeCurrency === 'USD' ? '$' : 'R';
    showNoticeFor(`Entry fee set to ${sym}${amount.toLocaleString()}.`);
  };

  const submitVote = async (vote: 'yes' | 'no') => {
    if (!myClan) return;
    setVoteBusy(true);
    const result = await voteAutoDistribution('clan', myClan.id, vote);
    setVoteBusy(false);
    if (!result.success) { showNoticeFor(result.error ?? 'Could not register your vote.'); return; }
    setMyVote(vote);
    if (result.status) setVoteStatus(result.status);
    if (result.status?.distributed) {
      showNoticeFor('Vote threshold reached! Funds auto-distributed to contributors.');
      await loadClan();
    } else {
      showNoticeFor(`You voted ${vote === 'yes' ? 'Yes' : 'No'} for auto-distribution.`);
    }
  };

  const submitCreateClan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clanForm.name.trim()) { showNoticeFor('Please enter a clan name.'); return; }
    setFormBusy(true);
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user?.id;
    if (!userId) { showNoticeFor('Please sign in to create a clan.'); setFormBusy(false); return; }

    const clanCode = await generateUniqueClanCode();
    if (!clanCode) { showNoticeFor('Could not generate a unique Clan ID. Try again.'); setFormBusy(false); return; }
    const { data, error } = await supabase.from('community_clans').insert({
      name: clanForm.name.trim(), tag: clanForm.tag.trim() || null,
      description: clanForm.description.trim() || null, members: 1, is_live: true, accent: 'green', joined: true,
      owner_id: userId, clan_code: clanCode,
    }).select().maybeSingle();
    setFormBusy(false);
    if (error) {
      if (error.code === '23505') showNoticeFor('You already own a clan. You can only create one.');
      else showNoticeFor('Could not create your clan. Try again.');
      return;
    }
    if (!data) { showNoticeFor('Could not create your clan. Try again.'); return; }

    await ensureLeaderCode(userId);
    const newClan = data as MyClan;
    setMyClan(newClan);
    setClanForm({ name: '', tag: '', description: '' });
    setShowCreateClan(false);
    showNoticeFor(`Clan "${newClan.name}" created. You are the leader.`);
    void loadClan();
  };

  const joinBattle = async (war: ClanWar) => {
    const { error } = await supabase.from('clan_wars').update({ joined: true }).eq('id', war.id);
    if (error) showNoticeFor('Could not join this battle. Please try again.');
    else {
      setWars((current) => current.map((item) => item.id === war.id ? { ...item, joined: true } : item));
      showNoticeFor(`You joined the war against ${war.opponent}.`);
    }
  };

  const leaveClan = async () => {
    if (!myClan) return;
    setLeaveBusy(true);
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user?.id;
    if (!userId) { showNoticeFor('Could not verify your session.'); setLeaveBusy(false); return; }

    const { error } = await supabase.from('community_clans').delete().eq('id', myClan.id).eq('owner_id', userId);
    setLeaveBusy(false);
    if (error) { showNoticeFor('Could not leave the clan. Please try again.'); return; }

    setMyClan(null); setMembers([]); setWars([]); setWallet(null); setContributions([]); setDistributions([]);
    setShowLeaveConfirm(false);
    showNoticeFor(`You disbanded "${myClan.name}". The clan and all its data have been removed.`);
  };

  useEffect(() => { void import('@/admin/currency').then(({ loadLiveUsdRate }) => loadLiveUsdRate().then(setUsdZarRate)); }, []);

  const style = { backgroundImage: `url(${battlefieldImage})` } as CSSProperties;
  const feeSym = playerCurrency === 'USD' ? '$' : 'R';
  const baseSym = walletCurrency === 'USD' ? '$' : 'R';
  const contributionPreview = walletCurrency && Number(contributeAmount) > 0 && (usdZarRate || playerCurrency === walletCurrency) ? previewGroupContribution(Number(contributeAmount), playerCurrency, walletCurrency, usdZarRate ?? 1) : null;
  const displayFee = myClan && myClan.entry_fee_amount > 0 ? (playerCurrency === myClan.entry_fee_currency ? myClan.entry_fee_amount : usdZarRate ? (myClan.entry_fee_currency === 'USD' ? Math.round(myClan.entry_fee_amount * usdZarRate) : Math.round(myClan.entry_fee_amount / usdZarRate)) : null) : null;

  if (loading) return <main className="clan-stage" style={style}>
    <div className="clan-overlay" />
    <div className="clan-shell">
      <div className="clan-loading">Loading War Room…</div>
    </div>
  </main>;

  if (!myClan) return <main className="clan-stage" style={style}>
    <div className="clan-overlay" />
    <div className="clan-shell">
      <StatusBar className="clan-status" onNavigateProfile={onNavigateProfile} batteryClassName="clan-battery" />
      <section className="clan-banner"><div className="clan-crest"><Crown size={31} /><b>MG</b></div><div className="clan-banner-copy"><strong>My Clan</strong><small>Clan War Room</small></div></section>
      <div className="clan-content">
        <div className="clan-empty-state">
          <Shield size={48} />
          <h2>No Clan Yet</h2>
          <p>You haven&apos;t created a clan. Create one to start recruiting members and waging war against rival clans.</p>
          <button className="clan-create-btn" onClick={() => setShowCreateClan(true)}><Plus size={20} /> Create Clan</button>
        </div>
      </div>
      <nav className="clan-bottom-nav" aria-label="Main navigation"><button onClick={onNavigateHome}><Home size={25} /><span>Home</span></button><button className="active"><Swords size={25} /><span>War Room</span></button><button onClick={onOpenRewards}><ShieldMark /><span>Rewards</span></button><button onClick={onOpenWallet}><WalletCards size={25} /><span>Wallet</span></button><button onClick={onNavigateProfile}><Users size={25} /><span>Profile</span></button></nav>
    </div>

    {showCreateClan && <div className="community-modal-backdrop" onClick={() => setShowCreateClan(false)}><div className="community-modal" onClick={(e) => e.stopPropagation()}>
      <button className="community-modal-close" onClick={() => setShowCreateClan(false)}><X size={18} /></button>
      <div className="community-modal-icon"><Shield size={22} /></div>
      <h2>Create Your Clan</h2>
      <p className="community-modal-copy">Form a new clan, become its leader, and rally your squad. You can only own one clan at a time.</p>
      <form onSubmit={submitCreateClan}>
        <label>Clan name<input value={clanForm.name} onChange={(e) => setClanForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Shadow Reapers" required maxLength={30} /></label>
        <label>Clan tag<input value={clanForm.tag} onChange={(e) => setClanForm((f) => ({ ...f, tag: e.target.value }))} placeholder="e.g. SR" maxLength={6} /></label>
        <label>Description<textarea value={clanForm.description} onChange={(e) => setClanForm((f) => ({ ...f, description: e.target.value }))} placeholder="What is your clan about?" rows={3} maxLength={200} /></label>
        <div className="community-modal-actions"><button type="button" onClick={() => setShowCreateClan(false)}>Cancel</button><button type="submit" className="gold" disabled={formBusy}><Plus size={15} /> {formBusy ? 'Creating…' : 'Create Clan'}</button></div>
      </form>
    </div></div>}

    {notice && <div className="clan-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
  </main>;

  const clanTag = myClan.tag ? `[${myClan.tag}]` : '';

  return <main className="clan-stage" style={style}>
    <div className="clan-overlay" />
    <div className="clan-shell">
      <StatusBar className="clan-status" onNavigateProfile={onNavigateProfile} batteryClassName="clan-battery" />
      <section className="clan-banner"><div className="clan-crest"><Crown size={31} /><b>{myClan.tag || myClan.name.slice(0, 2).toUpperCase()}</b></div><div className="clan-banner-copy"><strong>{myClan.name} {clanTag}</strong><small>Clan War Room</small></div><div className="clan-id-badge" title="Your Clan ID — share this to enter tournaments"><span>CLAN ID</span><code>{myClan.clan_code ?? '—'}</code><button className="clan-id-copy" onClick={() => { if (myClan.clan_code) { void navigator.clipboard.writeText(myClan.clan_code); showNoticeFor('Clan ID copied. Use it to enter tournaments.'); } }} aria-label="Copy Clan ID">Copy</button></div><div className="clan-avatar"><Swords size={27} /><i /></div></section>
      <div className="clan-content">
        <section className="clan-stats"><Stat label="Wins" value={String(wars.filter((w) => w.is_live && w.score_for > w.score_against).length)} detail="This Season" icon={Trophy} className="cyan-stat" /><Stat label="Active Wars" value={String(wars.filter((w) => w.is_live).length)} detail="Live Now" icon={Swords} className="purple-stat" /><Stat label="Members" value={String(members.length)} detail="In Clan" icon={Crown} className="gold-stat" /></section>

        <section className="group-fee-section">
          <div className="group-fee-header"><Megaphone size={20} /><h3>Entry Fee</h3></div>
          {isLeader ? (
            <div className="group-fee-leader-bar">
              <span className="group-fee-label">Set the required entry fee for your clan:</span>
              <div className="group-fee-input-row">
                <select className="group-fee-currency" value={feeCurrency} onChange={(e) => setFeeCurrency(e.target.value as 'ZAR' | 'USD')}><option value="ZAR">R</option><option value="USD">$</option></select>
                <input type="number" min="0" className="group-fee-input" value={feeInput} onChange={(e) => setFeeInput(e.target.value)} placeholder="e.g. 500" />
                <button className="group-fee-post-btn" disabled={feeBusy} onClick={() => void postEntryFee()}><Megaphone size={15} /> {feeBusy ? 'Posting…' : 'Post / Display'}</button>
              </div>
              {myClan.entry_fee_posted_at && <small className="group-fee-posted-at">Last posted: {new Date(myClan.entry_fee_posted_at).toLocaleDateString()}</small>}
            </div>
          ) : (
            <div className="group-fee-display">
              {myClan.entry_fee_amount > 0 ? (
                <>
                  <span className="group-fee-amount">{displayFee === null ? 'Loading…' : `${feeSym}${displayFee.toLocaleString()}`}</span>
                  <small className="group-fee-note">Required entry fee set by the clan leader</small>
                </>
              ) : (
                <small className="group-fee-note">No entry fee has been set yet.</small>
              )}
            </div>
          )}
        </section>

        <section className="group-wallet-section">
          <div className="group-wallet-header"><h2><WalletCards size={24} /> Clan Wallet</h2><span className="group-wallet-info" title="Contributions are deducted from your personal wallet.">i</span></div>
          <div className="group-wallet-balance-card"><div><span>Balance</span><strong><i>{baseSym}</i>{walletBalance.toLocaleString()}</strong></div></div>
          <div className="group-wallet-actions">
            <button className="group-wallet-contribute-btn" onClick={() => { setContributeAmount(''); setContributeReason('Clan wallet contribution'); setShowContribute(true); }}><HandCoins size={18} /> Contribute</button>
            {isLeader && <button className="group-wallet-distribute-btn" onClick={previewDistribution} disabled={walletBalance <= 0 || walletBusy}><Swords size={18} /> Distribute</button>}
          </div>

          <div className="group-wallet-contributions">
            <h3>Contributions</h3>
            {contributions.length === 0 ? <div className="group-wallet-empty"><WalletCards size={24} /><p>No contributions yet. Contribute to the clan wallet to get started.</p></div>
            : contributions.map((c) => <div className="group-wallet-contribution-row" key={c.id}><div className="group-wallet-contrib-avatar"><Shield size={18} /></div><div><strong>{c.contributor_name}</strong><small>{baseSym}{Number(c.amount).toLocaleString()} • {getContributionPercent(c.contributor_user_id)}% share</small></div></div>)}
          </div>

          <div className="group-wallet-distributions">
            <div className="group-wallet-dist-header"><h3>Distribution History</h3>{distributions.length > 3 && <button onClick={() => setShowDistHistory((v) => !v)}>{showDistHistory ? 'Show recent' : 'Show all'} <ChevronRight size={14} /></button>}</div>
            {distributions.length === 0 ? <div className="group-wallet-empty"><Trophy size={24} /><p>No distributions yet.</p></div>
            : (showDistHistory ? distributions : distributions.slice(0, 3)).map((d) => <div className={`group-wallet-dist-row ${d.share_type}`} key={d.id}><div><strong>{d.recipient_name}</strong><small>{d.share_type === 'entitlement' ? "Player's Entitlement" : 'Contribution Share'} • {Number(d.share_percentage)}%</small></div><b>+{baseSym}{Number(d.amount).toLocaleString()}</b></div>)}
          </div>
        </section>

        <section className="group-vote-section">
          <div className="group-vote-header"><Vote size={20} /><h3>Auto-Distribution Vote</h3>{voteStatus && <span className={`group-vote-status-badge ${voteStatus.threshold_reached ? 'active' : 'inactive'}`}>{voteStatus.threshold_reached ? 'Active' : 'Inactive'}</span>}</div>
          <p className="group-vote-desc">If the leader is unavailable, members can vote to auto-distribute the clan wallet. Funds go to contributors by their contribution percentage. Requires 60%+ yes votes to activate.</p>
          {voteStatus && (
            <div className="group-vote-progress-wrap">
              <div className="group-vote-progress-bar"><i style={{ width: `${Math.min(100, voteStatus.yes_percentage)}%` }} /></div>
              <div className="group-vote-stats">
                <span className="group-vote-yes"><ThumbsUp size={14} /> {voteStatus.yes_votes} Yes</span>
                <span className="group-vote-pct">{voteStatus.yes_percentage}% of {voteStatus.total_members} members</span>
                <span className="group-vote-no">{voteStatus.no_votes} No</span>
              </div>
              {voteStatus.threshold_reached && <div className="group-vote-threshold">60% threshold reached — auto-distribution activated!</div>}
            </div>
          )}
          <div className="group-vote-actions">
            <button className="group-vote-yes-btn" disabled={voteBusy || myVote === 'yes'} onClick={() => void submitVote('yes')}><ThumbsUp size={16} /> {myVote === 'yes' ? 'Voted Yes' : 'Vote Yes'}</button>
            <button className="group-vote-no-btn" disabled={voteBusy || myVote === 'no'} onClick={() => void submitVote('no')}><X size={16} /> {myVote === 'no' ? 'Voted No' : 'Vote No'}</button>
          </div>
          {myVote && <p className="group-vote-your-vote">Your vote: <b>{myVote === 'yes' ? 'Yes' : 'No'}</b></p>}
        </section>

        <section className="clan-members-section"><div className="clan-section-heading"><h2>Members <span>• {members.filter((m) => m.is_online).length} Online</span></h2><button onClick={() => setShowInvite(true)}><Users size={16} /> Invite Member <Plus size={17} /></button></div><div className="member-list">{members.length === 0 ? <div className="clan-empty"><Users size={28} /><p>No members yet. Invite your squad to join the clan.</p></div> : members.map((member) => <article className="member-row" key={member.id}><div className={`member-avatar ${member.accent}`}><ShieldMark /></div><div className="member-copy"><strong>{member.username}</strong><span className={`member-role ${member.accent}`}>{member.role}</span>{member.last_seen && <small>{member.last_seen}</small>}</div><i className={member.is_online ? 'online-dot' : 'offline-dot'} /></article>)}</div></section>
        <section className="clan-wars-section"><div className="clan-section-heading wars-heading"><h2>Clan Wars</h2><button onClick={() => showNoticeFor('Showing all active clan wars.')} >View All <ChevronRight size={18} /></button></div><div className="war-list">{wars.length === 0 ? <div className="clan-empty"><Swords size={28} /><p>No active clan wars. Start one below to challenge a rival clan.</p></div> : wars.map((war) => <article className={`war-card ${war.accent}`} key={war.id}><div className="war-icon"><Swords size={31} /></div><div className="war-copy"><strong>War vs {war.opponent}</strong><span>◉ Map: {war.map_name}</span><small>Score: {war.score_for} - {war.score_against}</small><div className="war-progress"><i style={{ width: `${Math.min(100, (war.score_for / Math.max(1, war.score_for + war.score_against)) * 100)}%` }} /></div><em>Time left: {war.time_left}</em></div><b className="war-live">LIVE • NOW</b><button className="join-battle" onClick={() => void joinBattle(war)}>{war.joined ? 'JOINED' : 'Join Battle'} <ChevronRight size={18} /></button></article>)}</div></section>
        <button className="leave-clan-btn" onClick={() => setShowLeaveConfirm(true)}><LogOut size={22} /> Leave Clan</button>
      </div>
      <nav className="clan-bottom-nav" aria-label="Main navigation"><button onClick={onNavigateHome}><Home size={25} /><span>Home</span></button><button className="active"><Swords size={25} /><span>War Room</span></button><button onClick={onOpenRewards}><ShieldMark /><span>Rewards</span></button><button onClick={onOpenWallet}><WalletCards size={25} /><span>Wallet</span></button><button onClick={onNavigateProfile}><Users size={25} /><span>Profile</span></button></nav>
    </div>

    {showContribute && <div className="community-modal-backdrop" onClick={() => setShowContribute(false)}><div className="community-modal" onClick={(e) => e.stopPropagation()}>
      <button className="community-modal-close" onClick={() => setShowContribute(false)}><X size={18} /></button>
      <div className="community-modal-icon"><HandCoins size={22} /></div>
      <h2>Contribute to Clan Wallet</h2>
      <p className="community-modal-copy">Your Wallet: {feeSym}{personalBalance.toLocaleString()} ({playerCurrency})</p>
      <div className="wallet-quick-amounts">{[10, 50, 100, 200].map((amount) => <button type="button" key={amount} onClick={() => setContributeAmount(String(amount))}>{feeSym}{amount}</button>)}</div>
      <label>Amount ({playerCurrency})<input type="number" min="1" max={personalBalance} value={contributeAmount} onChange={(e) => setContributeAmount(e.target.value)} placeholder="Enter amount" autoFocus /></label>
      {contributionPreview && <div className="group-contribution-preview">
        <div><span>You pay</span><b>{feeSym}{Number(contributeAmount).toLocaleString()}</b></div>
        {contributionPreview.rate !== 1 && <div><span>Live rate</span><b>R{contributionPreview.rate.toFixed(2)} per 1 USD</b></div>}
        <div><span>Converted</span><b>{baseSym}{contributionPreview.grossAmount.toLocaleString()}</b></div>
        <div><span>Admin fee (2.5%)</span><b>{baseSym}{contributionPreview.adminFee.toLocaleString()}</b></div>
        <div className="total"><span>Clan wallet receives</span><b>{baseSym}{contributionPreview.netAmount.toLocaleString()}</b></div>
      </div>}
      <label>Reason<input value={contributeReason} onChange={(e) => setContributeReason(e.target.value)} maxLength={80} /></label>
      <div className="community-modal-actions"><button type="button" onClick={() => setShowContribute(false)}>Cancel</button><button type="button" className="gold" disabled={walletBusy || !contributionPreview} onClick={() => void submitContribution()}><HandCoins size={15} /> {walletBusy ? 'Processing…' : 'Pay Now'}</button></div>
    </div></div>}

    {showDistribute && <div className="community-modal-backdrop" onClick={() => setShowDistribute(false)}><div className="community-modal" onClick={(e) => e.stopPropagation()}>
      <button className="community-modal-close" onClick={() => setShowDistribute(false)}><X size={18} /></button>
      <div className="community-modal-icon"><Swords size={22} /></div>
      <h2>Distribute Clan Wallet</h2>
      <p className="community-modal-copy">{baseSym}{walletBalance.toLocaleString()} total. The full balance is split by contribution percentage among contributing members.</p>
      <div className="group-wallet-dist-preview">
        {distributionPreview.map((s, i) => <div className={`group-wallet-dist-row ${s.share_type}`} key={i}><div><strong>{s.name}</strong><small>{s.share_type === 'entitlement' ? "Non-Contributor Share" : 'Contribution'} • {s.percentage}%</small></div><b>+{baseSym}{s.amount.toLocaleString()}</b></div>)}
      </div>
      <div className="community-modal-actions"><button type="button" onClick={() => setShowDistribute(false)}>Cancel</button><button type="button" className="gold" disabled={walletBusy} onClick={() => void confirmDistribution()}><Swords size={15} /> {walletBusy ? 'Distributing…' : 'Confirm Distribution'}</button></div>
    </div></div>}

    {showLeaveConfirm && <div className="community-modal-backdrop" onClick={() => setShowLeaveConfirm(false)}><div className="community-modal" onClick={(e) => e.stopPropagation()}>
      <button className="community-modal-close" onClick={() => setShowLeaveConfirm(false)}><X size={18} /></button>
      <div className="community-modal-icon"><LogOut size={22} /></div>
      <h2>Leave &quot;{myClan.name}&quot;?</h2>
      <p className="community-modal-copy">As the clan leader, leaving will disband the clan permanently. All members and active wars will be removed. This cannot be undone.</p>
      <div className="community-modal-actions"><button type="button" onClick={() => setShowLeaveConfirm(false)}>Cancel</button><button type="button" className="danger" disabled={leaveBusy} onClick={() => void leaveClan()}><LogOut size={15} /> {leaveBusy ? 'Leaving…' : 'Leave & Disband'}</button></div>
    </div></div>}

    {myClan && <FriendInviteModal groupType="clan" groupId={myClan.id} groupName={myClan.name} open={showInvite} onClose={() => setShowInvite(false)} onNotice={showNoticeFor} />}
    {notice && <div className="clan-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
  </main>;
}

function Stat({ label, value, detail, icon: Icon, className }: { label: string; value: string; detail: string; icon: typeof Trophy; className: string }) {
  return <article className={`clan-stat ${className}`}><Icon size={27} /><strong>{label}</strong><b>{value}</b><small>{detail}</small></article>;
}
function ShieldMark() { return <span className="shield-mark"><Crown size={18} /></span>; }

export default ClanWarRoomPage;
