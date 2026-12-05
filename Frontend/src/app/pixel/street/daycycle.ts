export type DayPhase = 'dusk' | 'night' | 'dawn';

export interface Tint {
  r: number;
  g: number;
  b: number;
  sky: number;
  street: number;
  night: number;
}

export const CYCLE_S = 480;

export const MOON_AT = { x: 288, y: 28 };
export const SUN_AT = { x: 531, y: 112, r: 21 };

type Key = readonly [
  at: number,
  r: number,
  g: number,
  b: number,
  sky: number,
  street: number,
  night: number,
];

const KEYS: readonly Key[] = [
  [0, 255, 170, 130, 0, 0, 0],
  [0.12, 16, 18, 60, 0.28, 0.12, 0.35],
  [0.25, 8, 12, 48, 0.5, 0.26, 1],
  [0.58, 8, 12, 48, 0.5, 0.26, 1],
  [0.74, 40, 36, 84, 0.34, 0.16, 0.55],
  [0.86, 255, 170, 130, 0.2, 0.07, 0.12],
  [1, 255, 170, 130, 0, 0, 0],
];

export function cycleAt(seconds: number): number {
  const f = (seconds / CYCLE_S) % 1;
  return f < 0 ? f + 1 : f;
}

export function tintAt(seconds: number, out: Tint): Tint {
  const f = cycleAt(seconds);
  let i = 1;
  while (i < KEYS.length - 1 && KEYS[i][0] <= f) i++;
  const a = KEYS[i - 1],
    b = KEYS[i],
    k = (f - a[0]) / (b[0] - a[0]);
  out.r = Math.round(a[1] + (b[1] - a[1]) * k);
  out.g = Math.round(a[2] + (b[2] - a[2]) * k);
  out.b = Math.round(a[3] + (b[3] - a[3]) * k);
  out.sky = a[4] + (b[4] - a[4]) * k;
  out.street = a[5] + (b[5] - a[5]) * k;
  out.night = a[6] + (b[6] - a[6]) * k;
  return out;
}

export function phaseAt(seconds: number): DayPhase {
  const f = cycleAt(seconds);
  if (f < 0.12) return 'dusk';
  if (f < 0.74) return 'night';
  if (f < 0.95) return 'dawn';
  return 'dusk';
}

export const litCount = (total: number, night: number): number =>
  Math.floor(total * Math.min(1, Math.max(0, night)));

export const isNight = (night: number): boolean => night >= 0.6;

export type SkyKind = 'plane' | 'heli' | 'blimp' | 'birds' | 'star';

export const SKY_GAP = { min: 45, max: 120 };

const DAY_KINDS: readonly SkyKind[] = ['plane', 'heli', 'blimp', 'birds'];

export const BANNERS: readonly string[] = ['BID LATE', 'CASH FOR JUNK', 'FLIP IT', 'UNIT 7 SOLD'];

export const nextSky = (now: number, roll: number): number =>
  now + SKY_GAP.min + roll * (SKY_GAP.max - SKY_GAP.min);

export const skyDue = (busy: boolean, now: number, at: number): boolean => !busy && now >= at;

export function pickSky(night: number, roll: number): SkyKind {
  const pool = isNight(night) ? [...DAY_KINDS, 'star' as const] : DAY_KINDS;
  return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))];
}

export interface SkyRun {
  speed: number;
  y: number;
  length: number;
}

export const SKY_RUN: Readonly<Record<SkyKind, SkyRun>> = {
  plane: { speed: 34, y: 3, length: 110 },
  heli: { speed: 28, y: 5, length: 32 },
  blimp: { speed: 12, y: 4, length: 50 },
  birds: { speed: 24, y: 14, length: 30 },
  star: { speed: 140, y: 4, length: 14 },
};

export const STAR_SECONDS = 1.4;

export function skyDuration(kind: SkyKind, viewWidth: number, trail = 0): number {
  if (kind === 'star') return STAR_SECONDS;
  return (viewWidth + SKY_RUN[kind].length + 20 + trail) / SKY_RUN[kind].speed;
}

export const moonAlpha = (night: number): number => Math.min(1, Math.max(0, (night - 0.5) * 2));

export type Star = readonly [x: number, y: number, phase: number];

export function starField(count: number, width: number, rows: number): Star[] {
  const out: Star[] = [];
  let seed = 7;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  while (out.length < count) {
    const x = Math.floor(next() * width),
      y = 2 + Math.floor(next() * rows);
    if (Math.hypot(x - MOON_AT.x - 7, y - MOON_AT.y - 7) < 14) continue;
    out.push([x, y, next() * 6.28]);
  }
  return out;
}
