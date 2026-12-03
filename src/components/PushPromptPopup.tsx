import { useEffect, useState } from 'react';
import { Bell, BellRing, X } from 'lucide-react';
import { getPushPermissionState, subscribeToPush, tagUser, shouldShowPrompt, dismissPrompt, isPushEnabled, type PushPermissionState } from '@/lib/onesignal';
import './push-prompt.css';

type Props = {
  userId?: string;
  onEnabled?: () => void;
};

export default function PushPromptPopup({ userId, onEnabled }: Props) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<PushPermissionState>('default');

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const permission = await getPushPermissionState();
      if (cancelled) return;
      setState(permission);
      if (permission === 'granted') return;
      if (permission === 'denied') return;
      if (!shouldShowPrompt()) return;
      const alreadyEnabled = await isPushEnabled();
      if (alreadyEnabled) return;
      const delay = setTimeout(() => { if (!cancelled) setVisible(true); }, 4000);
      return () => clearTimeout(delay);
    };
    void check();
    return () => { cancelled = true; };
  }, []);

  const handleAllow = async () => {
    setBusy(true);
    const enabled = await subscribeToPush();
    setBusy(false);
    setVisible(false);
    if (enabled && userId) await tagUser(userId);
    if (enabled) onEnabled?.();
  };

  const handleNotNow = () => {
    dismissPrompt();
    setVisible(false);
  };

  if (!visible || state === 'granted' || state === 'denied' || state === 'unsupported') return null;

  return <div className="push-prompt-overlay" role="dialog" aria-label="Enable push notifications">
    <div className="push-prompt-card">
      <button className="push-prompt-close" onClick={handleNotNow} aria-label="Dismiss"><X size={16} /></button>
      <div className="push-prompt-icon"><BellRing size={32} /></div>
      <h2>Stay in the fight</h2>
      <p>Enable push notifications to get alerts for tournament starts, friend requests, clan invites, messages, and prize updates — even when the app is closed.</p>
      <div className="push-prompt-buttons">
        <button className="push-prompt-deny" onClick={handleNotNow} disabled={busy}>Not Now</button>
        <button className="push-prompt-allow" onClick={handleAllow} disabled={busy}><Bell size={17} /> {busy ? 'Subscribing…' : 'Allow Notifications'}</button>
      </div>
    </div>
  </div>;
}
