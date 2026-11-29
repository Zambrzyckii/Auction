import { bayer, mix } from '../street/pix';
import type { Ramp, Sprite } from '../street/pix';
import type { DeskMode } from './desk-watch';

export const COLS = [0.38, 0.28, 0.34];

interface Spot {
  readonly x: number;
  readonly y: number;
}

export interface DeskLayout {
  readonly W: number;
  readonly H: number;
  readonly mode: DeskMode;
  readonly wallBottom: number;
  readonly lipY: number;
  readonly apronY: number;
  readonly cash: Spot;
  readonly box: Spot;
  readonly mach: Spot;
  readonly win: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly lamp: Spot;
}

export function deskLayout(W: number, mode: DeskMode): DeskLayout {
  if (mode === 'wide') {
    const c0 = Math.round((W * COLS[0]) / 2),
      c1 = Math.round(W * (COLS[0] + COLS[1] / 2)),
      c2 = Math.round(W * (COLS[0] + COLS[1] + COLS[2] / 2));
    return {
      W,
      H: 184,
      mode,
      wallBottom: 106,
      lipY: 150,
      apronY: 155,
      cash: { x: c0, y: 146 },
      box: { x: c1, y: 143 },
      mach: { x: c2, y: 147 },
      win: { x: Math.round(c1 - 84), y: 10, w: 168, h: 82 },
      lamp: { x: c0, y: 30 },
    };
  }
  const cx = Math.round(W / 2);
  return {
    W,
    H: 420,
    mode,
    wallBottom: 100,
    lipY: 400,
    apronY: 405,
    mach: { x: cx, y: 158 },
    box: { x: cx, y: 250 },
    cash: { x: cx, y: 366 },
    win: { x: 6, y: 8, w: Math.max(70, Math.round(W * 0.42)), h: 70 },
    lamp: { x: W - 12, y: 6 },
  };
}

export const ell = (cx: number, cy: number, rx: number, ry: number) => (i: number, j: number) =>
  ((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cy) / ry) ** 2 <= 1;

export const hash = (x: number, y: number, k = 0) => {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function rivet(s: Sprite, x: number, y: number, ramp: Ramp) {
  s.set(x, y, ramp[3]);
  s.set(x + 1, y, ramp[2]);
  s.set(x, y + 1, ramp[2]);
  s.set(x + 1, y + 1, ramp[0]);
}

export function qmix(c: string, col: string, t: number, x: number, y: number, step = 0.05) {
  if (t <= 0) return c;
  const l = t / step,
    f = Math.floor(l),
    lv = (bayer(x, y) < l - f ? f + 1 : f) * step;
  return lv > 0 ? mix(c, col, lv) : c;
}
