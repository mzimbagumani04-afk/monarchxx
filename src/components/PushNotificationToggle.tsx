import { useEffect, useState } from 'react';
import { BellOff, BellRing, Loader2 } from 'lucide-react';
import { getPushPermissionState, initOneSignal, isPushEnabled, subscribeToPush, unsubscribeFromPush, tagUser, type PushPermissionState } from '@/lib/onesignal';

type Props = { userId?: string };

export default function PushNotificationToggle({ userId }: Props) {
  const [state, setState] = useState<PushPermissionState>('default');
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const refresh = async () => {
    const [perm, on] = await Promise.all([getPushPermissionState(), isPushEnabled()]);
    setState(perm);
    setEnabled(on);
  };

  useEffect(() => { void (async () => { await initOneSignal(); await refresh(); })(); }, []);

  const handleEnable = async () => {
    setBusy(true); setNotice('');
    const result = await subscribeToPush();
    setBusy(false);
    if (result) {
      if (userId) await tagUser(userId);
      setNotice('Push notifications enabled. You will receive alerts even when the app is closed.');
    } else {
      const perm = await getPushPermissionState();
      setState(perm);
      if (perm === 'denied') setNotice('Notifications are blocked in your browser settings. Please allow them manually.');
      else setNotice('Could not enable notifications. Please try again.');
    }
    void refresh();
  };

  const handleDisable = async () => {
    setBusy(true); setNotice('');
    await unsubscribeFromPush();
    setBusy(false);
    setNotice('Push notifications disabled.');
    void refresh();
  };

  const unsupported = state === 'unsupported';
  const denied = state === 'denied';
  const isOn = enabled || state === 'granted';

  return <div className="push-settings-row">
    <span className="notification-toggle-icon gold-toggle"><BellRing size={23} /></span>
    <span className="notification-toggle-copy">
      <strong>Push Notifications</strong>
      <small>{unsupported ? 'Push is not supported on this device.' : denied ? 'Blocked in browser settings. Allow notifications to use this.' : isOn ? 'Active — alerts arrive even when the app is closed.' : 'Get alerts even when the app is closed.'}</small>
    </span>
    {unsupported ? (
      <span className="push-settings-unsupported"><BellOff size={18} /> N/A</span>
    ) : denied ? (
      <span className="push-settings-denied">Blocked</span>
    ) : isOn ? (
      <button className="push-settings-btn off" onClick={handleDisable} disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : 'On'}</button>
    ) : (
      <button className="push-settings-btn on" onClick={handleEnable} disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : 'Enable'}</button>
    )}
    {notice && <p className="push-settings-notice">{notice}</p>}
  </div>;
}
