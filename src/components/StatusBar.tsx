import { useEffect, useState } from 'react';
import { Bell, Shield } from 'lucide-react';

type StatusBarProps = { className: string; onNavigateProfile: () => void; batteryClassName?: string };

export default function StatusBar({ className, onNavigateProfile, batteryClassName }: StatusBarProps) {
  const [time, setTime] = useState(() => formatTime(new Date()));

  useEffect(() => {
    const interval = setInterval(() => setTime(formatTime(new Date())), 1000);
    return () => clearInterval(interval);
  }, []);

  return <header className={className}>
    <span>{time}</span>
    <div><Bell size={16} /><button onClick={onNavigateProfile} aria-label="Go to profile" style={{ padding: 0, background: 'transparent', border: 0, color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center' }}><Shield size={16} /></button>{batteryClassName && <span className={batteryClassName} />}</div>
  </header>;
}

function formatTime(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  return `${hours}:${minutes.toString().padStart(2, '0')}`;
}
