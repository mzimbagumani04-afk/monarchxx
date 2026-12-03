import { useEffect, useState, type CSSProperties } from 'react';
import { ChevronLeft, Crown, Crosshair, Gift, HandCoins, Home, LogOut, Medal, Megaphone, Plus, Settings, Shield, Swords, ThumbsUp, Trophy, UserRound, Users, Vote, WalletCards, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import StatusBar from '@/components/StatusBar';
import { battlefieldImage } from '@/lib/theme';
import { convertGroupContribution, distributeGroupWallet, getGroupVoteStatus, loadGroupWalletCurrency, previewGroupContribution, previewFairDistribution, setGroupEntryFee, voteAutoDistribution, type DistributionShare, type VoteStatus, type WalletContribution, type WalletDistribution } from '@/lib/wallet-helpers';
import { ensureLeaderCode, generateUniqueTeamCode } from '@/lib/id-helpers';
import { loadLiveUsdRate } from '@/admin/currency';
import FriendInviteModal from '@/components/FriendInviteModal';

type TeamMember = { id: string; username: string; role: string; is_online: boolean; is_live: boolean; kd: number; accent: string };
type PlayerProfile = { id: string; username: string; level: number; tier: string; bio: string; matches: number; wins: number; kd_ratio: number; earnings: number; avatar_url: string | null };
type MyTeam = { id: string; name: string; game_focus: string; captain: string; members: number; team_code: string | null; owner_id: string; entry_fee_amount: number; entry_fee_currency: 'ZAR' | 'USD'; entry_fee_posted_at: string | null };
type TeamWallet = { id: string; wallet_balance: number };
type MyTeamPageProps = { onNavigateHome: () => void; onNavigateProfile: () => void; onOpenWallet: () => void; onOpenRewards: () => void };

function MyTeamPage({ onNavigateHome, onNavigateProfile, onOpenWallet, onOpenRewards }: MyTeamPageProps) {
  const [myTeam, setMyTeam] = useState<MyTeam | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [wallet, setWallet] = useState<TeamWallet | null>(null);
  const [contributions, setContributions] = useState<WalletContribution[]>([]);
  const [distributions, setDistributions] = useState<WalletDistribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<'edit' | 'settings' | 'create' | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState({ bio: '' });
  const [teamForm, setTeamForm] = useState({ name: '', game_focus: 'Call of Duty Mobile' });
  const [formBusy, setFormBusy] = useState(false);
  const [showContribute, setShowContribute] = useState(false);
  const [contributeAmount, setContributeAmount] = useState('');
  const [contributeReason, setContributeReason] = useState('Team wallet contribution');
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

  const showNoticeFor = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  const load = async () => {
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user?.id;
    if (!userId) { setLoading(false); return; }
    setCurrentUserId(userId);
    const username = (session.data.session?.user.user_metadata?.display_name as string) ?? session.data.session?.user.email?.split('@')[0] ?? 'You';

    const profileCurrency = await supabase.from('player_profiles').select('currency, wallet_balance, wallet_balance_usd').eq('id', userId).maybeSingle();
    const selectedCurrency = profileCurrency.data?.currency === 'USD' ? 'USD' : 'ZAR';
    setPlayerCurrency(selectedCurrency);
    setPersonalBalance(Number(selectedCurrency === 'USD' ? profileCurrency.data?.wallet_balance_usd : profileCurrency.data?.wallet_balance ?? 0));
    const ownedTeam = await supabase.from('community_teams').select('id, name, game_focus, captain, members, team_code, owner_id, entry_fee_amount, entry_fee_currency, entry_fee_posted_at').eq('owner_id', userId).maybeSingle();
    let team = ownedTeam.data as (MyTeam & { owner_id?: string }) | null;
    if (!team) {
      const membership = await supabase.from('strike_squad_members').select('team_id').eq('user_id', userId).maybeSingle();
      if (membership.data?.team_id) {
        const memberTeam = await supabase.from('community_teams').select('id, name, game_focus, captain, members, team_code, owner_id, entry_fee_amount, entry_fee_currency, entry_fee_posted_at').eq('id', membership.data.team_id).maybeSingle();
        team = memberTeam.data as (MyTeam & { owner_id?: string }) | null;
      }
    }
    setMyTeam(team ? { id: team.id, name: team.name, game_focus: team.game_focus, captain: team.captain, members: team.members, team_code: team.team_code, owner_id: team.owner_id ?? '', entry_fee_amount: Number(team.entry_fee_amount ?? 0), entry_fee_currency: (team.entry_fee_currency ?? 'ZAR') as 'ZAR' | 'USD', entry_fee_posted_at: team.entry_fee_posted_at } : null);

    setWalletCurrency(team ? await loadGroupWalletCurrency('team', team.id) : null);

    if (team) {
      const [membersResult, walletRes, contribRes, distRes, profileBalance] = await Promise.all([
        supabase.from('strike_squad_members').select('*').eq('team_id', team.id).order('created_at', { ascending: true }),
        supabase.from('community_teams').select('id, wallet_balance').eq('id', team.id).maybeSingle(),
        supabase.from('team_wallet_contributions').select('*').eq('team_id', team.id).order('created_at', { ascending: false }),
        supabase.from('wallet_distributions').select('*').eq('source_type', 'team').eq('source_id', team.id).order('created_at', { ascending: false }),
        supabase.from('player_profiles').select('wallet_balance').eq('id', userId).maybeSingle(),
      ]);
      if (membersResult.data) setMembers(membersResult.data as TeamMember[]);
      if (walletRes.data) setWallet(walletRes.data as TeamWallet);
      else setWallet(null);
      if (contribRes.data) {
        const contributorIds = [...new Set((contribRes.data as Array<{ user_id: string }>).map((c) => c.user_id).filter(Boolean))];
        const { data: profilesData } = await supabase.from('player_profiles_public').select('id, username').in('id', contributorIds);
        const nameMap = new Map<string, string>((profilesData ?? []).map((p: { id: string; username: string }) => [p.id, p.username]));
        setContributions((contribRes.data as Array<{ id: string; user_id: string; amount: number; reason: string; created_at: string }>).map((item) => ({ id: item.id, contributor_name: item.user_id === userId ? username : (nameMap.get(item.user_id) ?? 'Team member'), contributor_user_id: item.user_id, amount: Number(item.amount), created_at: item.created_at, reason: item.reason })));
      }
      if (distRes.data) setDistributions((distRes.data as Array<{ id: string; recipient_name: string; amount: number; created_at: string }>).map((item) => ({ ...item, share_type: 'contribution', share_percentage: 0 })));
      setFeeInput(team.entry_fee_amount > 0 ? String(team.entry_fee_amount) : '');
      setFeeCurrency((team.entry_fee_currency ?? 'ZAR') as 'ZAR' | 'USD');
      const votesRes = await supabase.from('team_vote_distribution').select('vote').eq('team_id', team.id).eq('user_id', userId).maybeSingle();
      setMyVote((votesRes.data as { vote: 'yes' | 'no' } | null)?.vote ?? null);
      const status = await getGroupVoteStatus('team', team.id);
      setVoteStatus(status);
    } else {
      setMembers([]); setWallet(null); setContributions([]); setDistributions([]);
    }

    const profileResult = await supabase.from('player_profiles').select('*').eq('id', userId).maybeSingle();
    if (profileResult.data) {
      setProfile(profileResult.data as PlayerProfile);
      setDraft({ bio: (profileResult.data as PlayerProfile).bio });
    } else {
      const newProfile = { id: userId, username: session.data.session?.user.user_metadata?.display_name ?? 'New Player', level: 1, tier: 'Unranked', bio: 'New to the arena', matches: 0, wins: 0, kd_ratio: 0, earnings: 0, avatar_url: null };
      const insertResult = await supabase.from('player_profiles').insert(newProfile).select().maybeSingle();
      if (insertResult.data) { setProfile(insertResult.data as PlayerProfile); setDraft({ bio: (insertResult.data as PlayerProfile).bio }); }
    }
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);
  useEffect(() => { void loadLiveUsdRate().then(setUsdZarRate); }, []);

  const isCaptain = myTeam?.owner_id === currentUserId;
  const totalContributed = contributions.reduce((sum, c) => sum + Number(c.amount), 0);
  const walletBalance = wallet ? Number(wallet.wallet_balance) : 0;

  const feeSym = playerCurrency === 'USD' ? '$' : 'R';
  const baseSym = walletCurrency === 'USD' ? '$' : 'R';
  const contributionPreview = walletCurrency && Number(contributeAmount) > 0 && (usdZarRate || playerCurrency === walletCurrency) ? previewGroupContribution(Number(contributeAmount), playerCurrency, walletCurrency, usdZarRate ?? 1) : null;
  const displayFee = myTeam && myTeam.entry_fee_amount > 0 ? (playerCurrency === myTeam.entry_fee_currency ? myTeam.entry_fee_amount : usdZarRate ? (myTeam.entry_fee_currency === 'USD' ? Math.round(myTeam.entry_fee_amount * usdZarRate) : Math.round(myTeam.entry_fee_amount / usdZarRate)) : null) : null;
  const style = { backgroundImage: `url(${battlefieldImage})` } as CSSProperties;

  const getContributionPercent = (name: string) => {
    if (totalContributed <= 0) return 0;
    const c = contributions.filter((c) => c.contributor_name === name).reduce((sum, c) => sum + Number(c.amount), 0);
    return Math.round((c / totalContributed) * 100);
  };

  const submitContribution = async () => {
    if (!myTeam) return;
    const amount = Number(contributeAmount);
    if (!Number.isFinite(amount) || amount <= 0) { showNoticeFor('Enter a valid amount.'); return; }

    if (!contributionPreview) { showNoticeFor('Exchange rate is still loading. Try again in a moment.'); return; }

    setWalletBusy(true);
    if (!currentUserId || amount > personalBalance) { setWalletBusy(false); showNoticeFor('Please check your balance and amount.'); return; }
    const result = await convertGroupContribution('team', myTeam.id, amount, contributeReason);
    if (!result.success) { setWalletBusy(false); showNoticeFor(result.error ?? 'Could not contribute.'); return; }
    await load();
    setWalletBusy(false);
    setShowContribute(false);
    setContributeAmount('');
    const symbol = playerCurrency === 'USD' ? '$' : 'R';
    showNoticeFor(`${symbol}${amount.toLocaleString()} contributed to ${myTeam.name}.`);
  };

  const previewDistribution = async () => {
    if (!myTeam || walletBalance <= 0) { showNoticeFor('No funds to distribute.'); return; }
    setWalletBusy(true);
    const shares = await previewFairDistribution('team', myTeam.id, walletBalance);
    setWalletBusy(false);
    if (shares.length === 0) { showNoticeFor('No contributors or members to distribute to.'); return; }
    setDistributionPreview(shares);
    setShowDistribute(true);
  };

  const confirmDistribution = async () => {
    if (!myTeam || !wallet || distributionPreview.length === 0) return;
    setWalletBusy(true);
    const result = await distributeGroupWallet('team', myTeam.id);
    if (!result.success) { setWalletBusy(false); showNoticeFor(result.error ?? 'Could not distribute.'); return; }
    await load();
    setWalletBusy(false);
    setShowDistribute(false);
    setDistributionPreview([]);
    showNoticeFor(`Team wallet distributed. R${result.distributed?.toLocaleString()} paid out, R${result.retained?.toLocaleString()} retained.`);
  };

  const postEntryFee = async () => {
    if (!myTeam) return;
    const amount = Number(feeInput);
    if (!Number.isFinite(amount) || amount < 0) { showNoticeFor('Enter a valid amount.'); return; }
    setFeeBusy(true);
    const result = await setGroupEntryFee('team', myTeam.id, amount, feeCurrency);
    setFeeBusy(false);
    if (!result.success) { showNoticeFor(result.error ?? 'Could not post the entry fee.'); return; }
    await load();
    const sym = feeCurrency === 'USD' ? '$' : 'R';
    showNoticeFor(`Entry fee set to ${sym}${amount.toLocaleString()}.`);
  };

  const submitVote = async (vote: 'yes' | 'no') => {
    if (!myTeam) return;
    setVoteBusy(true);
    const result = await voteAutoDistribution('team', myTeam.id, vote);
    setVoteBusy(false);
    if (!result.success) { showNoticeFor(result.error ?? 'Could not register your vote.'); return; }
    setMyVote(vote);
    if (result.status) setVoteStatus(result.status);
    if (result.status?.distributed) {
      showNoticeFor('Vote threshold reached! Funds auto-distributed to contributors.');
      await load();
    } else {
      showNoticeFor(`You voted ${vote === 'yes' ? 'Yes' : 'No'} for auto-distribution.`);
    }
  };

  const submitCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamForm.name.trim()) { showNoticeFor('Please enter a team name.'); return; }
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user?.id;
    if (!userId) { showNoticeFor('Please sign in to create a team.'); return; }

    const existing = await supabase.from('community_teams').select('id').eq('owner_id', userId).maybeSingle();
    if (existing.data) { showNoticeFor('You already own a team. You can only create one.'); return; }

    setFormBusy(true);
    const teamCode = await generateUniqueTeamCode();
    if (!teamCode) { showNoticeFor('Could not generate a unique Team ID. Try again.'); setFormBusy(false); return; }
    const playerName = profile?.username ?? 'You';
    const { data, error } = await supabase.from('community_teams').insert({
      name: teamForm.name.trim(), game_focus: teamForm.game_focus,
      captain: playerName, members: 1, accent: 'cyan', owner_id: userId, team_code: teamCode,
    }).select().maybeSingle();
    setFormBusy(false);
    if (error) {
      if (error.code === '23505') showNoticeFor('You already own a team. You can only create one.');
      else showNoticeFor('Could not create your team. Try again.');
      return;
    }
    if (!data) { showNoticeFor('Could not create your team. Try again.'); return; }

    await ensureLeaderCode(userId);
    setMyTeam(data as MyTeam);
    setMembers([]);
    setTeamForm({ name: '', game_focus: 'Call of Duty Mobile' });
    setModal(null);
    showNoticeFor(`Team "${(data as MyTeam).name}" created. You are the captain.`);
  };

  const leaveTeam = async () => {
    if (!myTeam) return;
    setLeaveBusy(true);
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user?.id;
    if (!userId) { showNoticeFor('Could not verify your session.'); setLeaveBusy(false); return; }

    const { error } = await supabase.from('community_teams').delete().eq('id', myTeam.id).eq('owner_id', userId);
    setLeaveBusy(false);
    if (error) { showNoticeFor('Could not leave the team. Please try again.'); return; }

    setMyTeam(null);
    setMembers([]);
    setShowLeaveConfirm(false);
    showNoticeFor(`You disbanded "${myTeam.name}". The team and all roster members have been removed.`);
  };

  const toggleRosterMember = async (member: TeamMember) => {
    const nextLive = !member.is_live;
    const { error } = await supabase.from('strike_squad_members').update({ is_live: nextLive }).eq('id', member.id);
    if (error) showNoticeFor('Could not update roster status.');
    else {
      setMembers((current) => current.map((item) => item.id === member.id ? { ...item, is_live: nextLive } : item));
      showNoticeFor(`${member.username} is ${nextLive ? 'now marked LIVE' : 'no longer marked LIVE'}.`);
    }
  };

  const saveProfile = async () => {
    if (!profile) return;
    const bio = draft.bio.trim() || profile.bio;
    const result = await supabase.from('player_profiles').update({ bio, updated_at: new Date().toISOString() }).eq('id', profile.id).select().maybeSingle();
    if (result.error || !result.data) { showNoticeFor('Your profile could not be saved. Please try again.'); return; }
    setProfile(result.data as PlayerProfile);
    setDraft({ bio });
    setModal(null);
    showNoticeFor('Profile changes saved.');
  };

  const matches = profile?.matches ?? 0;
  const wins = profile?.wins ?? 0;
  const kd = profile?.kd_ratio ?? 0;
  const earnings = profile?.earnings ?? 0;
  const winRate = matches > 0 ? Math.round((wins / matches) * 100) : 0;

  if (loading) return <main className="team-stage" style={style}><div className="team-overlay" /><div className="team-shell"><div className="team-loading">Loading…</div></div></main>;

  if (!myTeam) return <main className="team-stage" style={style}><div className="team-overlay" /><div className="team-shell">
    <StatusBar className="team-status" onNavigateProfile={onNavigateProfile} />
    <section className="team-header"><div className="team-brand"><div className="team-logo"><Crown size={28} /><b>MG</b></div><div><strong>Monarch Gaming</strong><small>EST 2024</small></div></div><div className="team-avatar"><Shield size={31} /><i /></div></section>
    <nav className="team-tabs"><button onClick={onNavigateHome}>Official</button><button className="active">My Tournaments</button></nav>
    <div className="team-content">
      <h1><Shield size={23} /> My Team</h1>
      <div className="team-empty-state"><Users size={48} /><h2>No Team Yet</h2><p>You haven&apos;t created a team. Create one to start recruiting players and competing in tournaments.</p><button className="team-create-btn" onClick={() => setModal('create')}><Plus size={20} /> Create Team</button></div>
    </div>
    <nav className="team-bottom-nav"><button onClick={onNavigateHome}><Home size={24} /><span>Home</span></button><button className="active"><Medal size={24} /><span>Tournaments</span></button><button onClick={onOpenRewards}><Gift size={24} /><span>Rewards</span></button><button onClick={onOpenWallet}><WalletCards size={24} /><span>Wallet</span></button><button onClick={onNavigateProfile}><UserRound size={24} /><span>Profile</span></button></nav>
    {modal === 'create' && <div className="team-modal-backdrop"><section className="team-modal" role="dialog" aria-modal="true"><button className="team-modal-close" onClick={() => setModal(null)} aria-label="Close"><X size={18} /></button>
      <Users className="modal-accent" size={32} />
      <h2>Create Your Team</h2>
      <p>Start a new team, become its captain, and enter the arena. You can only own one team at a time.</p>
      <form onSubmit={submitCreateTeam}>
        <label>Team name<input value={teamForm.name} onChange={(e) => setTeamForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Phoenix Strike" required maxLength={30} /></label>
        <label>Game focus<select value={teamForm.game_focus} onChange={(e) => setTeamForm((f) => ({ ...f, game_focus: e.target.value }))}>
          <option>Call of Duty Mobile</option><option>PUBG Mobile</option><option>Fortnite</option><option>Free Fire</option><option>Apex Mobile</option>
        </select></label>
        <div className="team-modal-actions"><button type="button" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="gold" disabled={formBusy}><Plus size={15} /> {formBusy ? 'Creating…' : 'Create Team'}</button></div>
      </form>
    </section></div>}
    {notice && <div className="team-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
  </div></main>;

  return <main className="team-stage" style={style}><div className="team-overlay" /><div className="team-shell">
    <StatusBar className="team-status" onNavigateProfile={onNavigateProfile} />
    <section className="team-header"><div className="team-brand"><div className="team-logo"><Crown size={28} /><b>MG</b></div><div><strong>Monarch Gaming</strong><small>EST 2024</small></div></div><div className="team-avatar"><Shield size={31} /><i /></div></section>
    <nav className="team-tabs"><button onClick={onNavigateHome}>Official</button><button className="active">My Tournaments</button></nav>
    <div className="team-content">
      <h1><Shield size={23} /> My Team <span>•</span> {myTeam.name}</h1>
      <section className="team-summary"><div className="team-emblem"><Crown size={34} /><b>MG</b></div><div><strong>{myTeam.name}</strong><p>{members.length} member{members.length !== 1 ? 's' : ''} <span>•</span> Captain: {myTeam.captain} <span>•</span> {myTeam.game_focus}</p>{myTeam.team_code && <p className="team-code-row"><span>TEAM ID</span><code>{myTeam.team_code}</code><button className="team-code-copy" onClick={() => { void navigator.clipboard.writeText(myTeam.team_code!); showNoticeFor('Team ID copied.'); }}>Copy</button></p>}</div></section>

      <section className="group-fee-section">
        <div className="group-fee-header"><Megaphone size={20} /><h3>Entry Fee</h3></div>
        {isCaptain ? (
          <div className="group-fee-leader-bar">
            <span className="group-fee-label">Set the required entry fee for your team:</span>
            <div className="group-fee-input-row">
              <select className="group-fee-currency" value={feeCurrency} onChange={(e) => setFeeCurrency(e.target.value as 'ZAR' | 'USD')}><option value="ZAR">R</option><option value="USD">$</option></select>
              <input type="number" min="0" className="group-fee-input" value={feeInput} onChange={(e) => setFeeInput(e.target.value)} placeholder="e.g. 500" />
              <button className="group-fee-post-btn" disabled={feeBusy} onClick={() => void postEntryFee()}><Megaphone size={15} /> {feeBusy ? 'Posting…' : 'Post / Display'}</button>
            </div>
            {myTeam.entry_fee_posted_at && <small className="group-fee-posted-at">Last posted: {new Date(myTeam.entry_fee_posted_at).toLocaleDateString()}</small>}
          </div>
        ) : (
          <div className="group-fee-display">
            {myTeam.entry_fee_amount > 0 ? (
              <>
                <span className="group-fee-amount">{displayFee === null ? 'Loading…' : `${feeSym}${displayFee.toLocaleString()}`}</span>
                <small className="group-fee-note">Required entry fee set by the team captain</small>
              </>
            ) : (
              <small className="group-fee-note">No entry fee has been set yet.</small>
            )}
          </div>
        )}
      </section>

      <section className="group-wallet-section">
        <div className="group-wallet-header"><h2><WalletCards size={24} /> Team Wallet</h2><span className="group-wallet-info" title="Contributions are deducted from your personal wallet.">i</span></div>
        <div className="group-wallet-balance-card"><div><span>Balance</span><strong><i>{baseSym}</i>{walletBalance.toLocaleString()}</strong></div></div>
        <div className="group-wallet-actions">
          <button className="group-wallet-contribute-btn" onClick={() => { setContributeAmount(''); setContributeReason('Team wallet contribution'); setShowContribute(true); }}><HandCoins size={18} /> Contribute</button>
          {isCaptain && <button className="group-wallet-distribute-btn" onClick={previewDistribution} disabled={walletBalance <= 0 || walletBusy}><Swords size={18} /> Distribute</button>}
        </div>
        <div className="group-wallet-contributions">
          <h3>Contributions</h3>
          {contributions.length === 0 ? <div className="group-wallet-empty"><WalletCards size={24} /><p>No contributions yet. Contribute to the team wallet to get started.</p></div>
          : contributions.map((c) => <div className="group-wallet-contribution-row" key={c.id}><div className="group-wallet-contrib-avatar"><Shield size={18} /></div><div><strong>{c.contributor_name}</strong><small>{baseSym}{Number(c.amount).toLocaleString()} • {getContributionPercent(c.contributor_name)}% share</small></div></div>)}
        </div>
        <div className="group-wallet-distributions">
          <div className="group-wallet-dist-header"><h3>Distribution History</h3>{distributions.length > 3 && <button onClick={() => setShowDistHistory((v) => !v)}>{showDistHistory ? 'Show recent' : 'Show all'}</button>}</div>
          {distributions.length === 0 ? <div className="group-wallet-empty"><Trophy size={24} /><p>No distributions yet.</p></div>
          : (showDistHistory ? distributions : distributions.slice(0, 3)).map((d) => <div className={`group-wallet-dist-row ${d.share_type}`} key={d.id}><div><strong>{d.recipient_name}</strong><small>{d.share_type === 'entitlement' ? "Non-Contributor Share" : 'Contribution Share'} • {Number(d.share_percentage)}%</small></div><b>+{baseSym}{Number(d.amount).toLocaleString()}</b></div>)}
        </div>
      </section>

      <section className="group-vote-section">
        <div className="group-vote-header"><Vote size={20} /><h3>Auto-Distribution Vote</h3></div>
        <p className="group-vote-desc">If the captain is unavailable, members can vote to auto-distribute the team wallet. Funds go to contributors by their contribution percentage. Requires 60%+ yes votes to activate.</p>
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
      </section>

      <h2><Users size={24} /> Team Roster ({members.length})</h2>
      <section className="roster-list">{members.length === 0 ? <div className="team-empty"><Users size={28} /><p>No roster members yet. Invite players to join your team.</p></div> : members.map((member) => <button className="roster-row" key={member.id} onClick={() => void toggleRosterMember(member)}><div className={`roster-avatar ${member.accent}`}><Shield size={23} /></div><div className="roster-copy"><strong>{member.username}</strong><span className={`roster-role ${member.accent}`}>{member.role}</span></div><div className="roster-status"><span><i className={member.is_online ? 'status-online' : 'status-offline'} /> {member.is_online ? 'Online' : 'Offline'}{member.is_live && ' • LIVE'}</span><b>K/D {Number(member.kd).toFixed(2)}</b></div></button>)}</section>
      <button className="team-invite-btn" onClick={() => setShowInvite(true)}><Users size={20} /> Invite Member</button>
      <section className="next-tournament"><div className="next-icon"><Crown size={28} /></div><div><strong>No upcoming tournaments</strong><small>Join a tournament from the homepage to see it here.</small></div></section>
      <section className="team-stats"><Stat icon={Trophy} label="Matches" value={String(matches)} color="gold" /><Stat icon={Crosshair} label="Win Rate" value={`${winRate}%`} color="purple" /><Stat icon={WalletCards} label="Earnings" value={`R${earnings.toLocaleString()}`} color="cyan" /></section>
      <section className="team-profile">
        <h2><Medal size={24} /> Profile <span>• {profile?.username ?? 'New Player'}</span></h2>
        <div className="team-profile-avatar"><Shield size={58} /><i /></div>
        <strong className="team-level">Level {profile?.level ?? 1} • {profile?.tier ?? 'Unranked'}</strong>
        <b className="team-tier">{profile?.tier ?? 'Unranked'}</b>
        <div className="profile-stat-grid"><Stat icon={Trophy} label="Matches" value={String(matches)} color="cyan" /><Stat icon={Medal} label="Wins" value={String(wins)} color="purple" /><Stat icon={Crosshair} label="K/D" value={kd.toFixed(2)} color="gold" /><Stat icon={WalletCards} label="Earnings" value={`R${earnings.toLocaleString()}`} color="gold" /></div>
        <h3>Achievements</h3>
        <div className="achievement-empty"><Medal size={24} /><p>No achievements yet. Compete in tournaments to earn them.</p></div>
        <div className="team-profile-actions"><button onClick={() => setModal('edit')}><UserRound size={18} /> Edit Profile</button><button onClick={() => setModal('settings')}><Settings size={18} /> Settings</button></div>
      </section>
      <button className="leave-team-btn" onClick={() => setShowLeaveConfirm(true)}><LogOut size={22} /> Leave Team</button>
    </div>
    <nav className="team-bottom-nav"><button onClick={onNavigateHome}><Home size={24} /><span>Home</span></button><button className="active"><Medal size={24} /><span>Tournaments</span></button><button onClick={onOpenRewards}><Gift size={24} /><span>Rewards</span></button><button onClick={onOpenWallet}><WalletCards size={24} /><span>Wallet</span></button><button onClick={onNavigateProfile}><UserRound size={24} /><span>Profile</span></button></nav>
  </div>

  {showContribute && <div className="team-modal-backdrop"><section className="team-modal" role="dialog" aria-modal="true"><button className="team-modal-close" onClick={() => setShowContribute(false)} aria-label="Close"><X size={18} /></button>
    <HandCoins className="modal-accent" size={32} />
    <h2>Contribute to Team Wallet</h2>
    <p>Your Wallet: {feeSym}{personalBalance.toLocaleString()} ({playerCurrency})</p>
    <div className="wallet-quick-amounts">{[10, 50, 100, 200].map((amount) => <button type="button" key={amount} onClick={() => setContributeAmount(String(amount))}>{feeSym}{amount}</button>)}</div>
    <label>Amount ({playerCurrency})<input type="number" min="1" max={personalBalance} value={contributeAmount} onChange={(e) => setContributeAmount(e.target.value)} placeholder="Enter amount" autoFocus /></label>
    {contributionPreview && <div className="group-contribution-preview">
      <div><span>You pay</span><b>{feeSym}{Number(contributeAmount).toLocaleString()}</b></div>
      {contributionPreview.rate !== 1 && <div><span>Live rate</span><b>R{contributionPreview.rate.toFixed(2)} per 1 USD</b></div>}
      <div><span>Converted</span><b>{baseSym}{contributionPreview.grossAmount.toLocaleString()}</b></div>
      <div><span>Admin fee (2.5%)</span><b>{baseSym}{contributionPreview.adminFee.toLocaleString()}</b></div>
      <div className="total"><span>Team wallet receives</span><b>{baseSym}{contributionPreview.netAmount.toLocaleString()}</b></div>
    </div>}
    <label>Reason<input value={contributeReason} onChange={(e) => setContributeReason(e.target.value)} maxLength={80} /></label>
    <div className="team-modal-actions"><button type="button" onClick={() => setShowContribute(false)}>Cancel</button><button type="button" className="gold" disabled={walletBusy || !contributionPreview} onClick={() => void submitContribution()}><HandCoins size={15} /> {walletBusy ? 'Processing…' : 'Pay Now'}</button></div>
  </section></div>}

  {showDistribute && <div className="team-modal-backdrop"><section className="team-modal" role="dialog" aria-modal="true"><button className="team-modal-close" onClick={() => setShowDistribute(false)} aria-label="Close"><X size={18} /></button>
    <Swords className="modal-accent" size={32} />
    <h2>Distribute Team Wallet</h2>
    <p>{baseSym}{walletBalance.toLocaleString()} total. The full balance is split by contribution percentage, with 5% reserved for non-contributing members.</p>
    <div className="group-wallet-dist-preview">
      {distributionPreview.map((s, i) => <div className={`group-wallet-dist-row ${s.share_type}`} key={i}><div><strong>{s.name}</strong><small>{s.share_type === 'entitlement' ? "Non-Contributor Share" : 'Contribution'} • {s.percentage}%</small></div><b>+{baseSym}{s.amount.toLocaleString()}</b></div>)}
    </div>
    <div className="team-modal-actions"><button type="button" onClick={() => setShowDistribute(false)}>Cancel</button><button type="button" className="gold" disabled={walletBusy} onClick={() => void confirmDistribution()}><Swords size={15} /> {walletBusy ? 'Distributing…' : 'Confirm Distribution'}</button></div>
  </section></div>}

  {notice && <div className="team-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
  {myTeam && <FriendInviteModal groupType="team" groupId={myTeam.id} groupName={myTeam.name} open={showInvite} onClose={() => setShowInvite(false)} onNotice={showNoticeFor} />}
  {showLeaveConfirm && <div className="team-modal-backdrop"><section className="team-modal" role="dialog" aria-modal="true"><button className="team-modal-close" onClick={() => setShowLeaveConfirm(false)} aria-label="Close"><X size={18} /></button>
    <LogOut className="modal-accent" size={32} />
    <h2>Leave &quot;{myTeam.name}&quot;?</h2>
    <p>As the team captain, leaving will disband the team permanently. All roster members will be removed. This cannot be undone.</p>
    <div className="team-modal-actions"><button type="button" onClick={() => setShowLeaveConfirm(false)}>Cancel</button><button type="button" className="danger" disabled={leaveBusy} onClick={() => void leaveTeam()}><LogOut size={15} /> {leaveBusy ? 'Leaving…' : 'Leave & Disband'}</button></div>
  </section></div>}
  {modal === 'edit' && <div className="team-modal-backdrop"><section className="team-modal" role="dialog" aria-modal="true"><button className="team-modal-close" onClick={() => setModal(null)} aria-label="Close"><X size={18} /></button>
    <UserRound className="modal-accent" size={32} />
    <h2>Edit Profile</h2>
    <p>Update your public soldier profile details.</p>
    <label>Game tag (username)<input value={profile.username} readOnly /></label>
    <label>Bio<input value={draft.bio} onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))} /></label>
    <button className="modal-save" onClick={() => void saveProfile()}>Save changes</button>
  </section></div>}
  {modal === 'settings' && <div className="team-modal-backdrop"><section className="team-modal" role="dialog" aria-modal="true"><button className="team-modal-close" onClick={() => setModal(null)} aria-label="Close"><X size={18} /></button>
    <Settings className="modal-accent purple" size={32} />
    <h2>Team Settings</h2>
    <p>Manage how your team appears to the community.</p>
    <label className="setting-line"><span>Show live roster status</span><input type="checkbox" defaultChecked /></label>
    <label className="setting-line"><span>Allow team invites</span><input type="checkbox" defaultChecked /></label>
    <button className="modal-save purple" onClick={() => { setModal(null); showNoticeFor('Team settings updated.'); }}>Done</button>
  </section></div>}
  </main>;
}

function Stat({ icon: Icon, label, value, color }: { icon: typeof Trophy; label: string; value: string; color: string }) { return <article className={`team-stat ${color}`}><Icon size={25} /><small>{label}</small><strong>{value}</strong></article>; }
export default MyTeamPage;
