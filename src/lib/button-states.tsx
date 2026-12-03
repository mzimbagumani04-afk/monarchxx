import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import '@/admin/button-controls.css';

export type ButtonState = {
  id: string;
  button_key: string;
  label: string;
  page: string;
  is_enabled: boolean;
  sort_order: number;
};

type ButtonStateMap = Record<string, boolean>;

type ButtonStateContextValue = {
  states: ButtonStateMap;
  isDisabled: (key: string) => boolean;
  comingSoonToast: string | null;
  dismissToast: () => void;
};

const ButtonStateContext = createContext<ButtonStateContextValue>({
  states: {},
  isDisabled: () => false,
  comingSoonToast: null,
  dismissToast: () => {},
});

export function ButtonStateProvider({ children }: { children: ReactNode }) {
  const [states, setStates] = useState<ButtonStateMap>({});
  const [comingSoonToast, setComingSoonToast] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const { data, error } = await supabase
        .from('app_button_states')
        .select('button_key, is_enabled');
      if (error || !data) return;
      const map: ButtonStateMap = {};
      for (const row of data as Array<{ button_key: string; is_enabled: boolean }>) {
        map[row.button_key] = row.is_enabled;
      }
      setStates(map);
    };
    void load();

    const channel = supabase
      .channel('app-button-states')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_button_states' },
        () => { void load(); }
      )
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, []);

  const isDisabled = useCallback(
    (key: string) => states[key] === false,
    [states]
  );

  const dismissToast = useCallback(() => setComingSoonToast(null), []);

  useEffect(() => {
    if (!comingSoonToast) return undefined;
    const timeout = window.setTimeout(() => setComingSoonToast(null), 1000);
    return () => window.clearTimeout(timeout);
  }, [comingSoonToast]);

  // Global click interceptor: if a button with data-btn-key is disabled, show "Coming soon"
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      const clicked = event.target as HTMLElement;
      const target = clicked.closest('[data-btn-key]') as HTMLElement | null;
      const key = target?.getAttribute('data-btn-key');
      const disabled = Boolean(key && states[key] === false);
      if (!disabled) return;
      const blockedTarget = target ?? (clicked.closest('button') as HTMLElement | null);
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      setComingSoonToast('Coming soon');
      blockedTarget?.classList.add('btn-coming-soon-flash');
      if (blockedTarget) setTimeout(() => blockedTarget.classList.remove('btn-coming-soon-flash'), 600);
    };
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [states]);

  return (
    <ButtonStateContext.Provider value={{ states, isDisabled, comingSoonToast, dismissToast }}>
      {children}
      {comingSoonToast && <div className="btn-coming-soon-toast" role="status" aria-live="polite">{comingSoonToast}</div>}
    </ButtonStateContext.Provider>
  );
}

export function useButtonStates() {
  return useContext(ButtonStateContext);
}
