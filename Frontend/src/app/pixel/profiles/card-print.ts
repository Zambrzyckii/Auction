export const SET_CODE = 'ST93';

const LONG_NAME_FROM = 13;

export function fnv1a(text: string): number {
  let x = 2166136261;
  for (const ch of text) {
    x ^= ch.charCodeAt(0);
    x = Math.imul(x, 16777619) >>> 0;
  }
  return x;
}

export function cardNumber(userId: string): string {
  return `${String((fnv1a(userId) % 300) + 1).padStart(3, '0')}/300`;
}

export function sinceText(memberSince: string | null): string | null {
  if (!memberSince) return null;
  return new Date(memberSince)
    .toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .toUpperCase();
}

export function levelText(level: number | null): string {
  return level === null ? '?' : String(level);
}

export function isLongName(username: string): boolean {
  return username.length >= LONG_NAME_FROM;
}
