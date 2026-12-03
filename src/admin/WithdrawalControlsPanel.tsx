import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Save, SlidersHorizontal } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import './withdrawal-controls.css';

type Props = { onNotice: (message: string) => void };
type Currency = 'ZAR' | 'USD';

const CURRENCIES: Currency[] = ['ZAR', 'USD'];
const dailyKey = (currency: Currency) => `withdrawal_daily_limit_${currency}`;
const thresholdKey = (currency: Currency) => `large_withdrawal_threshold_${currency}`;
const SETTING_KEYS = CURRENCIES.flatMap((currency) => [dailyKey(currency), thresholdKey(currency)]);
const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

export default function WithdrawalControlsPanel({ onNotice }: Props) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await supabase.from('admin_settings').select('key, value').in('key', SETTING_KEYS);
      if (cancelled) return;
      if (result.error) {
        onNotice('Withdrawal controls could not be loaded.');
      } else {
        const loaded: Record<string, string> = {};
        for (const row of (result.data ?? []) as { key: string; value: string }[]) loaded[row.key] = row.value;
        setValues(loaded);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const entries = SETTING_KEYS.map((key) => [key, (values[key] ?? '').trim() || '0'] as const);
    if (entries.some(([, value]) => !AMOUNT_PATTERN.test(value))) {
      onNotice('Enter amounts as plain numbers, for example 5000 or 5000.50.');
      return;
    }
    setSaving(true);
    const results = await Promise.all(entries.map(([key, value]) => supabase.rpc('admin_set_setting', { p_key: key, p_value: value })));
    setSaving(false);
    if (results.some((result) => result.error)) {
      onNotice('Withdrawal controls could not be saved. Please try again.');
      return;
    }
    onNotice('Withdrawal controls saved.');
  };

  const setValue = (key: string) => (value: string) => setValues((current) => ({ ...current, [key]: value }));

  return <section className="admin-page-table withdrawal-controls">
    <div className="page-table-header">
      <h3><SlidersHorizontal size={16} /> Withdrawal Controls</h3>
      <span>0 turns a setting off</span>
    </div>
    {loading ? <div className="withdrawal-controls-loading"><Loader2 size={18} className="withdrawal-controls-spin" /> Loading controls…</div> : <form className="withdrawal-controls-form" onSubmit={(event) => void save(event)}>
      {CURRENCIES.map((currency) => <fieldset key={currency}>
        <legend>{currency}</legend>
        <label>Daily limit per player
          <input inputMode="decimal" value={values[dailyKey(currency)] ?? ''} onChange={(event) => setValue(dailyKey(currency))(event.target.value)} placeholder="0 = no limit" />
        </label>
        <label>Two-step confirmation from
          <input inputMode="decimal" value={values[thresholdKey(currency)] ?? ''} onChange={(event) => setValue(thresholdKey(currency))(event.target.value)} placeholder="0 = off" />
        </label>
      </fieldset>)}
      <p className="withdrawal-controls-hint">Daily limits reset at midnight, South African time. Payouts whose net amount is at or above the two-step threshold need the exact amount typed in a second confirmation before they are paid.</p>
      <button type="submit" className="withdrawal-controls-save" disabled={saving}><Save size={16} /> {saving ? 'Saving…' : 'Save controls'}</button>
    </form>}
  </section>;
}
