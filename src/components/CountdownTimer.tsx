import { useEffect, useState } from 'react';
import { Clock3, Hourglass, Radio } from 'lucide-react';

type Props = {
  startsAt: string | null;
  isLive: boolean;
  variant?: 'card' | 'arena' | 'live';
};

function formatParts(ms: number): { d: string; h: string; m: string; s: string } {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return {
    d: String(d),
    h: String(h).padStart(2, '0'),
    m: String(m).padStart(2, '0'),
    s: String(s).padStart(2, '0'),
  };
}

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(interval);
  }, [intervalMs]);

  return now;
}

export function RegistrationCloseCountdown({ closesAt, now }: { closesAt: number; now: number }) {
  const remaining = closesAt - now;
  if (remaining <= 0) {
    return (
      <span className="registration-close-timer closed">
        <Hourglass size={12} />
        <span>Registration closed</span>
      </span>
    );
  }

  const { d, h, m, s } = formatParts(remaining);
  const label = Number(d) > 0 ? `${d}d ${h}h ${m}m` : `${h}:${m}:${s}`;

  return (
    <span className="registration-close-timer">
      <Hourglass size={12} />
      <span>Closes in {label}</span>
    </span>
  );
}

export default function CountdownTimer({ startsAt, isLive, variant = 'card' }: Props) {
  const now = useNow(1000);

  if (isLive) {
    return (
      <span className={`countdown-timer live ${variant}`}>
        <Radio size={variant === 'card' ? 12 : 15} />
        <span className="countdown-live-label">LIVE</span>
        {variant !== 'card' && <span className="countdown-elapsed">{formatElapsed(now)}</span>}
      </span>
    );
  }

  if (!startsAt) return null;

  const target = new Date(startsAt).getTime();
  if (Number.isNaN(target)) return null;

  const remaining = target - now;
  if (remaining <= 0) {
    return (
      <span className={`countdown-timer starting ${variant}`}>
        <Radio size={variant === 'card' ? 12 : 15} />
        <span>STARTING NOW</span>
      </span>
    );
  }

  const { d, h, m, s } = formatParts(remaining);
  const hasDays = Number(d) > 0;

  return (
    <span className={`countdown-timer ${variant}`}>
      <Clock3 size={variant === 'card' ? 12 : 15} />
      {variant === 'card' ? (
        <span>{hasDays ? `${d}d ${h}h ${m}m` : `${h}:${m}:${s}`}</span>
      ) : (
        <span className="countdown-digits">
          {hasDays && <><b>{d}</b><small>DAYS</small></>}
          <b>{h}</b><small>HRS</small>
          <b>{m}</b><small>MIN</small>
          <b>{s}</b><small>SEC</small>
        </span>
      )}
    </span>
  );
}
