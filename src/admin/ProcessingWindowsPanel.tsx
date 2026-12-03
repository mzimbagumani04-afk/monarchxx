import { useEffect, useState } from 'react';
import { Clock, Plus, Save, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { MAX_PROCESSING_WINDOWS, PROCESSING_WINDOWS_KEY, sortWindows, validateProcessingWindows, type ProcessingWindow } from '@/lib/processing-windows';
import { useProcessingWindows } from '@/lib/use-processing-windows';
import './processing-windows-admin.css';

type Props = { onNotice: (message: string) => void };

const NEW_WINDOW: ProcessingWindow = { start: '09:00', end: '10:00' };

export default function ProcessingWindowsPanel({ onNotice }: Props) {
  const { windows, failed, loading } = useProcessingWindows();
  const [rows, setRows] = useState<ProcessingWindow[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (windows) setRows(windows);
  }, [windows]);

  const updateRow = (index: number, field: keyof ProcessingWindow, value: string) => {
    setRows((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)));
  };

  const addRow = () => setRows((current) => (current.length < MAX_PROCESSING_WINDOWS ? [...current, NEW_WINDOW] : current));

  const removeRow = (index: number) => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index));

  const save = async () => {
    const problem = validateProcessingWindows(rows);
    if (problem) {
      onNotice(problem);
      return;
    }
    setSaving(true);
    const result = await supabase.rpc('admin_set_setting', { p_key: PROCESSING_WINDOWS_KEY, p_value: JSON.stringify(sortWindows(rows)) });
    setSaving(false);
    if (result.error) {
      onNotice('Processing times could not be saved. Please try again.');
      return;
    }
    onNotice('Processing times saved. Players see the change right away.');
  };

  return <section className="admin-page-table processing-admin">
    <div className="page-table-header">
      <h3><Clock size={16} /> Processing Times</h3>
      <span>{rows.length} windows</span>
    </div>

    {loading && <p className="processing-admin-note">Loading processing times…</p>}
    {!loading && failed && <p className="processing-admin-note">Processing times could not be loaded.</p>}

    {!loading && !failed && <form className="processing-admin-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <p className="processing-admin-hint">Deposits and withdrawal payments can only be approved inside these windows (South African time). Changes go live for players immediately.</p>

      {rows.map((row, index) => <div className="processing-admin-row" key={index}>
        <label>Start
          <input type="time" value={row.start} onChange={(event) => updateRow(index, 'start', event.target.value)} required />
        </label>
        <label>End
          <input type="time" value={row.end} onChange={(event) => updateRow(index, 'end', event.target.value)} required />
        </label>
        <button type="button" className="processing-admin-remove" onClick={() => removeRow(index)} aria-label="Remove window"><Trash2 size={16} /></button>
      </div>)}

      <div className="processing-admin-actions">
        <button type="button" className="processing-admin-add" onClick={addRow} disabled={rows.length >= MAX_PROCESSING_WINDOWS}><Plus size={16} /> Add window</button>
        <button type="submit" className="processing-admin-save" disabled={saving}><Save size={16} /> {saving ? 'Saving…' : 'Save processing times'}</button>
      </div>
    </form>}
  </section>;
}
