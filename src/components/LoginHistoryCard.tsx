import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import './login-history.css';

type LoginEntry = { id: string; signed_in_at: string; portal: 'player' | 'admin'; user_agent: string | null };

const PORTAL_LABELS: Record<LoginEntry['portal'], string> = { player: 'Player app', admin: 'Admin workspace' };

function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  return /Android|iPhone|iPad|Mobile/i.test(userAgent) ? 'Mobile' : 'Desktop';
}

export default function LoginHistoryCard() {
  const [entries, setEntries] = useState<LoginEntry[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const load = async () => {
      const result = await supabase
        .from('login_history')
        .select('id, signed_in_at, portal, user_agent')
        .order('signed_in_at', { ascending: false })
        .limit(10);
      if (result.error || !Array.isArray(result.data)) {
        setStatus('error');
        return;
      }
      setEntries(result.data as LoginEntry[]);
      setStatus('ready');
    };
    void load();
  }, []);

  return (
    <section className="login-history-card">
      <header>
        <History size={18} />
        <h3>Recent sign-ins</h3>
      </header>
      {status === 'loading' && <p className="login-history-note">Loading sign-in history…</p>}
      {status === 'error' && <p className="login-history-note">Sign-in history could not be loaded.</p>}
      {status === 'ready' && entries.length === 0 && <p className="login-history-note">No sign-ins recorded yet.</p>}
      {status === 'ready' && entries.length > 0 && <ul>
        {entries.map((entry) => <li key={entry.id}>
          <span className="login-history-when">{new Date(entry.signed_in_at).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          <span className="login-history-detail">{PORTAL_LABELS[entry.portal]} · {deviceLabel(entry.user_agent)}</span>
        </li>)}
      </ul>}
    </section>
  );
}
