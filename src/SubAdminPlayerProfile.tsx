import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, Loader2, MessageSquare, Shield, Swords, Trophy, Users, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import './sub-admin-players.css';

type Profile = {
  id: string;
  game_tag: string | null;
  username: string | null;
  player_id: string | null;
  level: number | null;
  tier: string | null;
  bio: string | null;
  avatar_url: string | null;
  matches: number | null;
  wins: number | null;
  kd_ratio: number | null;
  earnings: number | null;
  wallet_balance: number | null;
  wallet_balance_usd: number | null;
  currency: 'ZAR' | 'USD' | null;
  country: string | null;
  status: string | null;
};

type WalletTransaction = { id: string; direction: 'credit' | 'debit'; amount: number; title: string | null; tag: string | null; currency: 'ZAR' | 'USD'; occurred_at: string | null; created_at: string };
type TournamentEntry = { id: string; joined_at: string; title: string | null; entry_type: string };
type Post = { id: string; body: string; created_at: string; likes: number | null; comments: number | null };
type Affiliation = { id: string; name: string; tag?: string | null; role: string } | null;

type ProfileData = {
  profile: Profile;
  wallet_transactions: WalletTransaction[];
  tournament_entries: TournamentEntry[];
  posts: Post[];
  clan: Affiliation;
  team: Affiliation;
};

type Props = {
  userId: string;
  onBack: () => void;
};

const symbol = (currency: 'ZAR' | 'USD' | null) => currency === 'USD' ? '$' : 'R';

export default function SubAdminPlayerProfile({ userId, onBack }: Props) {
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      const result = await supabase.rpc('sub_admin_player_profile', { p_user_id: userId });
      if (cancelled) return;
      if (result.error || !result.data || typeof result.data !== 'object') {
        setError('This player could not be loaded. Please try again.');
        setData(null);
      } else {
        setData(result.data as ProfileData);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [userId]);

  const back = <button className="sap-back" onClick={onBack}><ArrowLeft size={16} /> Back to players</button>;

  if (loading) return <div className="sap-state"><Loader2 size={22} className="sap-spin" /> Loading player profile...</div>;
  if (error || !data) return <div className="sap-state sap-state-error" role="alert">{back}<p>{error || 'Player not found.'}</p></div>;

  const { profile } = data;
  const isBanned = profile.status === 'banned';

  return <div className="sap">
    {back}

    <div className="sap-notice"><Eye size={16} /> View only. You can see this player's details but cannot change them.</div>

    <header className="sap-hero">
      <div className="sap-avatar">
        {profile.avatar_url ? <img src={profile.avatar_url} alt="" /> : <span>{(profile.game_tag ?? '??').slice(0, 2).toUpperCase()}</span>}
      </div>
      <div className="sap-hero-body">
        <h3>{profile.game_tag ?? 'Unnamed player'}</h3>
        <p>Player ID <b>{profile.player_id ?? '-'}</b></p>
        <div className="sap-tags">
          <span className="sap-tag">Level {profile.level ?? 0}</span>
          {profile.tier && <span className="sap-tag">{profile.tier}</span>}
          {profile.country && <span className="sap-tag">{profile.country}</span>}
          <span className={`sap-tag ${isBanned ? 'sap-tag-danger' : 'sap-tag-ok'}`}>{isBanned ? 'Banned' : 'Active'}</span>
        </div>
        {profile.bio && <p className="sap-bio">{profile.bio}</p>}
      </div>
    </header>

    <section className="sap-grid">
      <div className="sap-stat"><Swords size={18} /><span>Matches</span><strong>{profile.matches ?? 0}</strong></div>
      <div className="sap-stat"><Trophy size={18} /><span>Wins</span><strong>{profile.wins ?? 0}</strong></div>
      <div className="sap-stat"><Shield size={18} /><span>K/D ratio</span><strong>{Number(profile.kd_ratio ?? 0).toFixed(2)}</strong></div>
      <div className="sap-stat"><Wallet size={18} /><span>Earnings</span><strong>{symbol(profile.currency)}{Number(profile.earnings ?? 0).toLocaleString()}</strong></div>
    </section>

    <section className="sap-card">
      <h4><Wallet size={18} /> Wallet</h4>
      <div className="sap-balances">
        <div><span>ZAR balance</span><strong>R{Number(profile.wallet_balance ?? 0).toLocaleString()}</strong></div>
        <div><span>USD balance</span><strong>${Number(profile.wallet_balance_usd ?? 0).toLocaleString()}</strong></div>
      </div>
      <h5>Recent transactions</h5>
      {data.wallet_transactions.length === 0 ? <p className="sap-empty">No wallet transactions yet.</p> : <ul className="sap-list">
        {data.wallet_transactions.map((tx) => <li key={tx.id}>
          <span className="sap-list-main">{tx.tag || tx.title || 'Transaction'}<small>{new Date(tx.created_at).toLocaleString()} - {tx.currency}</small></span>
          <b className={tx.direction === 'credit' ? 'sap-credit' : 'sap-debit'}>{tx.direction === 'credit' ? '+' : '-'}{symbol(tx.currency)}{Number(tx.amount).toLocaleString()}</b>
        </li>)}
      </ul>}
    </section>

    <section className="sap-card">
      <h4><Users size={18} /> Clan or team</h4>
      {!data.clan && !data.team && <p className="sap-empty">Not part of a clan or team.</p>}
      {data.clan && <p className="sap-affiliation">Clan: {data.clan.name}{data.clan.tag ? ` [${data.clan.tag}]` : ''} <span className="sap-tag">{data.clan.role}</span></p>}
      {data.team && <p className="sap-affiliation">Team: {data.team.name} <span className="sap-tag">{data.team.role}</span></p>}
    </section>

    <section className="sap-card">
      <h4><Trophy size={18} /> Tournament entries</h4>
      {data.tournament_entries.length === 0 ? <p className="sap-empty">No tournament entries yet.</p> : <ul className="sap-list">
        {data.tournament_entries.map((entry) => <li key={entry.id}>
          <span className="sap-list-main">{entry.title ?? 'Tournament'}<small>{new Date(entry.joined_at).toLocaleString()}</small></span>
          <span className="sap-tag">{entry.entry_type}</span>
        </li>)}
      </ul>}
    </section>

    <section className="sap-card">
      <h4><MessageSquare size={18} /> Community posts</h4>
      {data.posts.length === 0 ? <p className="sap-empty">No community posts yet.</p> : <ul className="sap-posts">
        {data.posts.map((post) => <li key={post.id}>
          <p>{post.body}</p>
          <small>{new Date(post.created_at).toLocaleString()} - {post.likes ?? 0} likes - {post.comments ?? 0} comments</small>
        </li>)}
      </ul>}
    </section>
  </div>;
}
