import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { PROCESSING_WINDOWS_KEY, parseProcessingWindows, processingStatus, type ProcessingWindow } from '@/lib/processing-windows';

export function useProcessingWindows() {
  const [windows, setWindows] = useState<ProcessingWindow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const result = await supabase.from('admin_settings').select('value').eq('key', PROCESSING_WINDOWS_KEY).maybeSingle();
      if (cancelled) return;
      if (result.error) {
        setFailed(true);
      } else {
        setFailed(false);
        setWindows(parseProcessingWindows(result.data?.value));
      }
      setLoading(false);
    };
    void load();
    const channel = supabase
      .channel(`processing-windows-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_settings', filter: `key=eq.${PROCESSING_WINDOWS_KEY}` }, () => void load())
      .subscribe();
    const tick = window.setInterval(() => setNow(new Date()), 30000);
    return () => {
      cancelled = true;
      window.clearInterval(tick);
      void supabase.removeChannel(channel);
    };
  }, []);

  const status = useMemo(() => (windows ? processingStatus(windows, now) : null), [windows, now]);

  return { windows, status, failed, loading };
}
