import { useMemo, useState } from 'react';
import { ArrowLeft, Search, Hash, Crown, BookOpen, Shield, X, Home, Medal, MessageCircle, Gift, UserRound } from 'lucide-react';
import PlayerAvatar from '@/components/PlayerAvatar';
import '@/components/chat-list.css';

export type ChatListChannel = { id: string; label: string };
export type ChatListFriend = { id: string; username: string; avatar_url: string | null; online: boolean };

type ChatListScreenProps = {
  channels: ChatListChannel[];
  friends: ChatListFriend[];
  loading: boolean;
  onBack: () => void;
  onOpenChannel: (channelId: string) => void;
  onOpenFriend: (friendId: string) => void;
  onNavigateHome: () => void;
  onOpenRewards: () => void;
  onOpenProfile: () => void;
};

const chatRules = ['Be respectful to every Monarch player.', 'No spam, harassment, hate speech, or toxicity.', 'Keep links and personal information out of public chat.', 'Use the channel that best matches your message.'];

export default function ChatListScreen({ channels, friends, loading, onBack, onOpenChannel, onOpenFriend, onNavigateHome, onOpenRewards, onOpenProfile }: ChatListScreenProps) {
  const [query, setQuery] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const normalized = query.trim().toLowerCase();

  const visibleChannels = useMemo(() => channels.filter((channel) => channel.label.toLowerCase().includes(normalized)), [channels, normalized]);
  const visibleFriends = useMemo(() => friends.filter((friend) => friend.username.toLowerCase().includes(normalized)), [friends, normalized]);

  return <main className="chat-list-stage">
    <div className="chat-list-shell">
      <header className="chat-list-header">
        <button className="chat-list-back" onClick={onBack} aria-label="Back to chat room"><ArrowLeft size={24} /></button>
        <h1>MONARCH GAMING</h1>
        <button className="chat-list-rules" onClick={() => setRulesOpen(true)} aria-label="Chat rules"><Shield size={20} /></button>
      </header>

      <label className="chat-list-search">
        <Search size={20} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search chats..." aria-label="Search chats" />
      </label>

      <section className="chat-list-section" aria-label="Channels">
        <h2><Hash size={15} /> Channels</h2>
        {visibleChannels.map((channel) => <button className="chat-list-row" key={channel.id} onClick={() => onOpenChannel(channel.id)}>
          <span className="chat-list-avatar chat-list-avatar-channel"><Crown size={24} fill="currentColor" /></span>
          <span className="chat-list-copy"><strong>{channel.label}</strong><small>Public channel</small></span>
        </button>)}
      </section>

      <section className="chat-list-section" aria-label="Friends">
        <h2><Crown size={15} fill="currentColor" /> Friends</h2>
        {loading && <p className="chat-list-empty">Loading friends...</p>}
        {!loading && friends.length === 0 && <p className="chat-list-empty">No accepted friends yet.</p>}
        {!loading && friends.length > 0 && visibleFriends.length === 0 && <p className="chat-list-empty">No friends match your search.</p>}
        {visibleFriends.map((friend) => <button className="chat-list-row" key={friend.id} onClick={() => onOpenFriend(friend.id)}>
          <span className="chat-list-avatar"><PlayerAvatar url={friend.avatar_url} name={friend.username} fallback={<UserRound size={22} />} /></span>
          <span className="chat-list-copy"><strong>{friend.username}</strong><small>{friend.online ? 'Online now' : 'Offline'}</small></span>
          <i className={`chat-list-dot ${friend.online ? 'online' : ''}`} aria-label={friend.online ? 'Online' : 'Offline'} />
        </button>)}
      </section>
    </div>

    <nav className="chat-list-nav" aria-label="Main navigation">
      <button onClick={onNavigateHome}><Home size={24} /><span>Home</span></button>
      <button onClick={onNavigateHome}><Medal size={24} /><span>Tournaments</span></button>
      <button className="active"><MessageCircle size={24} /><span>Chat</span></button>
      <button onClick={onOpenRewards}><Gift size={24} /><span>Rewards</span></button>
      <button onClick={onOpenProfile}><UserRound size={24} /><span>Profile</span></button>
    </nav>

    {rulesOpen && <div className="chat-list-modal-backdrop" onClick={() => setRulesOpen(false)}>
      <section className="chat-list-modal" onClick={(event) => event.stopPropagation()}>
        <button className="chat-list-modal-close" onClick={() => setRulesOpen(false)} aria-label="Close rules"><X size={18} /></button>
        <BookOpen size={28} />
        <h2>CHAT RULES</h2>
        <p>Keep the room competitive and welcoming.</p>
        <ul>{chatRules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
      </section>
    </div>}
  </main>;
}
