import { useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

const DELETE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-player-account`;
const CONFIRMATION_CODE = '9808175959086';

type Props = {
  player: { id: string; display_name: string };
  onClose: () => void;
  onDeleted: (playerId: string) => void;
};

export default function DeletePlayerAccountModal({ player, onClose, onDeleted }: Props) {
  const [code, setCode] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const codeMatches = code.trim() === CONFIRMATION_CODE;

  const confirmDelete = async () => {
    if (!codeMatches || deleting) return;
    setDeleting(true);
    setError('');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) { setError('Your session has expired. Sign in again.'); return; }
      const response = await fetch(DELETE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: player.id, confirmation_code: code.trim() }),
      });
      const payload = (await response.json().catch(() => null)) as { success?: unknown; error?: unknown } | null;
      if (!response.ok || payload?.success !== true) {
        setError(typeof payload?.error === 'string' ? payload.error : 'The player account could not be deleted.');
        return;
      }
      onDeleted(player.id);
    } catch {
      setError('The player account could not be deleted. Check your connection and try again.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="command-modal-backdrop">
      <div className="command-modal pp-confirm-modal" style={{ width: 'min(100% - 32px, 460px)' }}>
        <button className="modal-close" onClick={() => { if (!deleting) onClose(); }}><X size={17} /></button>
        <div className="modal-icon"><Trash2 size={21} /></div>
        <h3>Delete Player Account</h3>
        <div className="wipe-confirm-warning" style={{ margin: '0 0 1rem', padding: '1rem', border: '1px solid #c84a3e', borderRadius: '9px', background: 'rgba(200,74,62,.1)', color: '#f0a59a', fontSize: '12px', lineHeight: '1.5', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
          <AlertTriangle size={20} style={{ flex: 'none', color: '#ef6b5e', marginTop: '1px' }} />
          <span><strong style={{ color: '#ef6b5e' }}>This cannot be undone.</strong> {player.display_name}'s login and player profile will be permanently removed. They will need to create a new account to use the app again.</span>
        </div>
        <label className="pp-wallet-field">Enter the confirmation code
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={code}
            onChange={(e) => { setCode(e.target.value); setError(''); }}
            placeholder="Confirmation code"
            disabled={deleting}
          />
        </label>
        {error && <div className="wipe-error" style={{ marginBottom: '0.75rem' }}>{error}</div>}
        <div className="modal-buttons">
          <button onClick={onClose} disabled={deleting}>Cancel</button>
          <button className="wipe-confirm-btn" onClick={() => void confirmDelete()} disabled={!codeMatches || deleting}>
            {deleting ? <><Loader2 size={15} className="spin" /> Deleting…</> : <><Trash2 size={15} /> Delete Account</>}
          </button>
        </div>
      </div>
    </div>
  );
}
