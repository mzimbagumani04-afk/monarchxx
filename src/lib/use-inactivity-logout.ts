import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export const INACTIVITY_LIMIT_MINUTES = 30;
export const TIMEOUT_NOTICE_KEY = 'monarch-session-timed-out';

const INACTIVITY_LIMIT_MS = INACTIVITY_LIMIT_MINUTES * 60 * 1000;
const CHECK_INTERVAL_MS = 15 * 1000;
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const;

export function useInactivityLogout(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return undefined;

    let lastActivity = Date.now();
    const markActive = () => { lastActivity = Date.now(); };
    const expireIfIdle = () => {
      if (Date.now() - lastActivity < INACTIVITY_LIMIT_MS) return;
      sessionStorage.setItem(TIMEOUT_NOTICE_KEY, '1');
      void supabase.auth.signOut();
    };

    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, markActive, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', expireIfIdle);
    const interval = window.setInterval(expireIfIdle, CHECK_INTERVAL_MS);

    return () => {
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, markActive, { capture: true }));
      document.removeEventListener('visibilitychange', expireIfIdle);
      window.clearInterval(interval);
    };
  }, [enabled]);
}
