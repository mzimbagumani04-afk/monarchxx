import { CircleCheck, Clock } from 'lucide-react';
import { useProcessingWindows } from '@/lib/use-processing-windows';
import './processing-windows.css';

type Props = { action: 'deposit' | 'withdrawal' };

export default function ProcessingWindowsNotice({ action }: Props) {
  const { windows, status, failed, loading } = useProcessingWindows();

  if (loading) return null;

  const actionText = action === 'deposit' ? 'Deposits are approved' : 'Withdrawals are paid';

  if (failed) {
    return <section className="processing-windows-notice"><p className="processing-windows-note">Processing times could not be loaded. Please refresh the page.</p></section>;
  }

  if (!windows || !status) {
    return <section className="processing-windows-notice"><p className="processing-windows-note">Processing times have not been set yet.</p></section>;
  }

  const nextLabel = status.nextIsToday ? `today at ${status.next.start}` : `tomorrow at ${status.next.start}`;

  return <section className="processing-windows-notice" aria-label="Processing times">
    <header className="processing-windows-head">
      <span className="processing-windows-title"><Clock size={16} /> Processing times (South African time)</span>
    </header>
    <p className="processing-windows-intro">{actionText} only during these windows.</p>
    <ul className="processing-windows-list">
      {windows.map((window) => {
        const isCurrent = status.current?.start === window.start && status.current?.end === window.end;
        return <li key={`${window.start}-${window.end}`} className={isCurrent ? 'current' : undefined}>
          <span>{window.start} – {window.end}</span>
          {isCurrent && <b><CircleCheck size={14} /> Open now</b>}
        </li>;
      })}
    </ul>
    {status.open
      ? <p className="processing-windows-status open">Processing is open right now.</p>
      : <p className="processing-windows-status">Outside these times. Processing will happen in the next window, {nextLabel}.</p>}
  </section>;
}
