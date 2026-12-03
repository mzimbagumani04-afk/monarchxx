import { useState } from 'react';
import { Copy, Coins, Download, Share2, UserRound, Users, X } from 'lucide-react';

export type ReferredUser = {
  username: string;
  player_id: string | null;
  earnings: number;
  joined_at: string;
  withdrawal_count: number;
};

type Props = {
  code: string;
  isActive: boolean;
  totalEarnings: number;
  referredCount: number;
  referredUsers: ReferredUser[];
  onClose: () => void;
};

const REFERRAL_BASE_URL = 'https://www.mediafire.com/file/3g7vvkhvn83v0jm/app-release.apk/file';

export default function ReferralLinkModal({ code, isActive, totalEarnings, referredCount, referredUsers, onClose }: Props) {
  const [copied, setCopied] = useState(false);
  const link = `${REFERRAL_BASE_URL}?ref=${code}`;
  const withdrawals = referredUsers.reduce((sum, u) => sum + u.withdrawal_count, 0);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="ref-modal-backdrop" onClick={onClose}>
      <div className="ref-modal" role="dialog" aria-modal="true" aria-labelledby="ref-modal-title" onClick={(e) => e.stopPropagation()}>
        <header className="ref-modal-head">
          <div>
            <span className="ref-modal-eyebrow"><Share2 size={14} /> Referral Program</span>
            <h3 id="ref-modal-title">Invite Players</h3>
          </div>
          <button className="ref-modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>

        <p className="ref-modal-copy">Share your invitation link. When someone downloads the app and registers through it, you earn 3.5% of their withdrawals (requires 4+ tournaments that month).</p>

        <label className="ref-modal-label" htmlFor="ref-link-input">Your invitation link</label>
        <div className="ref-link-row">
          <input id="ref-link-input" readOnly value={link} onClick={(e) => e.currentTarget.select()} />
          <button className="ref-copy-btn" onClick={() => void copyLink()}><Copy size={15} /> {copied ? 'Copied!' : 'Copy'}</button>
        </div>
        <span className="ref-modal-code">Referral code: <b>{code}</b></span>
        <span className={`ref-modal-status ${isActive ? 'active' : 'inactive'}`}>{isActive ? 'Active' : 'Inactive'}</span>

        <div className="ref-stats">
          <div className="ref-stat"><span>Earnings <Coins size={14} /></span><strong>R{totalEarnings.toLocaleString()}</strong></div>
          <div className="ref-stat"><span>Referred <Users size={14} /></span><strong>{referredCount}</strong></div>
          <div className="ref-stat"><span>Withdrawals <Download size={14} /></span><strong>{withdrawals}</strong></div>
        </div>

        <h4 className="ref-users-title">Referred players</h4>
        {referredUsers.length === 0 ? (
          <p className="ref-users-empty">No one has registered through your link yet.</p>
        ) : (
          <div className="ref-users-list">
            {referredUsers.map((u) => (
              <div key={u.player_id ?? u.username} className="ref-user-row">
                <UserRound size={14} />
                <span>{u.username}</span>
                <small>{u.earnings > 0 ? `R${u.earnings.toLocaleString()}` : 'No earnings yet'}</small>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
