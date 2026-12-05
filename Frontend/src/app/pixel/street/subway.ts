export const CEILING = 2;
export const PIT = 6;
export const PLATFORM = 8;
export const FEET_BELOW = 4;
export const CAR_ROWS = 36;
export const CAR_MIN_ROWS = 26;
export const CAR_LIFT = 4;
export const MIN_STATION_ROWS = CAR_MIN_ROWS + CAR_LIFT + CEILING;
export const MIN_CUT = 4;
export const MIN_BAND_ROWS = MIN_STATION_ROWS + MIN_CUT;
export const STATION_ROWS = 44;
export const FLIGHT_MAX = 24;
export const WALK_SPEED = 15;

export const GAP_MIN = 40;
export const GAP_MAX = 90;
export const APPROACH = 7;
export const HOLD = 8;
export const DEPART = 7;
export const PASS = 5;
export const PASS_SHARE = 0.2;
export const DOOR_START = 1;
export const DOOR_MOVE = 1;
export const TRAIN_LEN = 144;
export const DOOR_OFFSETS: readonly number[] = [-60, -12, 12, 60];

export const POSTER_SECS = 6;
export const POSTERS: readonly string[] = [
  'UNIT WARS SAT',
  'CASH FOR JUNK',
  'LOANS 24H',
  'BID LATE WIN BIG',
];
export const STATION_NAME = 'PAWN ST';

export const TUBES = 9;
export const TUBE_X0 = 40;
export const TUBE_STEP = 70;

export interface BandLayout {
  rows: number;
  cut: number;
  station: number;
}

export function bandRows(leftover: number, cssPixel: number): number {
  if (!(leftover > 0) || !(cssPixel > 0)) return 0;
  return Math.floor(leftover / cssPixel + 1e-6);
}

export function underRows(on: boolean, leftover: number, cssPixel: number): number {
  return on ? bandRows(leftover, cssPixel) : 0;
}

export function bandLayout(rows: number): BandLayout {
  const station = rows < MIN_BAND_ROWS ? 0 : Math.min(rows - MIN_CUT, STATION_ROWS);
  return { rows, cut: rows - station, station };
}

export const feetRow = (l: BandLayout): number => l.rows - FEET_BELOW;
export const carRows = (station: number): number =>
  Math.min(CAR_ROWS, station - CEILING - CAR_LIFT);
export const trainTop = (l: BandLayout): number => l.rows - CAR_LIFT - carRows(l.station);
export const WALL_TOP = 2;
export const SIGN_AT = { gap: -108, name: 0, poster: 107 } as const;
export const SIGN_KEEP = { gap: 45, name: 26, poster: 47 } as const;
export const GAP_NAME = 'WATCH YOUR STEP';

export interface Pt {
  x: number;
  y: number;
}

export interface Flight {
  xa: number;
  xb: number;
  y0: number;
  rise: number;
}

export interface Stair {
  legs: Flight[];
  down: Pt[];
  up: Pt[];
}

export const STAIR_AT = 200;

function stairFrom(x0: number, dir: 1 | -1, feet: number): Stair {
  const n = Math.ceil(feet / FLIGHT_MAX),
    base = Math.floor(feet / n),
    extra = feet % n,
    legs: Flight[] = [],
    down: Pt[] = [{ x: x0, y: 0 }];
  let x = x0,
    y = 0,
    d = dir;
  for (let i = 0; i < n; i++) {
    const rise = base + (i < extra ? 1 : 0),
      xb = x + d * rise * 2;
    legs.push({ xa: x, xb, y0: y, rise });
    y += rise;
    x = xb;
    d = d > 0 ? -1 : 1;
    down.push({ x, y });
  }
  return { legs, down, up: down.slice().reverse() };
}

export function stairs(l: BandLayout, world: number): Stair[] {
  if (l.station === 0) return [];
  const feet = feetRow(l),
    mid = world / 2;
  return [stairFrom(mid - STAIR_AT, 1, feet), stairFrom(mid + STAIR_AT, -1, feet)];
}

export const flightFeet = (f: Flight, x: number): number =>
  f.y0 + Math.min(f.rise, Math.abs(x - f.xa) / 2);

export function pathLength(path: readonly Pt[]): number {
  let n = 0;
  for (let i = 1; i < path.length; i++)
    n += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return n;
}

export function pointAt(
  path: readonly Pt[],
  dist: number,
): { x: number; y: number; face: 1 | -1; done: boolean } {
  let left = Math.max(0, dist),
    face: 1 | -1 = 1;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      len = Math.hypot(b.x - a.x, b.y - a.y);
    if (b.x !== a.x) face = b.x > a.x ? 1 : -1;
    if (left <= len) {
      const k = len === 0 ? 0 : left / len;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, face, done: false };
    }
    left -= len;
  }
  const end = path[path.length - 1];
  return { x: end.x, y: end.y, face, done: true };
}

export type RunKind = 'stop' | 'pass';
export type Stage = 'approach' | 'dwell' | 'depart' | 'pass';
export interface Run {
  kind: RunKind;
  dir: 1 | -1;
  t0: number;
}
export interface TrainState {
  x: number;
  doors: number;
  stage: Stage;
}

export const PARKED: Run = { kind: 'stop', dir: 1, t0: -(APPROACH + 3) };

export const nextStart = (prev: number, roll: number): number =>
  prev + GAP_MIN + roll * (GAP_MAX - GAP_MIN);

export const runLength = (kind: RunKind): number =>
  kind === 'pass' ? PASS : APPROACH + HOLD + DEPART;

export function pickRun(t0: number, kindRoll: number, dirRoll: number): Run {
  return { kind: kindRoll < PASS_SHARE ? 'pass' : 'stop', dir: dirRoll < 0.5 ? 1 : -1, t0 };
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export function doorAmount(held: number): number {
  return Math.min(
    clamp01((held - DOOR_START) / DOOR_MOVE),
    clamp01((HOLD - DOOR_START - held) / DOOR_MOVE),
  );
}

export function trainAt(
  run: Run,
  t: number,
  world: number,
  out: TrainState = { x: 0, doors: 0, stage: 'pass' },
): TrainState | null {
  const u = t - run.t0;
  if (u < 0 || u >= runLength(run.kind)) return null;
  const stop = world / 2,
    travel = world / 2 + TRAIN_LEN / 2 + 8;
  let x: number,
    doors = 0,
    stage: Stage;
  if (run.kind === 'pass') {
    stage = 'pass';
    x = -TRAIN_LEN / 2 - 10 + (u / PASS) * (world + TRAIN_LEN + 20);
  } else if (u < APPROACH) {
    stage = 'approach';
    x = stop - travel * (1 - u / APPROACH) ** 2;
  } else if (u < APPROACH + HOLD) {
    stage = 'dwell';
    x = stop;
    doors = doorAmount(u - APPROACH);
  } else {
    stage = 'depart';
    x = stop + travel * ((u - APPROACH - HOLD) / DEPART) ** 2;
  }
  out.x = run.dir > 0 ? x : world - x;
  out.doors = doors;
  out.stage = stage;
  return out;
}

export const doorXs = (center: number): number[] => DOOR_OFFSETS.map((o) => center + o);

export function tubeOn(t: number, i: number): boolean {
  const period = 23 + i * 7.3,
    phase = (t + i * 11) % period;
  return phase > 0.9 || Math.floor(phase * 14 + i) % 3 !== 0;
}

export const tubeX = (i: number): number => TUBE_X0 + i * TUBE_STEP;

export const posterAt = (t: number): number => Math.floor(t / POSTER_SECS) % POSTERS.length;

export type IdleMove = 'turn' | 'shuffle' | 'watch';

export function idleMove(roll: number): IdleMove {
  if (roll < 0.4) return 'turn';
  if (roll < 0.75) return 'shuffle';
  return 'watch';
}

export const idleGap = (roll: number): number => 3 + roll * 5;

export const waitingCount = (roll: number): number => Math.min(5, 2 + Math.floor(roll * 4));

export const SPOT_GAP = 12;
export const SPOT_TRIES = 120;
export const SPOT_RANGE = 104;
export const SPOT_FALLBACK = 40;

export const underSign = (x: number, mid: number): boolean =>
  (Object.keys(SIGN_AT) as (keyof typeof SIGN_AT)[]).some(
    (k) => Math.abs(x - mid - SIGN_AT[k]) < SIGN_KEEP[k],
  );

const nearest = (x: number, taken: readonly number[]): number =>
  taken.reduce((m, o) => Math.min(m, Math.abs(o - x)), Infinity);

export function pickSpot(taken: readonly number[], rand: () => number, world: number): number {
  const mid = world / 2;
  let best = mid + SPOT_FALLBACK,
    room = -1;
  for (let i = 0; i < SPOT_TRIES; i++) {
    const x = mid - SPOT_RANGE + rand() * SPOT_RANGE * 2;
    if (underSign(x, mid)) continue;
    const gap = nearest(x, taken);
    if (gap >= SPOT_GAP) return x;
    if (gap > room) {
      best = x;
      room = gap;
    }
  }
  return best;
}

export function shuffleTarget(
  x: number,
  dirRoll: number,
  lenRoll: number,
  world: number,
): number | null {
  const to = x + (dirRoll < 0.5 ? -1 : 1) * (4 + lenRoll * 6),
    mid = world / 2;
  if (Math.abs(to - mid) > SPOT_RANGE || underSign(to, mid)) return null;
  return to;
}
