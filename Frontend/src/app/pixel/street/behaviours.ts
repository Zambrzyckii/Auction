import type { PropKind } from './actors';

export type BehaviourKind =
  'watch' | 'window' | 'tie' | 'wave' | 'coin' | 'hail' | 'shoo' | 'sniff';

export type ActPose = 'idle' | 'gesture' | 'watch' | 'walk';

export interface Situation {
  reduced: boolean;
  talkers: boolean;
  prop: PropKind | undefined;
  shop: string | null;
  partner: boolean;
  taxi: boolean;
  pigeons: boolean;
  hydrant: boolean;
}

export const START_GAP = { min: 15, max: 40 };
export const RETRY_GAP = 0.25;
export const BRAKE = 50;
export const TAXI_HOLD = 2.2;
export const TAXI_RAMP = 0.9;

export const LENGTH: Readonly<Record<BehaviourKind, number>> = {
  watch: 3,
  window: 4,
  tie: 3.5,
  wave: 3.5,
  coin: 4,
  hail: 18,
  shoo: 3.5,
  sniff: 4,
};

const WEIGHT: Readonly<Record<BehaviourKind, number>> = {
  watch: 1,
  tie: 1,
  coin: 1,
  window: 3,
  wave: 3,
  hail: 3,
  shoo: 3,
  sniff: 3,
};

const ORDER: readonly BehaviourKind[] = [
  'watch',
  'tie',
  'coin',
  'window',
  'wave',
  'hail',
  'shoo',
  'sniff',
];

export const WINDOW_TEXT: Readonly<Record<string, [string]>> = {
  bank: ['Cashed one once.'],
  casino: ['One quick hand?'],
};

export function fits(kind: BehaviourKind, s: Situation): boolean {
  if (s.reduced || s.talkers) return false;
  if (s.prop === 'dog') return kind === 'sniff' && s.hydrant;
  if (s.prop) return false;
  switch (kind) {
    case 'watch':
    case 'tie':
    case 'coin':
      return true;
    case 'window':
      return s.shop !== null;
    case 'wave':
      return s.partner;
    case 'hail':
      return s.taxi;
    case 'shoo':
      return s.pigeons;
    case 'sniff':
      return false;
  }
}

export function pickBehaviour(s: Situation, roll: number): BehaviourKind | null {
  let total = 0;
  for (const kind of ORDER) if (fits(kind, s)) total += WEIGHT[kind];
  if (total === 0) return null;
  let left = roll * total;
  let last: BehaviourKind | null = null;
  for (const kind of ORDER) {
    if (!fits(kind, s)) continue;
    last = kind;
    left -= WEIGHT[kind];
    if (left < 0) return kind;
  }
  return last;
}

export const nextStart = (now: number, roll: number): number =>
  now + START_GAP.min + roll * (START_GAP.max - START_GAP.min);

export const due = (busy: boolean, now: number, startAt: number): boolean =>
  !busy && now >= startAt;

export function poseOf(kind: BehaviourKind): ActPose {
  switch (kind) {
    case 'watch':
      return 'watch';
    case 'wave':
    case 'hail':
    case 'shoo':
      return 'gesture';
    case 'sniff':
      return 'walk';
    default:
      return 'idle';
  }
}

export function crouching(kind: BehaviourKind, elapsed: number): boolean {
  if (kind === 'tie') return elapsed >= 0.5 && elapsed < LENGTH.tie - 0.4;
  if (kind === 'coin') return elapsed >= 1.4 && elapsed < 2.8;
  return false;
}

export function taxiFactor(remaining: number, stoppedAt: number, now: number): number {
  if (stoppedAt < 0) return Math.max(0.15, Math.min(1, remaining / BRAKE));
  const held = now - stoppedAt - TAXI_HOLD;
  if (held < 0) return 0;
  return Math.min(1, Math.max(0.1, held / TAXI_RAMP));
}

export function hailTime(gap: number, speed: number): number {
  const slow = 0.15 * BRAKE;
  let total = TAXI_HOLD + TAXI_RAMP;
  let left = gap;
  if (left > BRAKE) {
    total += (left - BRAKE) / speed;
    left = BRAKE;
  }
  if (left > slow) {
    total += (BRAKE / speed) * Math.log(left / slow);
    left = slow;
  }
  return total + Math.max(0, left - 0.6) / (0.15 * speed);
}

export const taxiReleased = (stoppedAt: number, now: number): boolean =>
  stoppedAt >= 0 && now - stoppedAt >= TAXI_HOLD + TAXI_RAMP;
