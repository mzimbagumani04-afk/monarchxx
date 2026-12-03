import { useState } from 'react';
import { LogOut, MessageCircle, Radio, Shield, Trophy, Users, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useLogo } from '@/lib/logo-context';
import CreateTournamentPage from '@/admin/CreateTournamentPage';
import StaffChatInbox from '@/admin/StaffChatInbox';
import TournamentLivePage from '@/admin/TournamentLivePage';
import SubAdminWalletPage from '@/SubAdminWalletPage';
import SubAdminPlayersPage from '@/SubAdminPlayersPage';
import type { PageName } from '@/admin/types';

const battlefieldImage = 'https://images.pexels.com/photos/10932512/pexels-photo-10932512.jpeg?auto=compress&cs=tinysrgb&h=650&w=940';

const navItems: [PageName, typeof Trophy][] = [
  ['Tournament Live', Radio],
  ['Create Tournament', Trophy],
  ['Wallet', Wallet],
  ['Players', Users],
  ['Player Chat', MessageCircle],
];

function SubAdminDashboard() {
  const logoUrl = useLogo();
  const [activePage, setActivePage] = useState<PageName>('Tournament Live');
  const [notice, setNotice] = useState('');

  const renderPage = () => {
    switch (activePage) {
      case 'Tournament Live': return <TournamentLivePage canDisburse={false} viewerRole="sub_admin" />;
      case 'Create Tournament': return <CreateTournamentPage subAdmin onCancel={() => setActivePage('Tournament Live')} onCreated={(message) => { setNotice(message ?? ''); setActivePage('Tournament Live'); }} />;
      case 'Wallet': return <SubAdminWalletPage />;
      case 'Players': return <SubAdminPlayersPage />;
      case 'Player Chat': return <StaffChatInbox viewerRole="sub_admin" />;
      default: return null;
    }
  };

  return <main className="command-stage" style={{ backgroundImage: `url(${battlefieldImage})` }}>
    <div className="command-overlay" />
    <header className="command-topbar">
      <div className="command-brand"><div className="command-logo"><img src={logoUrl} alt="Monarch Gaming" /></div><div><h1>Monarch Command</h1><p>Sub-Admin <span>•</span> Tournament Desk</p></div></div>
      <div className="owner-status"><Shield size={18} /><span><b>Sub-Admin Mode</b><small>Active</small></span><em>Online</em></div>
    </header>
    <div className="command-layout">
      <aside className="command-sidebar">
        <div className="command-nav-label">Navigation</div>
        <nav>{navItems.map(([label, Icon]) => <button key={label} className={`command-nav-item ${activePage === label ? 'selected' : ''}`} onClick={() => setActivePage(label)}><Icon size={19} /> {label}</button>)}</nav>
        <button className="command-logout" onClick={() => { void supabase.auth.signOut().then(() => { window.location.pathname = '/'; }); }}><LogOut size={18} /> Sign out</button>
      </aside>
      <section className="command-content">
        <div className="command-heading"><div><h2>{activePage}</h2><p>Sub-Admin <span>•</span> Monarch Gaming</p></div></div>
        {notice && <div className="sa-notice" role="status">{notice}</div>}
        <div className="admin-page-container">{renderPage()}</div>
      </section>
    </div>
    <footer className="command-footer">Monarch Gaming <span>•</span> Sub-Admin Panel</footer>
  </main>;
}

export default SubAdminDashboard;
