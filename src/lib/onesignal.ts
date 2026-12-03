declare global {
  interface Window {
    OneSignal?: OneSignalNamespace;
  }
}

type OneSignalNamespace = {
  init: (options: Record<string, unknown>) => Promise<void>;
  isPushNotificationsSupported: () => boolean;
  isPushNotificationsEnabled: () => Promise<boolean>;
  getNotificationPermission: () => Promise<NotificationPermission>;
  setSubscription: (subscribe: boolean) => Promise<void>;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
  sendTag: (key: string, value: string) => Promise<void>;
  sendTags: (tags: Record<string, string>) => Promise<void>;
  getUserId: () => Promise<string | null | undefined>;
  showSlidedownPrompt: (options?: Record<string, unknown>) => Promise<void>;
};

export const ONESIGNAL_APP_ID = '9d282bba-4640-4914-8d96-02abf0632d5b';
const DISMISS_KEY = 'onesignal-prompt-dismissed';
const ENABLED_KEY = 'onesignal-push-enabled';
const SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
let loadPromise: Promise<void> | null = null;

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function isOneSignalLoaded(): boolean {
  return typeof window.OneSignal !== 'undefined';
}

function loadOneSignalScript(): Promise<void> {
  if (isOneSignalLoaded()) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<void>((resolve) => {
    if (typeof document === 'undefined') { resolve(); return; }
    const existing = document.querySelector(`script[src="${SDK_URL}"]`);
    if (existing) { resolve(); return; }
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.body.appendChild(script);
  });
  return loadPromise;
}

export async function getPushPermissionState(): Promise<PushPermissionState> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'default';
}

export async function isPushEnabled(): Promise<boolean> {
  if (!isOneSignalLoaded()) return false;
  await loadOneSignalScript();
  if (!isOneSignalLoaded()) return false;
  try {
    return await window.OneSignal!.isPushNotificationsEnabled();
  } catch {
    return false;
  }
}

export async function initOneSignal(): Promise<void> {
  await loadOneSignalScript();
  if (!isOneSignalLoaded()) return;
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
  try {
    await window.OneSignal!.init({
      appId: ONESIGNAL_APP_ID,
      allowLocalhostAsSecureOrigin: true,
      welcomeNotification: { title: 'Monarch Gaming', message: 'You are now subscribed to live alerts.' },
      notifyButton: { enable: false },
      promptOptions: {
        slidedown: {
          prompts: [
            {
              type: 'push',
              autoPrompt: false,
              text: {
                actionMessage: 'Get instant alerts for tournament starts, friend requests, messages, and prizes — even when the app is closed.',
                acceptButton: 'Allow Notifications',
                cancelButton: 'Not Now',
              },
            },
          ],
        },
      },
    });
  } catch {
    // init errors are non-fatal — user can retry
  }
}

export function shouldShowPrompt(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) !== '1';
  } catch {
    return true;
  }
}

export function dismissPrompt(): void {
  try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
}

export function setEnabledFlag(enabled: boolean): void {
  try { localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0'); } catch { /* ignore */ }
}

export function getEnabledFlag(): boolean {
  try { return localStorage.getItem(ENABLED_KEY) === '1'; } catch { return false; }
}

export async function subscribeToPush(): Promise<boolean> {
  if (!isOneSignalLoaded()) return false;
  await loadOneSignalScript();
  if (!isOneSignalLoaded()) return false;
  try {
    await window.OneSignal!.showSlidedownPrompt();
    const enabled = await window.OneSignal!.isPushNotificationsEnabled();
    setEnabledFlag(enabled);
    return enabled;
  } catch {
    return false;
  }
}

export async function unsubscribeFromPush(): Promise<boolean> {
  if (!isOneSignalLoaded()) return false;
  await loadOneSignalScript();
  if (!isOneSignalLoaded()) return false;
  try {
    await window.OneSignal!.setSubscription(false);
    setEnabledFlag(false);
    return true;
  } catch {
    return false;
  }
}

export async function tagUser(userId: string, role?: string): Promise<void> {
  if (!isOneSignalLoaded()) return;
  await loadOneSignalScript();
  if (!isOneSignalLoaded()) return;
  try {
    await window.OneSignal!.sendTags({ user_id: userId, role: role ?? 'player' });
  } catch { /* non-fatal */ }
}

export async function getOneSignalPlayerId(): Promise<string | null> {
  if (!isOneSignalLoaded()) return null;
  await loadOneSignalScript();
  if (!isOneSignalLoaded()) return null;
  try {
    return (await window.OneSignal!.getUserId()) ?? null;
  } catch {
    return null;
  }
}

export {};
