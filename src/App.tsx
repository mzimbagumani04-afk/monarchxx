import { useEffect, useRef, useState, type CSSProperties } from 'react';
import AdminDashboard from './AdminDashboard';
import AdminAuthPage from './AdminAuthPage';
import SubAdminDashboard from './SubAdminDashboard';
import AdminChatPage from './AdminChatPage';
import { isAdminRole, type AdminRole } from '@/admin/roles';
import AuthPage from './AuthPage';
import type { Session } from '@supabase/supabase-js';
import WalletPage from './WalletPage';
import ProfilePage from './ProfilePage';
import ResetPasswordPage from './ResetPasswordPage';
import PrivacySettingsPage from './PrivacySettingsPage';
import NotificationSettingsPage from './NotificationSettingsPage';
import NotificationCenterPage from './NotificationCenterPage';
import ClanWarRoomPage from './ClanWarRoomPage';
import MyTeamPage from './MyTeamPage';
import ChatsPage from './ChatsPage';
import JoinTournamentPage from './JoinTournamentPage';
import SoloTournamentEntryPage from './SoloTournamentEntryPage';
import ArenaPage from './ArenaPage';
import LiveTournamentsPage from './LiveTournamentsPage';
import RewardsPage from './RewardsPage';
import ClanTeamDirectoryPage from './ClanTeamDirectoryPage';
import ClanTeamDetailPage from './ClanTeamDetailPage';
import FctPage from './FctPage';
import LeaderboardPage from './LeaderboardPage';
import {
  Clock3,
  Coins,
  Crown,
  Gift,
  Home,
  Radio,
  Search,
  Shield,
  Trophy,
  UserRound,
  MoreHorizontal,
  WalletCards,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useInactivityLogout } from '@/lib/use-inactivity-logout';
import { defaultTheme, themeBackground, type HomepageTheme } from '@/lib/theme';
import { CustomizationContext, buildBackgroundStyle, buildPageStyle, type CustomizationMap, type ElementOverrides, type PageCustomization } from '@/lib/customizations';
import { applyElementOverrides } from '@/lib/element-overrides';
import { useLogo } from '@/lib/logo-context';
import { LogoProvider } from '@/lib/logo-context';
import HomeCommunicationPads from '@/components/HomeCommunicationPads';
import PushPromptPopup from '@/components/PushPromptPopup';
import { initOneSignal, tagUser } from '@/lib/onesignal';
import { CurrencyCode, formatPlayerAmount, formatDualCurrency, loadLiveUsdRate, loadPlayerCurrency } from '@/admin/currency';
import './home-tournament-cards.css';
import '@/components/game-filter.css';
import { TournamentCard, type HomepageTournament, type TournamentMedia } from '@/components/TournamentCard';
import { TOURNAMENT_GAMES, type TournamentGame } from '@/lib/tournament-games';
import GameTournamentsPage from './GameTournamentsPage';
import TournamentGameArtwork from '@/components/TournamentGameArtwork';

function ElementOverridesApplier({ pageKey, overrides }: { pageKey: string; overrides: ElementOverrides }) {
  useEffect(() => {
    if (!overrides || Object.keys(overrides).length === 0) return;
    const root = document;
    applyElementOverrides(root, overrides);
    const observer = new MutationObserver(() => applyElementOverrides(root, overrides));
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pageKey, overrides]);
  return null;
}

function PageBackground({ customization, children }: { customization: PageCustomization; children: React.ReactNode }) {
  const { style, isVideo } = buildBackgroundStyle(customization);
  const overlayStyle = customization.overlay_opacity > 0 ? { opacity: customization.overlay_opacity / 100 } : null;
  return (
    <div className={`page-customization-wrap page-cards-${customization.card_style}`} style={{ ...style, ...buildPageStyle(customization) }}>
      {isVideo && customization.background_url && (
        <video
          className="page-video-background"
          src={customization.background_url}
          muted={customization.video_muted}
          controls={customization.video_controls}
          autoPlay
          loop
          playsInline
        />
      )}
      {overlayStyle && <div className="page-customization-overlay" style={overlayStyle} />}
      <div className="page-customization-content" style={{ position: 'relative', zIndex: 2 }}>{children}</div>
    </div>
  );
}

function NavIcon({ icon }: { icon: string }) {
  if (icon === 'home') return <Home size={26} fill="currentColor" />;
  if (icon === 'live') return <Radio size={25} />;
  if (icon === 'trophy') return <Trophy size={25} />;
  if (icon === 'users') return <Users size={26} />;
  if (icon === 'gift') return <Gift size={25} />;
  if (icon === 'wallet') return <WalletCards size={25} />;
  if (icon === 'more') return <MoreHorizontal size={25} />;
  return <UserRound size={25} />;
}

const HOMEPAGE_TOURNAMENT_LIMIT = 5;

function HomePage({ onOpenWallet, onOpenProfile, onOpenSettings, onOpenClan, onOpenTeam, onOpenRewards, onOpenChats, onOpenNotifications, onOpenAdminChat, onOpenLive, onOpenFct, onSelectTournament, onOpenPlayerProfile, onOpenLeaderboard, onOpenGame }: { onOpenWallet: () => void; onOpenProfile: () => void; onOpenSettings: () => void; onOpenClan: () => void; onOpenTeam: () => void; onOpenRewards: () => void; onOpenChats: () => void; onOpenNotifications: () => void; onOpenAdminChat: () => void; onOpenLive: () => void; onOpenFct: () => void; onSelectTournament: (tournamentId: string, tournamentName: string, tournamentType?: 'solo' | 'team') => void; onOpenPlayerProfile: (playerId: string) => void; onOpenLeaderboard: () => void; onOpenGame: (game: TournamentGame) => void }) {
  const logoUrl = useLogo();
  const [theme, setTheme] = useState(defaultTheme);
  const [tournaments, setTournaments] = useState<HomepageTournament[]>([]);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [playerCurrency, setPlayerCurrency] = useState<CurrencyCode>('ZAR');
  const [loading, setLoading] = useState(true);
  const [joinedTournamentIds, setJoinedTournamentIds] = useState<string[]>([]);
  const [registrationCounts, setRegistrationCounts] = useState<Record<string, number>>({});
  const [media, setMedia] = useState<Record<string, TournamentMedia>>({});
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [playerResults, setPlayerResults] = useState<Array<{ id: string; username: string; tier: string }>>([]);
  const [playerSearchLoading, setPlayerSearchLoading] = useState(false);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || trimmed.length < 2) { setPlayerResults([]); setPlayerSearchLoading(false); return; }
    setPlayerSearchLoading(true);
    const handle = setTimeout(() => {
      void (async () => {
        const res = await supabase.from('player_profiles_public').select('id, username, tier').ilike('username', `%${trimmed}%`).order('username').limit(5);
        setPlayerResults((res.data ?? []) as Array<{ id: string; username: string; tier: string }>);
        setPlayerSearchLoading(false);
      })();
    }, 250);
    return () => clearTimeout(handle);
  }, [searchQuery]);
  const homepageCardPlan: HomepageTournament[] = [
    { id: 'codm-br', title: 'CODM Battle Royale', subtitle: '', prize_amount: 0, prize_currency: 'R', mode: '', starts: 'May 24, 7:00 PM', players: '', image_url: 'https://images.pexels.com/photos/163347/war-desert-guns-gunshow-163347.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', featured: true, is_live: false, sort_order: 1, displayStatus: 'Registration Open', entry_fee: 50, prize_first: 1000, prize_second: 500, prize_third: 250 },
    { id: 'codm-mp', title: 'CODM Multiplayer', subtitle: '', prize_amount: 0, prize_currency: 'R', mode: '', starts: 'May 25, 8:00 PM', players: '', image_url: 'https://images.pexels.com/photos/34179707/pexels-photo-34179707.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', featured: false, is_live: false, sort_order: 2, displayStatus: 'Check In Open', entry_fee: 30, prize_first: 600, prize_second: 300, prize_third: 150 },
    { id: 'free-fire', title: 'Free Fire', subtitle: '', prize_amount: 0, prize_currency: 'R', mode: '', starts: 'May 26, 6:00 PM', players: '', image_url: 'https://images.pexels.com/photos/2883028/pexels-photo-2883028.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', featured: false, is_live: false, sort_order: 3, displayStatus: 'Registration Open', entry_fee: 20, prize_first: 400, prize_second: 200, prize_third: 100 },
    { id: 'pubg-mobile', title: 'PUBG Mobile', subtitle: '', prize_amount: 0, prize_currency: 'R', mode: '', starts: 'May 27, 8:00 PM', players: '', image_url: 'https://images.pexels.com/photos/34383713/pexels-photo-34383713.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', featured: false, is_live: false, sort_order: 4, displayStatus: 'Registration Open', entry_fee: 40, prize_first: 500, prize_second: 250, prize_third: 125 },
    { id: 'delta-force', title: 'Delta Force', subtitle: '', prize_amount: 0, prize_currency: 'R', mode: '', starts: 'May 28, 7:00 PM', players: '', image_url: 'https://images.pexels.com/photos/9072293/pexels-photo-9072293.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', featured: false, is_live: false, sort_order: 5, displayStatus: 'Registration Open', entry_fee: 25, prize_first: 350, prize_second: 175, prize_third: 90 },
  ];

  useEffect(() => {
    const load = async () => {
      const session = await supabase.auth.getSession();
      const [themeRes, tRes, mediaRes, entriesRes, countsRes, liveUsdRate] = await Promise.all([
        supabase.from('homepage_theme_settings').select('*').eq('id', 'global').maybeSingle(),
        supabase.from('homepage_tournaments').select('*').order('sort_order', { ascending: true }),
        supabase.from('tournament_media').select('tournament_id, video_url, duration_seconds'),
        session.data.session ? supabase.from('player_tournament_entries').select('tournament_id').eq('user_id', session.data.session.user.id) : Promise.resolve({ data: [] }),
        supabase.rpc('tournament_registration_counts'),
        loadLiveUsdRate(),
      ]);
      setUsdRate(liveUsdRate);
      setPlayerCurrency(await loadPlayerCurrency());
      if (countsRes.data) setRegistrationCounts(Object.fromEntries((countsRes.data as Array<{ tournament_id: string; registered_count: number | string }>).map((c) => [c.tournament_id, Number(c.registered_count)])));
      if (mediaRes.data) setMedia(Object.fromEntries((mediaRes.data as TournamentMedia[]).map((item) => [item.tournament_id, item])));
      if (themeRes.data) setTheme(themeRes.data as HomepageTheme);
      if (tRes.data) setTournaments(tRes.data as HomepageTournament[]);
      if (entriesRes.data) setJoinedTournamentIds((entriesRes.data as Array<{ tournament_id: string }>).map((entry) => entry.tournament_id));
      setLoading(false);
    };
    void load();

    const refreshCounts = async () => {
      const res = await supabase.rpc('tournament_registration_counts');
      if (res.data) setRegistrationCounts(Object.fromEntries((res.data as Array<{ tournament_id: string; registered_count: number | string }>).map((c) => [c.tournament_id, Number(c.registered_count)])));
    };
    const reloadTournaments = async () => {
      const res = await supabase.from('homepage_tournaments').select('*').order('sort_order', { ascending: true });
      if (!res.error && res.data) setTournaments(res.data as HomepageTournament[]);
    };
    const channel = supabase.channel('home-reg-counts').on('postgres_changes', { event: '*', schema: 'public', table: 'player_tournament_entries' }, () => { void refreshCounts(); }).on('postgres_changes', { event: '*', schema: 'public', table: 'group_tournament_entries' }, () => { void refreshCounts(); }).on('postgres_changes', { event: '*', schema: 'public', table: 'homepage_tournaments' }, () => { void reloadTournaments(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const plannedIds = new Set(homepageCardPlan.map((t) => t.id));
  const extraTournaments = tournaments
    .filter((t) => !plannedIds.has(t.id))
    .map((t) => ({ ...t, displayStatus: t.is_live ? 'Live Now' : (t.displayStatus ?? 'Registration Open'), registered_count: registrationCounts[t.id] ?? 0 }));

  const allTournaments = [
    ...homepageCardPlan.filter((planned) => tournaments.some((t) => t.id === planned.id)).map((planned) => {
      const source = tournaments.find((tournament) => tournament.id === planned.id);
      const merged = source ? { ...planned, ...source, title: planned.title, starts: planned.starts, displayStatus: planned.displayStatus } : planned;
      return { ...merged, registered_count: registrationCounts[merged.id] ?? 0 };
    }),
    ...extraTournaments,
  ].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const displayTournaments = searchQuery.trim()
    ? allTournaments.filter((t) => t.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : allTournaments.slice(0, HOMEPAGE_TOURNAMENT_LIMIT);

  const style = {
    backgroundImage: themeBackground(theme) ? `url(${themeBackground(theme)})` : undefined,
    backgroundColor: theme.background_preset === 'solid' ? theme.background_color : undefined,
    '--theme-primary': theme.primary_accent,
    '--theme-secondary': theme.secondary_accent,
    '--theme-text': theme.text_color,
    '--theme-glow': `${theme.glow_intensity / 100}`,
    fontFamily: theme.font_family,
  } as CSSProperties;

  if (loading) return <main className="app-stage"><div className="game-shell"><div className="scene-overlay" /><div className="command-loading">Loading Monarch Gaming…</div></div></main>;

  return <main className={`app-stage public-theme ${theme.overall_theme} border-${theme.border_style}`} style={style}>
    <div className="game-shell" style={style}>
      <div className="scene-overlay" />
      <div className="content-layer">
        <div className="home-fixed-header">
          <div className="home-brand-row" data-cust-id="home:brand-row"><strong>MONARCH GAMING</strong><img src={logoUrl} alt="Monarch Gaming" /></div>
          <header className="top-bar" data-cust-id="home:top-bar">
            <HomeCommunicationPads onOpenChats={onOpenChats} onOpenNotifications={onOpenNotifications} /><div className="home-profile-control"><button type="button" className="profile-orb" data-btn-key="home:more-profile" onClick={onOpenProfile} aria-label="Go to profile"><img src={logoUrl} alt="" /></button><span>Admin</span></div>
          </header>
          <section className="welcome-banner" data-cust-id="home:welcome-banner"><div className="welcome-copy" data-cust-id="home:welcome-copy"><h1 data-cust-id="home:welcome-title">Welcome back,</h1><p data-cust-id="home:welcome-sub">Ready to conquer the arena.</p></div></section>
          <section className="tournament-search-bar" data-btn-key="home:search" data-cust-id="home:search-bar"><Search size={18} /><input type="search" placeholder="Search tournaments or players..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} aria-label="Search tournaments or players" />{searchQuery && <button className="tournament-search-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">×</button>}{searchQuery && displayTournaments.length === 0 && !playerSearchLoading && playerResults.length === 0 && <span className="tournament-search-empty">No tournaments or players found</span>}</section>
        </div>
        {searchQuery.trim().length >= 2 && (playerSearchLoading || playerResults.length > 0) && <div className="home-player-search-results" role="listbox">{playerSearchLoading ? <span className="home-player-search-hint">Searching players…</span> : playerResults.map((player) => <button key={player.id} className="home-player-search-row" role="option" onClick={() => { onOpenPlayerProfile(player.id); setSearchQuery(''); }}><UserRound size={16} /><span className="home-player-search-name">{player.username}</span><small className="home-player-search-tier">{player.tier}</small></button>)}</div>}
        <nav className="game-filter-row" aria-label="Browse tournaments by game">{TOURNAMENT_GAMES.map((game) => { const buttonKey = `home:game-${game.value}`; return <button key={game.value} type="button" className="game-filter-button" data-btn-key={buttonKey} onClick={() => onOpenGame(game.value)} aria-label={`Show ${game.label} tournaments`}><span className="game-filter-icon"><TournamentGameArtwork game={game.value} /></span><span className="game-filter-label">{game.label}</span></button>; })}</nav>
        <section className="tournaments-section" data-cust-id="home:tournaments-section"><div className="section-heading" data-cust-id="home:section-heading"><h1 data-cust-id="home:tournaments-heading">UPCOMING TOURNAMENTS</h1><span className="tournament-list-count">{displayTournaments.length} EVENTS</span></div><div className="tournament-grid">{displayTournaments.map((tournament) => <TournamentCard key={tournament.id} tournament={tournament} media={media[tournament.id]} joined={joinedTournamentIds.includes(tournament.id)} usdRate={usdRate} onSelect={() => onSelectTournament(tournament.id, tournament.title, tournament.tournament_type)} />)}</div></section>
      </div>
      {moreOpen && <div className="home-more-menu" role="menu"><img className="home-more-banner" src={logoUrl} alt="Monarch Gaming menu" /><button className="home-more-close" aria-label="Close menu" onClick={() => setMoreOpen(false)}>×</button><div className="home-more-grid"><button className="home-more-tile profile" data-btn-key="home:more-profile" role="menuitem" aria-label="Open profile" onClick={() => { setMoreOpen(false); onOpenProfile(); }}><UserRound size={22} /><span>Profile</span></button><button className="home-more-tile settings" data-btn-key="home:more-settings" role="menuitem" aria-label="Open settings" onClick={() => { setMoreOpen(false); onOpenSettings(); }}><Shield size={22} /><span>Settings</span></button><button className="home-more-tile clan" data-btn-key="home:more-clan" role="menuitem" aria-label="Create clan" onClick={() => { setMoreOpen(false); onOpenClan(); }}><Crown size={22} /><span>Create Clan</span></button><button className="home-more-tile team" data-btn-key="home:more-team" role="menuitem" aria-label="Create team" onClick={() => { setMoreOpen(false); onOpenTeam(); }}><Users size={22} /><span>Create Team</span></button><button className="home-more-tile fct" data-btn-key="home:more-fct" role="menuitem" aria-label="Open FCT" onClick={() => { setMoreOpen(false); onOpenFct(); }}><Search size={22} /><span>FCT</span></button></div><div className="home-more-actions"><button className="home-more-wallet" data-btn-key="home:more-wallet" role="menuitem" onClick={() => { setMoreOpen(false); onOpenWallet(); }}><WalletCards size={17} /> Wallet</button><button className="home-more-leaderboard" data-btn-key="home:more-leaderboard" role="menuitem" onClick={() => { setMoreOpen(false); onOpenLeaderboard(); }}><Trophy size={17} /> Leaderboard</button></div></div>}
      <nav className="bottom-nav" data-cust-id="home:bottom-nav" aria-label="Main navigation">{theme.nav_items.filter((item) => item.visible && item.key !== 'tournaments' && item.key !== 'community').map((item) => { const isMore = item.key === 'profile'; const icon = isMore ? 'more' : item.key === 'wallet' ? 'live' : item.icon; const label = isMore ? 'More' : item.key === 'wallet' ? 'Live' : item.label; return <button className={`nav-item ${item.key === 'home' ? 'selected' : ''}`} data-btn-key={item.key === 'rewards' ? 'home:nav-rewards' : item.key === 'wallet' ? 'home:nav-live' : isMore ? 'home:nav-more' : undefined} key={item.key} onClick={isMore ? () => setMoreOpen((current) => !current) : item.key === 'rewards' ? onOpenRewards : item.key === 'wallet' ? onOpenLive : item.key === 'tournaments' ? () => document.querySelector('.tournaments-section')?.scrollIntoView({ behavior: 'smooth' }) : undefined}><NavIcon icon={icon} /><span>{label}</span></button>; })}<button className="nav-item" data-btn-key="home:nav-wallet" onClick={onOpenWallet}><WalletCards size={25} /><span>Wallet</span></button><button className="nav-item" data-btn-key="home:admin-chat" onClick={onOpenAdminChat}><Shield size={25} /><span>Admin</span></button></nav>
    </div>
  </main>;
}

function App() {
  const previewPage = new URLSearchParams(window.location.search).get('customizer-preview');
  const isCustomizerPreview = Boolean(previewPage);
  const previewViews = ['home', 'wallet', 'profile', 'privacy', 'notifications', 'notifications-center', 'clan', 'rewards', 'team', 'chats', 'admin-chat', 'join', 'solo', 'arena', 'live', 'directory', 'group-detail', 'leaderboard', 'game', 'fct'] as const;
  const initialView = previewPage && previewViews.includes(previewPage as typeof previewViews[number]) ? previewPage as typeof previewViews[number] : 'home';
  const [view, setView] = useState<typeof initialView>(initialView);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [selectedTournament, setSelectedTournament] = useState('');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | undefined>();
  const [selectedGroup, setSelectedGroup] = useState<{ type: 'clan' | 'team'; id: string } | null>(null);
  const [selectedGame, setSelectedGame] = useState<TournamentGame | ''>('');
  const [session, setSession] = useState<Session | null>(null);
  useInactivityLogout(Boolean(session));
  const [authLoading, setAuthLoading] = useState(true);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [customizations, setCustomizations] = useState<CustomizationMap>({});
  const [previewCustomization, setPreviewCustomization] = useState<PageCustomization | null>(null);
  const skipHistoryPush = useRef(true);

  useEffect(() => {
    const current = window.history.state as { view?: string; selectedPlayerId?: string; selectedTournamentId?: string; selectedTournament?: string; selectedGroup?: { type: 'clan' | 'team'; id: string } | null } | null;
    window.history.replaceState({ ...current, view: initialView, selectedPlayerId: undefined, selectedTournamentId: '', selectedTournament: '', selectedGroup: null }, '', window.location.href);
    const handlePopState = (event: PopStateEvent) => {
      const next = event.state as { view?: string; selectedPlayerId?: string; selectedTournamentId?: string; selectedTournament?: string; selectedGroup?: { type: 'clan' | 'team'; id: string } | null } | null;
      if (!next?.view || !previewViews.includes(next.view as typeof previewViews[number])) return;
      skipHistoryPush.current = true;
      setSelectedPlayerId(next.selectedPlayerId);
      setSelectedTournamentId(next.selectedTournamentId ?? '');
      setSelectedTournament(next.selectedTournament ?? '');
      setSelectedGroup(next.selectedGroup ?? null);
      setView(next.view as typeof initialView);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [initialView]);

  useEffect(() => {
    if (skipHistoryPush.current) { skipHistoryPush.current = false; return; }
    window.history.pushState({ view, selectedPlayerId, selectedTournamentId, selectedTournament, selectedGroup }, '', window.location.href);
  }, [view, selectedPlayerId, selectedTournamentId, selectedTournament, selectedGroup]);

  const openRewards = () => setView('rewards');

  const refreshAdminRole = async (userId: string | undefined) => {
    if (!userId) { setAdminRole(null); return; }
    const profile = await supabase.from('app_profiles').select('role').eq('id', userId).maybeSingle();
    const role = profile.data?.role;
    setAdminRole(isAdminRole(role) ? role : null);
  };

  useEffect(() => {
    const loadSession = async () => {
      const result = await supabase.auth.getSession();
      setSession(result.data.session);
      if (result.data.session && window.location.pathname === '/admin') await refreshAdminRole(result.data.session.user.id);
      setAuthLoading(false);
    };
    void loadSession();
    const subscription = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (window.location.pathname === '/admin') void refreshAdminRole(nextSession?.user.id);
    });
    return () => subscription.data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!isCustomizerPreview) return undefined;
    const receivePreview = (event: MessageEvent<{ type?: string; customization?: PageCustomization }>) => {
      if (event.origin !== window.location.origin || event.data?.type !== 'customizer-preview') return;
      if (event.data.customization) setPreviewCustomization(event.data.customization);
    };
    window.addEventListener('message', receivePreview);
    const announceReady = () => window.parent.postMessage({ type: 'customizer-preview-ready', ready: true }, window.location.origin);
    announceReady();
    const readyInterval = setInterval(announceReady, 1200);
    return () => {
      window.removeEventListener('message', receivePreview);
      clearInterval(readyInterval);
    };
  }, [isCustomizerPreview]);

  useEffect(() => {
    const loadCustomizations = async () => {
      const result = await supabase.from('page_customizations').select('*');
      if (!result.error && result.data) {
        const map: CustomizationMap = {};
        for (const row of result.data as Array<Partial<PageCustomization> & { id: string }>) {
          map[row.id] = {
            ...row,
            section_order: Array.isArray(row.section_order) ? (row.section_order as string[]) : [],
            element_overrides: (row.element_overrides && typeof row.element_overrides === 'object' && !Array.isArray(row.element_overrides)) ? row.element_overrides as ElementOverrides : {},
          } as PageCustomization;
        }
        setCustomizations(map);
      }
    };
    void loadCustomizations();
  }, []);

  const isSubAdminPath = window.location.pathname === '/sub-admin';
  const isAdminPath = window.location.pathname === '/admin' || isSubAdminPath;
  const pageKey: string = view;

  useEffect(() => {
    if (!session || isAdminPath) return;
    void (async () => {
      await initOneSignal();
      await tagUser(session.user.id);
    })();
  }, [session, isAdminPath]);
  const pageCustom = isCustomizerPreview ? (previewCustomization ?? customizations[pageKey]) : customizations[pageKey];

  const renderView = () => {
    if (view === 'solo') return <SoloTournamentEntryPage tournamentId={selectedTournamentId} tournamentName={selectedTournament} onJoined={() => setView('arena')} onNavigateHome={() => setView('home')} onNavigateProfile={() => setView('profile')} onOpenWallet={() => setView('wallet')} onOpenRewards={openRewards} />;
    if (view === 'rewards') return <RewardsPage onNavigateHome={() => setView('home')} onNavigateProfile={() => setView('profile')} onOpenWallet={() => setView('wallet')} />;
    if (view === 'join') return <JoinTournamentPage tournamentId={selectedTournamentId} tournamentName={selectedTournament} onJoined={() => { setView('arena'); }} onNavigateHome={() => setView('home')} onOpenProfile={() => setView('profile')} onOpenRewards={openRewards} onOpenLive={() => setView('chats')} />;
    if (view === 'arena') return <ArenaPage tournamentId={selectedTournamentId} tournamentName={selectedTournament} teamId="" teams={[]} onLeave={() => setView('home')} onOpenProfile={() => setView('profile')} onOpenRewards={openRewards} />;
    if (view === 'live') return <LiveTournamentsPage onNavigateHome={() => setView('home')} onOpenProfile={() => setView('profile')} onOpenRewards={openRewards} onSelectTournament={(tournamentId, tournamentName, tournamentType) => { setSelectedTournamentId(tournamentId); setSelectedTournament(tournamentName); setView(tournamentType === 'solo' ? 'solo' : 'join'); }} />;
    if (view === 'wallet') return <WalletPage onNavigateHome={() => setView('home')} onNavigateProfile={() => setView('profile')} onNavigateRewards={openRewards} />;
    if (view === 'fct') return <FctPage onBack={() => setView('home')} onOpenProfile={(playerId) => { setSelectedPlayerId(playerId); setView('profile'); }} onViewGroup={(type, id) => { setSelectedGroup({ type, id }); setView('group-detail'); }} />;
    if (view === 'directory') return <ClanTeamDirectoryPage onBack={() => setView('home')} onOpenClan={() => setView('clan')} onOpenTeam={() => setView('team')} onOpenPlayerProfile={(playerId) => { setSelectedPlayerId(playerId); setView('profile'); }} onViewGroup={(type, id) => { setSelectedGroup({ type, id }); setView('group-detail'); }} />;
    if (view === 'group-detail' && selectedGroup) return <ClanTeamDetailPage groupType={selectedGroup.type} groupId={selectedGroup.id} onBack={() => setView('directory')} onOpenProfile={(playerId) => { setSelectedPlayerId(playerId); setView('profile'); }} />;
    if (view === 'leaderboard') return <LeaderboardPage onBack={() => setView('home')} onOpenProfile={(playerId) => { setSelectedPlayerId(playerId); setView('profile'); }} />;
    if (view === 'game' && selectedGame) return <GameTournamentsPage game={selectedGame} onBack={() => setView('home')} onSelectTournament={(tournamentId, tournamentName, tournamentType) => { setSelectedTournamentId(tournamentId); setSelectedTournament(tournamentName); setView(tournamentType === 'solo' ? 'solo' : 'join'); }} />;
        if (view === 'profile') return <ProfilePage playerId={selectedPlayerId} onNavigateHome={() => setView('home')} onOpenWallet={() => setView('wallet')} onOpenRewards={openRewards} onNavigateSettings={() => setView('privacy')} onOpenNotificationSettings={() => setView('notifications')} onOpenPlayerProfile={(playerId) => { setSelectedPlayerId(playerId); setView('profile'); }} onOpenTeam={() => setView('team')} onOpenClan={() => setView('clan')} onViewGroup={(type, id) => { setSelectedGroup({ type, id }); setView('group-detail'); }} />;
    if (view === 'notifications-center') return <NotificationCenterPage onNavigateHome={() => setView('home')} onNavigateChats={() => setView('chats')} onNavigateRewards={openRewards} onNavigateProfile={() => setView('profile')} onOpenPrivateChat={(playerId) => { setSelectedPlayerId(playerId); setView('chats'); }} onSelectTournament={(tournamentId, tournamentName) => { setSelectedTournamentId(tournamentId); setSelectedTournament(tournamentName); setView('join'); }} />;
    if (view === 'notifications') return <NotificationSettingsPage onNavigateHome={() => setView('home')} onNavigateProfile={() => setView('profile')} onOpenWallet={() => setView('wallet')} onOpenRewards={openRewards} />;
    if (view === 'privacy') return <PrivacySettingsPage onNavigateHome={() => setView('home')} onNavigateProfile={() => setView('profile')} onOpenWallet={() => setView('wallet')} onOpenRewards={openRewards} />;
    if (view === 'clan') return <ClanWarRoomPage onNavigateHome={() => setView('home')} onNavigateProfile={() => setView('profile')} onOpenWallet={() => setView('wallet')} onOpenRewards={openRewards} />;
    if (view === 'team') return <MyTeamPage onNavigateHome={() => setView('home')} onNavigateProfile={() => setView('profile')} onOpenWallet={() => setView('wallet')} onOpenRewards={openRewards} />;
    if (view === 'admin-chat') return <AdminChatPage onBack={() => setView('home')} />;
    if (view === 'chats') return <ChatsPage onBack={() => { if (selectedPlayerId) setSelectedPlayerId(undefined); else setView('home'); }} onOpenPlayerProfile={(playerId) => { setSelectedPlayerId(playerId); setView('profile'); }} onOpenPrivateChat={(playerId) => { setSelectedPlayerId(playerId); setView('chats'); }} privateFriendId={selectedPlayerId} onOpenRewards={openRewards} />;
    return <HomePage onOpenFct={() => setView('fct')} onOpenWallet={() => setView('wallet')} onOpenProfile={() => setView('profile')} onOpenSettings={() => setView('privacy')} onOpenClan={() => setView('clan')} onOpenTeam={() => setView('team')} onOpenRewards={openRewards} onOpenChats={() => setView('chats')} onOpenNotifications={() => setView('notifications-center')} onOpenAdminChat={() => setView('admin-chat')} onOpenLive={() => setView('live')} onSelectTournament={(tournamentId, tournamentName, tournamentType) => { setSelectedTournamentId(tournamentId); setSelectedTournament(tournamentName); setView(tournamentType === 'solo' ? 'solo' : 'join'); }} onOpenPlayerProfile={(playerId) => { setSelectedPlayerId(playerId); setView('profile'); }} onOpenLeaderboard={() => setView('leaderboard')} onOpenGame={(game) => { setSelectedGame(game); setView('game'); }} />;
  };

  if (authLoading) return <LogoProvider><main className="auth-stage"><div className="command-loading">Opening secure session…</div></main></LogoProvider>;
  if (window.location.pathname === '/reset-password') return <LogoProvider><ResetPasswordPage /></LogoProvider>;
  if (isAdminPath && !session) return <LogoProvider><AdminAuthPage variant={isSubAdminPath ? 'sub-admin' : 'admin'} onAuthenticated={async (role) => { const result = await supabase.auth.getSession(); setSession(result.data.session); setAdminRole(role); }} onBack={() => { window.location.pathname = '/'; }} /></LogoProvider>;
  if (isAdminPath && session && !adminRole) return <LogoProvider><main className="auth-stage"><div className="auth-card"><div className="auth-kicker"><Shield size={16} /> Owner access required</div><h2>This workspace is restricted.</h2><p className="auth-copy">Your player account can use the public tournament app, but only the owner or an approved admin can open Monarch Command.</p><button className="auth-submit" onClick={() => { void supabase.auth.signOut(); }}>Sign out</button></div></main></LogoProvider>;
  if (isAdminPath && adminRole === 'sub_admin') return <LogoProvider><SubAdminDashboard /></LogoProvider>;
  if (isAdminPath && adminRole) return <LogoProvider><AdminDashboard role={adminRole} /></LogoProvider>;
  if (!session && !isCustomizerPreview) return <LogoProvider><CustomizationContext.Provider value={customizations}><AuthPage onAuthenticated={async () => { const result = await supabase.auth.getSession(); setSession(result.data.session); }} /></CustomizationContext.Provider></LogoProvider>;
  return <LogoProvider><CustomizationContext.Provider value={customizations}>
    {pageCustom && <ElementOverridesApplier pageKey={pageKey} overrides={pageCustom.element_overrides ?? {}} />}
    {pageCustom && (pageCustom.background_type !== 'image' || pageCustom.background_url) ? <PageBackground customization={pageCustom}>{renderView()}</PageBackground> : renderView()}
    <PushPromptPopup userId={session?.user.id} />
  </CustomizationContext.Provider></LogoProvider>;
}
export default App;
