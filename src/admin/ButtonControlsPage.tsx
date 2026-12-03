import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { Power, Search, Loader2, Check, AlertCircle } from 'lucide-react';
import type { ButtonState } from '@/lib/button-states';
import './button-controls.css';

type GroupedStates = Record<string, ButtonState[]>;

export default function ButtonControlsPage({ onNotice }: { onNotice: (msg: string) => void }) {
  const [states, setStates] = useState<ButtonState[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('app_button_states')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) { onNotice('Failed to load button states.'); return; }
    setStates((data as ButtonState[]) ?? []);
    setLoading(false);
  }, [onNotice]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel('admin-button-states')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_button_states' },
        () => { void load(); }
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  const toggle = async (key: string, currentEnabled: boolean) => {
    setBusyKey(key);
    const { error } = await supabase
      .from('app_button_states')
      .update({ is_enabled: !currentEnabled })
      .eq('button_key', key);
    setBusyKey(null);
    if (error) {
      onNotice('Could not update button state.');
      return;
    }
    onNotice(`Button ${!currentEnabled ? 'enabled' : 'disabled'} — changes are live.`);
  };

  const grouped: GroupedStates = states.reduce((acc, s) => {
    if (!acc[s.page]) acc[s.page] = [];
    acc[s.page].push(s);
    return acc;
  }, {} as GroupedStates);

  const pageOrder = ['Home', 'Wallet', 'Profile', 'Rewards', 'Live Tournaments'];

  const filteredKeys = search.trim()
    ? new Set(states.filter((s) =>
        s.label.toLowerCase().includes(search.trim().toLowerCase()) ||
        s.button_key.toLowerCase().includes(search.trim().toLowerCase())
      ).map((s) => s.button_key))
    : null;

  return (
    <div className="admin-button-controls">
      <div className="admin-button-controls-header">
        <div className="admin-button-controls-title">
          <Power size={22} />
          <h2>Button Controls</h2>
        </div>
        <p className="admin-button-controls-sub">
          Toggle any button in the app on or off. When off, tapping it shows "Coming soon" to players.
          Changes take effect live for everyone.
        </p>
        <div className="admin-button-controls-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search buttons..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="admin-button-controls-loading">
          <Loader2 size={24} className="spin" /> Loading button states...
        </div>
      ) : states.length === 0 ? (
        <div className="admin-button-controls-empty">
          <AlertCircle size={20} /> No buttons found. Buttons will appear here after the app loads them.
        </div>
      ) : (
        <div className="admin-button-controls-groups">
          {pageOrder.filter((p) => grouped[p]?.length).map((page) => (
            <div key={page} className="admin-button-controls-group">
              <h3 className="admin-button-controls-page-title">{page}</h3>
              <div className="admin-button-controls-list">
                {grouped[page]
                  .filter((s) => !filteredKeys || filteredKeys.has(s.button_key))
                  .map((s) => (
                    <div key={s.id} className={`admin-button-controls-row ${s.is_enabled ? 'enabled' : 'disabled'}`}>
                      <div className="admin-button-controls-row-info">
                        <span className="admin-button-controls-row-label">{s.label}</span>
                        <code className="admin-button-controls-row-key">{s.button_key}</code>
                      </div>
                      <div className="admin-button-controls-row-actions">
                        <span className={`admin-button-controls-status ${s.is_enabled ? 'on' : 'off'}`}>
                          {s.is_enabled ? <><Check size={13} /> On</> : 'Off'}
                        </span>
                        <button
                          className={`admin-button-controls-toggle ${s.is_enabled ? 'on' : 'off'}`}
                          disabled={busyKey === s.button_key}
                          onClick={() => void toggle(s.button_key, s.is_enabled)}
                        >
                          {busyKey === s.button_key ? (
                            <Loader2 size={15} className="spin" />
                          ) : s.is_enabled ? (
                            'Disable'
                          ) : (
                            'Enable'
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
