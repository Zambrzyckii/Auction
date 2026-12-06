export const MIN_LEAD_MS = 60_000;
export const MAX_LEAD_MS = 30 * 24 * 60 * 60 * 1000;
export const CLAMP_LEAD_MS = 2 * MIN_LEAD_MS;
export const MINUTE_MS = 60_000;

export interface QuickEnd {
  readonly label: string;
  readonly offsetMs: number;
}

export const QUICK_ENDS: readonly QuickEnd[] = [
  { label: '+1 h', offsetMs: 60 * MINUTE_MS },
  { label: '+6 h', offsetMs: 6 * 60 * MINUTE_MS },
  { label: '+24 h', offsetMs: 24 * 60 * MINUTE_MS },
  { label: '+3 d', offsetMs: 3 * 24 * 60 * MINUTE_MS },
];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalInput(date: Date): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

export function parseLocalInput(text: string): Date | null {
  if (text === '') {
    return null;
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

export function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function monthGrid(month: Date): Date[] {
  const first = startOfMonth(month);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - offset));
}

function lowestMs(now: Date): number {
  return Math.ceil((now.getTime() + CLAMP_LEAD_MS) / MINUTE_MS) * MINUTE_MS;
}

export function isDayAllowed(day: Date, now: Date): boolean {
  const start = startOfDay(day).getTime();
  const end = addDays(day, 1).getTime() - 1;
  return end >= lowestMs(now) && start <= now.getTime() + MAX_LEAD_MS;
}

export function floorToMinute(ms: number): Date {
  return new Date(Math.floor(ms / MINUTE_MS) * MINUTE_MS);
}

export function clampToWindow(moment: Date, now: Date): Date {
  const highest = floorToMinute(now.getTime() + MAX_LEAD_MS).getTime();
  return new Date(Math.min(highest, Math.max(lowestMs(now), moment.getTime())));
}

export function withTime(day: Date, hour: number, minute: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
}
