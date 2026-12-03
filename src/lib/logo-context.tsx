import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';

const DEFAULT_LOGO = '/IMG-20261025-WA6137.jpg';

type LogoContextValue = {
  logoUrl: string;
  loading: boolean;
};

const LogoContext = createContext<LogoContextValue>({ logoUrl: DEFAULT_LOGO, loading: true });

export function LogoProvider({ children }: { children: ReactNode }) {
  const [logoUrl, setLogoUrl] = useState(DEFAULT_LOGO);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const result = await supabase.from('admin_settings').select('value').eq('key', 'logo_url').maybeSingle();
      if (!result.error && result.data) {
        const url = (result.data as { value: string }).value;
        if (url) setLogoUrl(url);
      }
      setLoading(false);
    };
    void load();

    const channel = supabase
      .channel('logo-settings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_settings', filter: 'key=eq.logo_url' }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  return <LogoContext.Provider value={{ logoUrl, loading }}>{children}</LogoContext.Provider>;
}

export function useLogo(): string {
  const { logoUrl } = useContext(LogoContext);
  return logoUrl;
}
