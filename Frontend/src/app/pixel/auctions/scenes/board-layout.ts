export const FADE = 14;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

interface Frame {
  U: number;
  floor: number;
  rail: number;
}

export interface Shaft {
  x: number;
  w: number;
  len: number;
}

export interface LiveLedger {
  cv: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  k: number;
}

export interface LeftLayout extends Frame {
  clock: { cx: number; cy: number; r: number };
  odo: { x: number; y: number; w: number; D: number; dx0?: number };
  board: {
    x: number;
    y: number;
    w: number;
    N: number;
    rows: number;
    h: number;
    cv8?: HTMLCanvasElement;
    cv4?: HTMLCanvasElement;
  };
  marq: Rect | null;
  low: {
    y: number;
    h: number;
    fan?: Point;
    leds?: [number, number][];
    dial?: Point;
  } | null;
  lamp: { x: number; y: number; len: number };
  books?: LiveLedger[];
}

export interface RightLayout extends Frame {
  o: (d: number) => number;
  sx: number;
  tubes: { x: number; top: number; bot: number }[];
  recv: Rect;
  beacon: Point;
  bell: Point;
  gauge: { cx: number; cy: number; r: number };
  stack: Point;
  gears: { x: number; y: number; r: number; n: number; dir: number }[];
  pipe: { y: number; vents: number[]; valve: number };
  ticker: { cx: number; y: number };
  strip: { x: number; top: number };
  roller: { x: number; w: number; y: number };
  basket: { x: number; w: number; h: number; top: number };
  counter: { x: number; w: number; y: number };
  reg: Rect;
  boiler: (Rect & { glass?: { x: number; y: number; h: number }; vent?: Point }) | null;
  info?: Rect & { N: number };
  rack?: Rect | null;
  books?: LiveLedger[];
}

const clamp = (v: number, a: number, z: number) => Math.max(a, Math.min(z, v));

function leftLayout(W: number, H: number): LeftLayout {
  const U = W - FADE,
    floor = H - 12,
    rail = H - 27;
  const ow = clamp(U - 56, 40, 66);
  const N = Math.floor((U - 4 - 10) / 6);
  const board = { x: 2, y: 60, w: N * 6 + 11, N, rows: 8, h: 14 + 8 * 9 + 3 };
  const below = board.y + board.h + 4;
  const marq = rail - below >= 14 ? { x: 2, y: below, w: board.w, h: 11 } : null;
  const lowY = marq ? marq.y + marq.h + 5 : below;
  return {
    U,
    floor,
    rail,
    clock: { cx: 26, cy: 28, r: 16 },
    odo: { x: 54, y: 9, w: ow, D: clamp(Math.floor((ow - 6) / 8), 4, 6) },
    board,
    marq,
    low: rail - 2 - lowY >= 34 ? { y: lowY, h: rail - 2 - lowY } : null,
    lamp: { x: 51, y: 0, len: 55 },
  };
}

function rightLayout(W: number, H: number): RightLayout {
  const U = W - FADE,
    floor = H - 12,
    rail = H - 27;
  const wide = U >= 150,
    sx = wide ? 1 : 1 + ((U - 103) / 103) * 0.6,
    o = (d: number) => W - 1 - Math.round(d);
  const gauge = { cx: o(26 + 24 * sx), cy: 45, r: 20 };
  const stack = { x: o(Math.min(U - 12, 26 + 24 * sx + 31)), y: 18 };
  const tx = o(58 * sx),
    ty = 102;
  const reg = { x: o(50), y: H - 57, w: 28, h: 22 };
  const by0 = 140,
    bh = reg.y - 6 - by0;
  const strip = { x: tx - 34, top: ty + 20 };
  const L: RightLayout = {
    U,
    floor,
    rail,
    o,
    sx,
    tubes: [3, 9, 15].map((d) => ({ x: o(d + 3), top: 21, bot: floor })),
    recv: { x: o(21), y: 7, w: 21, h: 14 },
    beacon: { x: o(30), y: 6 },
    bell: { x: o(46), y: 7 },
    gauge,
    stack,
    gears: [
      { x: gauge.cx + 10, y: 78, r: 12, n: 12, dir: 1 },
      { x: gauge.cx + 10 - 19, y: 82, r: 8, n: 8, dir: -1 },
      { x: stack.x - 2, y: 70, r: 5, n: 6, dir: 1 },
    ],
    pipe: { y: 94, vents: [o(44 * sx), o(Math.min(U - 10, 84 * sx))], valve: o(27) },
    ticker: { cx: tx, y: ty },
    strip,
    roller: { x: tx - 39, w: 27, y: ty + 18 },
    basket: { x: tx - 39, w: 27, h: 16, top: floor - 12 },
    counter: { x: o(54), w: 36, y: H - 35 },
    reg,
    boiler: bh >= 36 ? { x: o(50), w: 26, y: by0, h: bh } : null,
  };
  if (wide) {
    const N = Math.floor((o(92) - FADE - 2 - 10) / 6);
    const info = { x: FADE + 2, y: 64, N, w: N * 6 + 11, h: 14 + 7 * 9 + 3 };
    const ry = info.y + info.h + 8,
      rh = rail - 3 - ry;
    L.info = info;
    L.rack =
      rh >= 30
        ? { x: FADE + 2, y: ry, w: Math.min(info.w, strip.x - 6 - (FADE + 2)), h: rh }
        : null;
  }
  return L;
}

export function layout(side: 0, W: number, H: number): LeftLayout;
export function layout(side: 1, W: number, H: number): RightLayout;
export function layout(side: 0 | 1, W: number, H: number): LeftLayout | RightLayout;
export function layout(side: 0 | 1, W: number, H: number): LeftLayout | RightLayout {
  return side === 0 ? leftLayout(W, H) : rightLayout(W, H);
}

export function shafts(side: 0 | 1, W: number): Shaft[] {
  return side
    ? [
        { x: W - 104, w: 12, len: 150 },
        { x: W - 64, w: 7, len: 112 },
      ]
    : [
        { x: 6, w: 12, len: 236 },
        { x: 40, w: 7, len: 112 },
      ];
}

export function inShaft(sh: readonly Shaft[], x: number, y: number): boolean {
  for (const s of sh) {
    const dy = y - 56;
    if (dy < 0 || dy > s.len) continue;
    const u = x - (s.x + Math.floor(dy * 0.45));
    if (u >= 0 && u < s.w) return true;
  }
  return false;
}
