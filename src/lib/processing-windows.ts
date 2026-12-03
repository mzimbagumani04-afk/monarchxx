export type ProcessingWindow = { start: string; end: string };

export type ProcessingStatus = {
  open: boolean;
  current: ProcessingWindow | null;
  next: ProcessingWindow;
  nextIsToday: boolean;
};

export const PROCESSING_WINDOWS_KEY = 'processing_windows';
export const PROCESSING_TIME_ZONE = 'Africa/Johannesburg';
export const MAX_PROCESSING_WINDOWS = 6;

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

export const isValidProcessingTime = (time: string) => TIME_PATTERN.test(time);

export function validateProcessingWindows(windows: ProcessingWindow[]): string | null {
  if (windows.length === 0) return 'Add at least one processing window.';
  if (windows.length > MAX_PROCESSING_WINDOWS) return `You can add up to ${MAX_PROCESSING_WINDOWS} windows.`;
  for (const window of windows) {
    if (!isValidProcessingTime(window.start) || !isValidProcessingTime(window.end)) return 'Each window needs a start and end time.';
    if (toMinutes(window.start) >= toMinutes(window.end)) return 'Each window must end after it starts.';
  }
  const sorted = sortWindows(windows);
  for (let index = 1; index < sorted.length; index += 1) {
    if (toMinutes(sorted[index].start) < toMinutes(sorted[index - 1].end)) return 'Processing windows cannot overlap.';
  }
  return null;
}

export function sortWindows(windows: ProcessingWindow[]): ProcessingWindow[] {
  return [...windows].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
}

export function parseProcessingWindows(raw: unknown): ProcessingWindow[] | null {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(data) || data.length === 0) return null;
  const windows: ProcessingWindow[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') return null;
    const { start, end } = item as Record<string, unknown>;
    if (typeof start !== 'string' || typeof end !== 'string') return null;
    windows.push({ start, end });
  }
  return validateProcessingWindows(windows) === null ? sortWindows(windows) : null;
}

export function currentMinutesInProcessingZone(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PROCESSING_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);
  return hour * 60 + minute;
}

export function processingStatus(windows: ProcessingWindow[], now: Date): ProcessingStatus {
  const minutesNow = currentMinutesInProcessingZone(now);
  const current = windows.find((window) => minutesNow >= toMinutes(window.start) && minutesNow < toMinutes(window.end)) ?? null;
  const upcomingToday = windows.find((window) => toMinutes(window.start) > minutesNow);
  return {
    open: current !== null,
    current,
    next: upcomingToday ?? windows[0],
    nextIsToday: upcomingToday !== undefined,
  };
}
