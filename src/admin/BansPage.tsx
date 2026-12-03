import { Shield, UserRound, X } from 'lucide-react';
import type { AdminUser } from './types';

type Props = {
  users: AdminUser[];
  unbanUser: (user: AdminUser) => void;
};

export default function BansPage({ users, unbanUser }: Props) {
  const banned = users.filter((u) => u.status === 'banned');
  const shadowed = users.filter((u) => u.status === 'shadow_banned');

  return <div className="bans-page">
    <div className="bans-section">
      <div className="page-table-header"><h3>Banned Users</h3><span>{banned.length} banned</span></div>
      {banned.length === 0 ? <div className="empty-state"><Shield size={28} /><p>No banned users.</p></div> : <div className="ban-cards">{banned.map((user) => <div className="ban-card red" key={user.id}>
        <span className="risk-avatar-sm">{user.display_name.slice(0, 2).toUpperCase()}</span>
        <div className="ban-card-copy"><b>{user.display_name}</b><small>Banned {user.banned_at ? new Date(user.banned_at).toLocaleDateString() : 'recently'}</small><p>{user.ban_reason ?? 'No reason specified'}</p></div>
        <button onClick={() => unbanUser(user)}><X size={14} /> Unban</button>
      </div>)}</div>}
    </div>
    <div className="bans-section">
      <div className="page-table-header"><h3>Shadow Banned Users</h3><span>{shadowed.length} shadowed</span></div>
      {shadowed.length === 0 ? <div className="empty-state"><UserRound size={28} /><p>No shadow-banned users.</p></div> : <div className="ban-cards">{shadowed.map((user) => <div className="ban-card amber" key={user.id}>
        <span className="risk-avatar-sm">{user.display_name.slice(0, 2).toUpperCase()}</span>
        <div className="ban-card-copy"><b>{user.display_name}</b><small>Shadow banned {user.banned_at ? new Date(user.banned_at).toLocaleDateString() : 'recently'}</small><p>{user.ban_reason ?? 'No reason specified'}</p></div>
        <button onClick={() => unbanUser(user)}><X size={14} /> Remove</button>
      </div>)}</div>}
    </div>
  </div>;
}
