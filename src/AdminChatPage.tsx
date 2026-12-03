import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import AdminChatThread from '@/components/AdminChatThread';
import '@/admin/staff-chat.css';

type Props = { onBack: () => void };

export default function AdminChatPage({ onBack }: Props) {
  const [userId, setUserId] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      const session = await supabase.auth.getSession();
      if (!active) return;
      setUserId(session.data.session?.user.id ?? null);
      setChecked(true);
    };
    void loadSession();
    return () => { active = false; };
  }, []);

  return <main className="admin-chat-page">
    <header className="admin-chat-page-header">
      <button type="button" onClick={onBack} aria-label="Back"><ArrowLeft size={20} /></button>
      <div>
        <h1>Monarch Admin</h1>
        <p>Message the Monarch team about tournaments, results and your wallet.</p>
      </div>
    </header>
    {!checked ? <p className="staff-chat-note">Opening your chat…</p>
    : userId ? <AdminChatThread playerId={userId} viewerId={userId} viewerRole="player" title="Monarch Admin Chat" />
    : <p className="staff-chat-note">Sign in to chat with the Monarch team.</p>}
  </main>;
}
