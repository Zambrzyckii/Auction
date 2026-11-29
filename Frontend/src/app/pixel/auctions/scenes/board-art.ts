import type { ScenePane } from '../backdrop-engine';
import { inShaft, shafts } from './board-layout';
import type { LeftLayout, LiveLedger, RightLayout } from './board-layout';

type Ctx = CanvasRenderingContext2D;
type Cv = HTMLCanvasElement;
type Ramp = readonly string[];
type Rgb = [number, number, number];

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, z: number) => Math.max(a, Math.min(z, v));
export const easeOut = (k: number) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
export const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const hash = (n: number) => {
  let x = Math.imul(n | 0, 2654435761) >>> 0;
  x ^= x >>> 15;
  return (x & 0xffff) / 0xffff;
};

export function hex(c: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return [n >> 16, (n >> 8) & 255, n & 255];
}

export function mix(a: string, b: string, k: number): string {
  const A = hex(a),
    B = hex(b);
  return (
    '#' +
    A.map((v, i) =>
      Math.round(v + (B[i] - v) * k)
        .toString(16)
        .padStart(2, '0'),
    ).join('')
  );
}

const GL: Record<string, number[]> = {
  ' ': [0, 0, 0, 0, 0],
  A: [2, 5, 7, 5, 5],
  B: [6, 5, 6, 5, 6],
  C: [3, 4, 4, 4, 3],
  D: [6, 5, 5, 5, 6],
  E: [7, 4, 6, 4, 7],
  F: [7, 4, 6, 4, 4],
  G: [3, 4, 5, 5, 3],
  H: [5, 5, 7, 5, 5],
  I: [7, 2, 2, 2, 7],
  J: [1, 1, 1, 5, 2],
  K: [5, 5, 6, 5, 5],
  L: [4, 4, 4, 4, 7],
  M: [5, 7, 7, 5, 5],
  N: [6, 5, 5, 5, 5],
  O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4],
  Q: [2, 5, 5, 6, 3],
  R: [6, 5, 6, 5, 5],
  S: [3, 4, 2, 1, 6],
  T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7],
  V: [5, 5, 5, 5, 2],
  W: [5, 5, 7, 7, 5],
  X: [5, 5, 2, 5, 5],
  Y: [5, 5, 2, 2, 2],
  Z: [7, 1, 2, 4, 7],
  0: [7, 5, 5, 5, 7],
  1: [2, 6, 2, 2, 7],
  2: [6, 1, 2, 4, 7],
  3: [6, 1, 2, 1, 6],
  4: [5, 5, 7, 1, 1],
  5: [7, 4, 6, 1, 6],
  6: [3, 4, 7, 5, 7],
  7: [7, 1, 2, 2, 2],
  8: [7, 5, 7, 5, 7],
  9: [7, 5, 7, 1, 6],
  $: [3, 6, 2, 3, 6],
  '+': [0, 2, 7, 2, 0],
  '-': [0, 0, 7, 0, 0],
  '.': [0, 0, 0, 0, 2],
  ':': [0, 2, 0, 2, 0],
  '!': [2, 2, 2, 0, 2],
  '*': [0, 5, 2, 5, 0],
  '/': [1, 1, 2, 4, 4],
  '#': [5, 7, 5, 7, 5],
  '>': [4, 2, 1, 2, 4],
  '<': [1, 2, 4, 2, 1],
  '~': [0, 7, 7, 2, 0],
};
const CH = Object.keys(GL);
const CI = new Map(CH.map((ch, i) => [ch, i]));
export const FLIP = CH.filter((ch) => /[A-Z0-9]/.test(ch));
const atlases = new Map<string, Cv>();

function atlas(col: string): Cv {
  let a = atlases.get(col);
  if (a) return a;
  a = document.createElement('canvas');
  a.width = CH.length * 4;
  a.height = 5;
  const c = a.getContext('2d') as Ctx;
  c.fillStyle = col;
  CH.forEach((ch, i) =>
    GL[ch].forEach((row, y) => {
      for (let x = 0; x < 3; x++) if (row & (4 >> x)) c.fillRect(i * 4 + x, y, 1, 1);
    }),
  );
  atlases.set(col, a);
  return a;
}

export function glyph(
  c: Ctx,
  ch: string,
  x: number,
  y: number,
  col: string,
  k = 1,
  r0 = 0,
  r1 = 5,
) {
  const i = CI.get(ch);
  if (i === undefined || ch === ' ' || r1 <= r0) return;
  c.drawImage(atlas(col), i * 4, r0, 3, r1 - r0, x, y + r0 * k, 3 * k, (r1 - r0) * k);
}

export function text(c: Ctx, s: string | number, x: number, y: number, col: string, k = 1) {
  const u = String(s).toUpperCase();
  for (let i = 0; i < u.length; i++) glyph(c, u[i], x + i * 4 * k, y, col, k);
}

export const tw = (s: string | number, k = 1) => (String(s).length * 4 - 1) * k;

export function rect(c: Ctx, x: number, y: number, w: number, h: number, col: string) {
  c.fillStyle = col;
  c.fillRect(Math.round(x), Math.round(y), w, h);
}

export function line(c: Ctx, x0: number, y0: number, x1: number, y1: number, col: string) {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0),
    dy = -Math.abs(y1 - y0),
    sx = x0 < x1 ? 1 : -1,
    sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  c.fillStyle = col;
  for (let n = 0; n < 400; n++) {
    c.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

export function disc(c: Ctx, cx: number, cy: number, r: number, col: string) {
  c.fillStyle = col;
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y) + 0.35);
    c.fillRect(cx - w, cy + y, w * 2 + 1, 1);
  }
}

export function box(c: Ctx, x: number, y: number, w: number, h: number, r: Ramp) {
  rect(c, x, y, w, h, P.ink);
  rect(c, x + 1, y + 1, w - 2, h - 2, r[1]);
  rect(c, x + 1, y + 1, w - 2, 1, r[3]);
  rect(c, x + 1, y + 2, 1, h - 3, r[2]);
  rect(c, x + 1, y + h - 2, w - 2, 1, r[0]);
  rect(c, x + w - 2, y + 2, 1, h - 3, r[0]);
}

function rivet(c: Ctx, x: number, y: number, r: Ramp) {
  rect(c, x, y, 1, 1, r[3]);
  rect(c, x + 1, y + 1, 1, 1, r[0]);
}

export function ballTone(d: number, r: number, k: number): number {
  if (d > r - 0.7) return 0;
  if (k > 0.55) return 3;
  if (k > 0.25) return 2;
  if (k > -0.1) return 1;
  return 0;
}

export function ball(c: Ctx, cx: number, cy: number, r: number, ramp: Ramp, half?: boolean) {
  for (let y = -r; y <= (half ? 0 : r); y++)
    for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d > r + 0.35) continue;
      const k = (-x - y) / (r * 1.6) + 0.35 - d / (r * 3);
      rect(c, cx + x, cy + y, 1, 1, ramp[ballTone(d, r, k)]);
    }
}

export function canvas(w: number, h: number): [Cv, Ctx] {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, w);
  cv.height = Math.max(1, h);
  const c = cv.getContext('2d') as Ctx;
  c.imageSmoothingEnabled = false;
  return [cv, c];
}

interface Palette {
  ink: string;
  lamp: string;
  legend: string;
  green: string;
  pink: string;
  paper: string;
  red: string;
  rhi: string;
  rlo: string;
  taxi: string;
  thi: string;
  mute: string;
  wall: string[];
  steel: string[];
  enamel: string[];
  brass: string[];
  paperR: string[];
  redR: string[];
  glass: string[];
  wood: string[];
  sky: string[];
  greenR: string[];
  amber: string[];
  flap: string[];
  glow: { green: string; red: string; gold: string; amber: string };
  copper: string[];
  leather: string[][];
  wicker: string[];
  back: string[];
  shadow: string;
  tape: Record<
    'ink' | 'dim' | 'green' | 'lit' | 'dusk' | 'duskE' | 'wall' | 'red' | 'gold' | 'shade' | 'low',
    string
  >;
}

interface Sprites {
  gearBig: Cv[];
  gearMid: Cv[];
  gearSmall: Cv[];
  gearClock: Cv[];
  fan: Cv[];
  wheel: Cv[];
  clock: Cv;
  clockRed: Cv;
  coil: Cv;
  bell: Cv;
}

export let P = {} as Palette;
export let SPR = {} as Sprites;

function palette(p: ScenePane): Palette {
  const k = (n: string) => p.css('--m-' + n) || '#000000';
  const ink = k('ink'),
    slat = k('slat'),
    slo = k('slat-lo'),
    sed = k('slat-edge'),
    green = k('green'),
    felt = k('felt');
  const taxi = k('taxi'),
    thi = k('taxi-hi'),
    tlo = k('taxi-lo'),
    paper = k('paper'),
    mute = k('mute'),
    red = k('red');
  const rhi = k('red-hi'),
    rlo = k('red-lo'),
    lamp = k('lamp'),
    rare = k('rare'),
    pink = k('pink'),
    legend = k('legend');
  return {
    ink,
    lamp,
    legend,
    green,
    pink,
    paper,
    red,
    rhi,
    rlo,
    taxi,
    thi,
    mute,
    wall: [mix(sed, ink, 0.55), sed, mix(sed, slo, 0.5), slo],
    steel: [sed, slo, mix(slo, slat, 0.55), slat, mix(slat, mute, 0.45)],
    enamel: [
      mix(felt, ink, 0.55),
      mix(felt, ink, 0.2),
      felt,
      mix(felt, green, 0.3),
      mix(felt, green, 0.55),
    ],
    brass: [mix(mix(tlo, ink, 0.45), rlo, 0.3), tlo, taxi, thi],
    paperR: [mix(paper, slo, 0.6), mix(paper, slo, 0.35), mix(paper, tlo, 0.12), paper],
    redR: [mix(rlo, ink, 0.4), rlo, red, rhi],
    glass: [
      mix(rare, ink, 0.88),
      mix(rare, ink, 0.76),
      mix(rare, ink, 0.55),
      mix(rare, paper, 0.35),
    ],
    wood: [
      mix(rlo, ink, 0.62),
      mix(mix(tlo, rlo, 0.5), ink, 0.4),
      mix(mix(tlo, rlo, 0.4), ink, 0.15),
      mix(tlo, taxi, 0.25),
    ],
    sky: [mix(rare, ink, 0.9), mix(rare, ink, 0.8), mix(mix(rare, pink, 0.5), ink, 0.72)],
    greenR: [mix(green, ink, 0.6), mix(green, felt, 0.4), green, mix(green, paper, 0.55)],
    amber: [mix(tlo, ink, 0.5), tlo, legend, mix(legend, paper, 0.5)],
    flap: [mix(ink, sed, 0.3), sed, mix(sed, slo, 0.45)],
    glow: { green: mix(green, paper, 0.25), red: rhi, gold: thi, amber: legend },
    copper: ['#4f231d', '#843f25', '#b5642e', '#db9a4a', '#f0c27a'],
    leather: [
      ['#2a0d18', '#561626', '#86263a', '#b04848'],
      ['#0e221c', '#1a3c2c', '#2c5e3e', '#4a8450'],
      ['#111631', '#1d2a56', '#2e427e', '#4e66a6'],
      ['#3f2a1e', '#6f4a2e', '#a07444', '#c9a064'],
      ['#0f0c14', '#1f1a26', '#2f2838', '#4a4054'],
    ],
    wicker: ['#3f2c26', '#6e4c34', '#9c7449', '#c49e68'],
    back: [
      mix(rlo, ink, 0.86),
      mix(mix(tlo, rlo, 0.5), ink, 0.74),
      mix(mix(tlo, rlo, 0.5), ink, 0.66),
    ],
    shadow: mix(mix(sed, ink, 0.55), ink, 0.45),
    tape: {
      ink,
      dim: mix(ink, paper, 0.42),
      green: mix(mix(green, felt, 0.25), ink, 0.62),
      lit: mix(paper, mix(slo, ink, 0.5), 0.55),
      dusk: mix(mix(paper, slo, 0.5), mix(sed, tlo, 0.3), 0.55),
      duskE: mix(mix(sed, tlo, 0.3), ink, 0.3),
      wall: mix(mix(sed, ink, 0.2), tlo, 0.18),
      red: mix(rlo, ink, 0.3),
      gold: mix(tlo, ink, 0.25),
      shade: mix(paper, slo, 0.22),
      low: mix(mix(paper, slo, 0.35), tlo, 0.1),
    },
  };
}

export function hubTone(d: number, lit: number): string {
  if (d < 1.2) return P.ink;
  if (lit > 0.1) return P.brass[3];
  if (lit > -0.15) return P.brass[2];
  return P.brass[1];
}

export function gearTone(v: number, ramp: Ramp): string {
  if (v > 0.4) return ramp[3];
  if (v > 0) return ramp[2];
  if (v > -0.4) return ramp[1];
  return ramp[0];
}

function gearFrames(r: number, teeth: number, F: number, ramp: Ramp, holes: boolean): Cv[] {
  const S = r * 2 + 3,
    out: Cv[] = [];
  for (let f = 0; f < F; f++) {
    const [cv, c] = canvas(S, S),
      a0 = (f / F) * (TAU / teeth),
      m = S >> 1;
    const inside = (x: number, y: number) => {
      const dx = x - m,
        dy = y - m,
        d = Math.hypot(dx, dy);
      let a = Math.atan2(dy, dx) - a0;
      a = ((a % TAU) + TAU) % TAU;
      const tooth = (a / (TAU / teeth)) % 1 < 0.5;
      if (d > (tooth ? r : r - 2) + 0.3) return 0;
      if (d < r * 0.3) return 2;
      if (holes && d > r * 0.42 && d < r - 3.5) {
        let b = Math.atan2(dy, dx) - a0 * 0;
        b = (((b - a0) % TAU) + TAU) % TAU;
        if ((b / (TAU / 5)) % 1 > 0.32) return 3;
      }
      return 1;
    };
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const k = inside(x, y);
        if (!k) {
          if (inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1))
            rect(c, x, y, 1, 1, P.ink);
          continue;
        }
        if (k === 3) {
          rect(c, x, y, 1, 1, P.ink);
          continue;
        }
        const dx = x - m,
          dy = y - m,
          lit = (-dx - dy) / (r * 1.5);
        if (k === 2) {
          rect(c, x, y, 1, 1, hubTone(Math.hypot(dx, dy), lit));
          continue;
        }
        rect(c, x, y, 1, 1, gearTone(lit, ramp));
      }
    out.push(cv);
  }
  return out;
}

function fanFrames(r: number, F: number): Cv[] {
  const S = r * 2 + 1,
    out: Cv[] = [];
  for (let f = 0; f < F; f++) {
    const [cv, c] = canvas(S, S),
      a0 = (f / F) * (TAU / 4);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = x - r,
          dy = y - r,
          d = Math.hypot(dx, dy);
        if (d > r - 1) continue;
        let a = Math.atan2(dy, dx) - a0 - d * 0.09;
        a = ((a % TAU) + TAU) % TAU;
        const blade = (a / (TAU / 4)) % 1 < 0.42 && d > 2;
        if (d < 2.2) rect(c, x, y, 1, 1, d < 1 ? P.brass[3] : P.brass[1]);
        else if (blade) rect(c, x, y, 1, 1, (a / (TAU / 4)) % 1 < 0.12 ? P.steel[4] : P.steel[2]);
      }
    out.push(cv);
  }
  return out;
}

const halos = new Map<string, Cv>();
const HALO_CAP = 160;

export function halo(col: string, r: number, dens: number): Cv {
  const key = col + r + dens;
  const h = halos.get(key);
  if (h) return h;
  const [cv, c] = canvas(r * 2 + 1, r * 2 + 1);
  c.globalAlpha = Math.min(1, dens * 0.2);
  disc(c, r, r, r, col);
  c.globalAlpha = Math.min(1, dens * 0.3);
  disc(c, r, r, Math.round(r * 0.55), col);
  c.globalAlpha = 1;
  halos.set(key, cv);
  if (halos.size > HALO_CAP) halos.delete(halos.keys().next().value as string);
  return cv;
}

function bellWidth(y: number): number {
  if (y < 2) return 2;
  if (y < 6) return 3 + ((y - 2) >> 1);
  return 5;
}

function bellTone(x: number, w: number): string {
  if (Math.abs(x) === w) return P.ink;
  if (x < -1) return P.brass[3];
  if (x < 2) return P.brass[2];
  return P.brass[1];
}

function sprites(): Sprites {
  const bell = canvas(11, 10);
  {
    const c = bell[1];
    for (let y = 0; y < 8; y++) {
      const w = bellWidth(y);
      for (let x = -w; x <= w; x++) rect(c, 5 + x, y + 1, 1, 1, bellTone(x, w));
    }
    rect(c, 0, 8, 11, 1, P.ink);
    rect(c, 1, 8, 9, 1, P.brass[0]);
    rect(c, 5, 0, 1, 1, P.ink);
  }
  return {
    gearBig: gearFrames(12, 12, 6, P.steel.slice(1), true),
    gearMid: gearFrames(8, 8, 6, P.steel.slice(1), false),
    gearSmall: gearFrames(5, 6, 6, P.brass, false),
    gearClock: gearFrames(6, 7, 6, P.brass, false),
    fan: fanFrames(11, 6),
    wheel: gearFrames(4, 10, 6, P.brass, false),
    clock: clockSprite(16, false),
    clockRed: clockSprite(16, true),
    coil: coilSprite(),
    bell: bell[0],
  };
}

export function ensureArt(p: ScenePane): void {
  if (!('ink' in P)) P = palette(p);
  if (!('bell' in SPR)) SPR = sprites();
}

export function gearAt(c: Ctx, frames: Cv[], cx: number, cy: number, ang: number, teeth: number) {
  const per = TAU / teeth,
    f = Math.floor(((((ang % per) + per) % per) / per) * frames.length) % frames.length,
    cv = frames[f];
  c.drawImage(cv, Math.round(cx - (cv.width >> 1)), Math.round(cy - (cv.height >> 1)));
}

function parquetTone(px: number, row: number, pw: number): string {
  if ((px + row * 3) % pw === 0) return P.wood[0];
  if ((Math.floor((px + row * 3) / pw) + row) % 3 === 0 || row > 6) return P.wood[2];
  return P.wood[1];
}

function paintWall(
  c: Ctx,
  pc: Ctx,
  W: number,
  H: number,
  side: 0 | 1,
  L: LeftLayout | RightLayout,
) {
  const img = c.createImageData(W, H),
    d = img.data,
    cols = P.wall.map(hex),
    lit = [P.wall[1], P.wall[2], P.wall[3], mix(P.wall[3], P.paper, 0.12)].map(hex);
  const sh = shafts(side, W),
    pool = 'lamp' in L ? { x: L.lamp.x, y: L.lamp.len + 3 } : null;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const px = side ? W - 1 - x : x,
        gx = px % 26,
        gy = (y + 9) % 40;
      let k = 1;
      if (gx === 0 || gy === 0) k = 0;
      else if (gx === 1 || gy === 1) k = 3;
      else if ((gx === 3 || gx === 23) && (gy === 3 || gy === 37)) k = 3;
      else if ((gx === 4 || gx === 24) && (gy === 4 || gy === 38)) k = 0;
      let up = inShaft(sh, x, y);
      if (pool && y > pool.y && y < pool.y + 60 && Math.abs(x - pool.x) < 9 + (y - pool.y) * 0.5)
        up = true;
      const [r, g, b] = up ? lit[k] : cols[k],
        i = (y * W + x) * 4;
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  const wy = 8,
    wh = 44;
  for (let i = 0; ; i++) {
    const ox = 4 + i * 17,
      x = side ? W - ox - 12 : ox;
    if (ox > W) break;
    rect(c, x - 1, wy - 1, 14, wh + 2, P.ink);
    rect(c, x, wy, 12, wh, P.sky[0]);
    rect(c, x, wy + 18, 12, 14, P.sky[1]);
    rect(c, x, wy + 32, 12, wh - 32, P.sky[2]);
    const sr = rng(i * 97 + side * 13 + 5);
    for (let j = 0; j < 12;) {
      const bw = 2 + Math.floor(sr() * 4),
        bh = 6 + Math.floor(sr() * 16);
      rect(c, x + j, wy + wh - bh, Math.min(bw, 12 - j), bh, P.wall[0]);
      j += bw;
    }
    rect(c, x + 5, wy, 2, wh, P.wall[1]);
    rect(c, x, wy + 14, 12, 1, P.wall[1]);
    rect(c, x, wy + 29, 12, 1, P.wall[1]);
    rect(c, x - 1, wy + wh + 1, 14, 2, P.steel[2]);
    rect(c, x - 1, wy + wh + 3, 14, 1, P.ink);
  }
  const fy = L.floor;
  rect(c, 0, fy - 2, W, 2, P.ink);
  rect(c, 0, fy - 2, W, 1, P.wood[1]);
  for (let y = fy; y < H; y++) {
    const row = y - fy,
      pw = 6 + row;
    for (let x = 0; x < W; x++) {
      const px = side ? W - 1 - x : x;
      rect(c, x, y, 1, 1, parquetTone(px, row, pw));
    }
  }
  for (const px of side ? [W - 30, W - 66] : [44, 96]) {
    if (px < 2 || px > W - 4) continue;
    rect(pc, px - 1, 0, 5, H, P.ink);
    rect(pc, px, 0, 3, H, P.wall[3]);
    rect(pc, px, 0, 1, H, P.steel[2]);
    rect(pc, px + 2, 0, 1, H, P.wall[1]);
    for (let y = 30; y < H; y += 44) {
      rect(pc, px - 1, y, 5, 3, P.steel[2]);
      rect(pc, px - 1, y + 2, 5, 1, P.wall[0]);
    }
  }
  rect(pc, 0, 57, W, 3, P.ink);
  rect(pc, 0, 57, W, 1, P.wall[3]);
  for (let x = side ? 2 : 4; x < W; x += 9) rect(pc, x, 58, 1, 1, P.steel[2]);
  rect(pc, 0, 0, W, 6, P.ink);
  rect(pc, 0, 0, W, 5, P.steel[1]);
  rect(pc, 0, 0, W, 1, P.steel[3]);
  rect(pc, 0, 4, W, 1, P.steel[0]);
  for (let x = 3; x < W; x += 8) rivet(pc, x, 2, P.steel);
}

interface LedgerOpts {
  shadeY?: number;
  dbl?: boolean;
  label?: boolean;
}

function bandTone(dk: number, i: number, w: number): string {
  if (dk) return P.brass[1];
  if (i === 1) return P.brass[3];
  if (i === w - 2) return P.brass[1];
  return P.brass[2];
}

function ledger(c: Ctx, x: number, y: number, w: number, h: number, R: Ramp, o: LedgerOpts = {}) {
  const sh = o.shadeY === undefined ? -1 : o.shadeY;
  for (let r = 0; r < h; r++) {
    const yy = y + r,
      dk = yy < sh ? 1 : 0;
    const T = (i: number) => R[Math.max(0, i - dk)];
    for (let i = 0; i < w; i++) {
      let col: string;
      if (r === h - 1 || i === w - 1) col = P.ink;
      else if (r === 0 || i === 0) col = T(0);
      else if (i === 1) col = T(3);
      else if (i === w - 2 && w > 4) col = T(1);
      else col = T(2);
      const band = r === 2 || r === h - 4 || (o.dbl && (r === 4 || r === h - 6));
      if (band && i > 0 && i < w - 1 && r > 0 && r < h - 1) col = bandTone(dk, i, w);
      if (o.label && w >= 6 && r >= 7 && r <= 10 && i >= 2 && i <= w - 3)
        col = i === w - 3 ? P.paperR[2] : P.paperR[3];
      rect(c, x + i, yy, 1, 1, col);
    }
  }
}

function lyingTone(r: number, i: number, bw: number, hh: number, R: Ramp): string {
  if (r === hh - 1 || i === bw - 1) return P.ink;
  if (r === 0 || i === 0) return R[0];
  if (r === 1) return R[3];
  if (r === hh - 2) return R[1];
  return R[2];
}

function lying(c: Ctx, x: number, y: number, bw: number, hh: number, R: Ramp) {
  for (let r = 0; r < hh; r++)
    for (let i = 0; i < bw; i++) {
      let col = lyingTone(r, i, bw, hh, R);
      if ((i === 2 || i === bw - 3) && r > 0 && r < hh - 1) col = r === 1 ? P.brass[3] : P.brass[2];
      if (hh === 5 && r >= 1 && r <= 3 && i >= (bw >> 1) - 2 && i <= (bw >> 1) + 1)
        col = r === 3 ? P.paperR[2] : P.paperR[3];
      rect(c, x + i, y + r, 1, 1, col);
    }
}

function flatStack(c: Ctx, x: number, floorY: number, maxW: number, sr: () => number): number {
  const n = 2 + (sr() < 0.5 ? 1 : 0);
  let y = floorY,
    used = 0;
  for (let k = 0; k < n; k++) {
    const R = P.leather[Math.floor(sr() * 5)],
      hh = 4 + (sr() < 0.5 ? 1 : 0),
      bw = maxW - 2 - Math.floor(sr() * 3),
      ox = Math.floor(sr() * (maxW - bw + 1));
    y -= hh;
    lying(c, x + ox, y, bw, hh, R);
    used = Math.max(used, ox + bw);
  }
  return used;
}

function bookend(c: Ctx, x: number, floorY: number) {
  rect(c, x - 1, floorY - 9, 5, 9, P.ink);
  rect(c, x, floorY - 8, 3, 8, P.brass[2]);
  rect(c, x, floorY - 8, 1, 8, P.brass[3]);
  rect(c, x, floorY - 8, 3, 1, P.brass[3]);
  rect(c, x + 2, floorY - 7, 1, 7, P.brass[1]);
}

function bookcase(
  c: Ctx,
  x0: number,
  y0: number,
  w: number,
  h: number,
  seed: number,
): LiveLedger[] {
  const sr = rng(seed),
    live: LiveLedger[] = [];
  const ix0 = x0 + 3,
    ix1 = x0 + w - 3,
    top = y0 + 5,
    bot = y0 + h - 4,
    ih = bot - top;
  let n = 5;
  while (n > 1 && Math.floor((ih - (n - 1) * 3) / n) < 24) n--;
  const ch = Math.floor((ih - (n - 1) * 3) / n);
  if (ch < 15 || ix1 - ix0 < 24) return live;
  rect(c, x0, y0, w, h, P.ink);
  rect(c, ix0, top, ix1 - ix0, ih, P.back[1]);
  for (let x = ix0 + 8; x < ix1 - 3; x += 10) rect(c, x, top, 1, ih, P.back[0]);
  rect(c, ix0, top, 2, ih, P.back[0]);
  rect(c, x0 + 1, y0 + 1, 1, h - 2, P.wood[3]);
  rect(c, x0 + 2, y0 + 1, 1, h - 2, P.wood[2]);
  rect(c, x0 + w - 3, y0 + 1, 1, h - 2, P.wood[1]);
  rect(c, x0 + w - 2, y0 + 1, 1, h - 2, P.wood[0]);
  rect(c, x0 - 1, y0 - 1, w + 2, 6, P.ink);
  rect(c, x0, y0, w, 1, P.wood[3]);
  rect(c, x0, y0 + 1, w, 2, P.wood[2]);
  rect(c, x0, y0 + 3, w, 1, P.wood[1]);
  rect(c, x0 + 1, bot, w - 2, 1, P.wood[3]);
  rect(c, x0 + 1, bot + 1, w - 2, 2, P.wood[1]);
  rect(c, x0 + 1, bot + 2, w - 2, 1, P.wood[0]);
  const feat = {
    topped: Math.floor(sr() * n),
    end: Math.floor(sr() * n),
    stack: Math.floor(sr() * n),
  };
  if (n > 1 && feat.stack === feat.topped) feat.stack = (feat.stack + 1) % n;
  for (let k = 0; k < n; k++) {
    const ct = top + k * (ch + 3),
      cb = k === n - 1 ? bot : ct + ch;
    rect(c, ix0, ct, ix1 - ix0, 2, P.back[0]);
    if (k < n - 1) {
      rect(c, x0 + 1, cb, w - 2, 1, P.wood[3]);
      rect(c, x0 + 1, cb + 1, w - 2, 1, P.wood[2]);
      rect(c, x0 + 1, cb + 2, w - 2, 1, P.wood[0]);
    }
    const maxH = Math.min(22, cb - ct - 1),
      shadeY = ct + 2,
      xe = ix1 - 1;
    let x = ix0 + 1,
      toppedDone = feat.topped !== k,
      endDone = feat.end !== k,
      stackDone = feat.stack !== k,
      books = 0;
    const stackAt = ix0 + Math.floor((xe - ix0) * (0.3 + sr() * 0.35));
    while (x < xe - 4) {
      if (!stackDone && x >= stackAt && xe - x >= 16) {
        x += flatStack(c, x, cb, Math.min(18, xe - x - 1), sr) + 2;
        stackDone = true;
        continue;
      }
      if (books > 1 && sr() < 0.08) {
        x += 2 + Math.floor(sr() * 3);
        continue;
      }
      const R = P.leather[Math.floor(sr() * 5)],
        run = sr() < 0.5 ? 2 + Math.floor(sr() * 3) : 1,
        bw = 4 + Math.floor(sr() * 4);
      const bh = maxH - Math.floor(Math.pow(sr(), 1.6) * (maxH - 11)),
        label = bw >= 6 && sr() < 0.45,
        dbl = sr() < 0.4;
      for (let j = 0; j < run && x + bw <= xe; j++, books++) {
        if (!toppedDone && books > 1 && j === 0 && x + 18 <= xe) {
          const sh = Math.min(16, cb - ct - 7),
            sw = 5,
            R2 = P.leather[(P.leather.indexOf(R) + 2) % 5];
          for (let q = 0; q < 3; q++)
            ledger(c, x + q * sw, cb - sh, sw, sh, R, {
              label: q === 1 ? false : label,
              dbl,
              shadeY,
            });
          lying(c, x, cb - sh - 4, sw * 3, 4, R2);
          x += sw * 3;
          toppedDone = true;
          books += 3;
          break;
        }
        const isLive =
          live.length < 4 &&
          bw >= 5 &&
          sr() < 0.3 &&
          (!live.length || x - live[live.length - 1].x > 14 || live[live.length - 1].k !== k);
        if (isLive) {
          const lh = Math.min(bh, cb - ct - 8),
            [cv, bc] = canvas(bw, lh + 4);
          ledger(bc, 0, 4, bw, lh, R, { label, dbl });
          live.push({ cv, x, y: cb - lh - 4, w: bw, h: lh, k });
        } else ledger(c, x, cb - bh, bw, bh, R, { label, dbl, shadeY });
        x += bw;
      }
      if (!endDone && books > 2 && x + 7 <= xe && sr() < 0.5) {
        bookend(c, x + 1, cb);
        x += 6;
        endDone = true;
      }
    }
  }
  return live;
}

function flapHousing(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  N: number,
  n: number,
  pitch = 9,
  off = 0,
) {
  box(c, x, y, w, h, P.brass);
  rect(c, x + 2, y + 2, w - 4, 11, P.steel[1]);
  rect(c, x + 2, y + 2, w - 4, 1, P.steel[3]);
  rect(c, x + 2, y + 13, w - 4, h - 15, P.ink);
  box(c, x + ((w - 34) >> 1), y + 3, 34, 10, P.brass);
  for (let r = 0; r < n; r++) {
    const ry = y + 15 + r * pitch + off;
    if (pitch > 9 && r) rect(c, x + 3, ry - off - 1, w - 6, 1, P.flap[0]);
    rect(c, x + 3, ry + 2, 3, 3, P.redR[0]);
    for (let i = 0; i < N; i++) {
      const cx = x + 8 + i * 6;
      rect(c, cx, ry, 5, 7, P.flap[1]);
      rect(c, cx, ry, 5, 1, P.flap[2]);
      rect(c, cx, ry + 6, 5, 1, P.flap[0]);
      rect(c, cx, ry + 3, 1, 1, P.ink);
      rect(c, cx + 4, ry + 3, 1, 1, P.ink);
    }
  }
  c.globalAlpha = 0.07;
  for (let yy = y + 13; yy < y + h - 2; yy++) {
    const k = yy - y - 13,
      x0 = x + 2 + Math.round(w * 0.18) + (k >> 1);
    rect(c, x0, yy, Math.max(0, Math.min(7, x + w - 2 - x0)), 1, P.paper);
    const x1 = x0 + 11;
    if (x1 < x + w - 4) rect(c, x1, yy, 2, 1, P.paper);
  }
  c.globalAlpha = 1;
  for (const [rx, ry] of [
    [x + 4, y + 5],
    [x + w - 6, y + 5],
  ])
    screw(c, rx, ry);
}

export function paintRail(c: Ctx, W: number, L: LeftLayout | RightLayout, side: 0 | 1) {
  const ry = L.rail;
  for (let k = 0; ; k++) {
    const ox = 6 + k * 15,
      x = side ? W - 1 - ox : ox;
    if (ox > W) break;
    rect(c, x - 1, ry, 3, 26, P.ink);
    rect(c, x, ry, 1, 26, P.brass[1]);
    rect(c, x - 2, ry + 22, 5, 3, P.ink);
    rect(c, x - 1, ry + 22, 3, 2, P.brass[1]);
  }
  rect(c, 0, ry - 1, W, 4, P.ink);
  rect(c, 0, ry, W, 2, P.brass[2]);
  rect(c, 0, ry, W, 1, P.brass[3]);
  rect(c, 0, ry + 11, W, 2, P.ink);
  rect(c, 0, ry + 11, W, 1, P.brass[1]);
}

export function bezelOuterTone(lit: number): number {
  if (lit > 0.45) return 3;
  if (lit > -0.05) return 2;
  if (lit > -0.55) return 1;
  return 0;
}

export function bezelInnerTone(lit: number): number {
  if (lit < -0.45) return 3;
  if (lit < 0.05) return 2;
  if (lit < 0.55) return 1;
  return 0;
}

function clockSprite(r: number, red: boolean): Cv {
  const out = r + 4,
    R = r + 5,
    S = R * 2 + 1,
    [cv, c] = canvas(S, S),
    m = R;
  const face = red
    ? [mix(P.paper, P.red, 0.28), mix(P.paperR[2], P.red, 0.36)]
    : [P.paper, P.paperR[2]];
  const isIn = (x: number, y: number) => Math.hypot(x - m, y - m) <= out + 0.5,
    aa = mix(P.ink, P.wall[1], 0.5);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x - m,
        dy = y - m,
        d = Math.hypot(dx, dy);
      if (d > out + 0.5) {
        if (
          (isIn(x - 1, y) ? 1 : 0) +
            (isIn(x + 1, y) ? 1 : 0) +
            (isIn(x, y - 1) ? 1 : 0) +
            (isIn(x, y + 1) ? 1 : 0) >=
          2
        )
          rect(c, x, y, 1, 1, aa);
        continue;
      }
      const lit = d ? (-dx - dy) / (d * 1.414) : 0;
      let col: string;
      if (d > out - 0.5) col = P.ink;
      else if (d > r + 1.5) col = P.brass[bezelOuterTone(lit)];
      else if (d > r + 0.5) col = P.brass[bezelInnerTone(lit)];
      else if (d > r - 0.5) col = P.ink;
      else if (d > r - 1.5 && lit > 0.2) col = face[1];
      else col = (dx + dy) / r > 0.75 && d > r * 0.62 ? face[1] : face[0];
      rect(c, x, y, 1, 1, col);
    }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU,
      sx = Math.sin(a),
      cy = -Math.cos(a);
    if (i % 3 === 0) {
      for (let q = 2; q <= 5; q++)
        rect(c, Math.round(m + sx * (r - q)), Math.round(m + cy * (r - q)), 1, 1, P.ink);
      const px = Math.round(-cy),
        py = Math.round(sx);
      for (let q = 2; q <= 4; q++)
        for (const sg of [1, -1])
          rect(
            c,
            Math.round(m + sx * (r - q)) + px * sg,
            Math.round(m + cy * (r - q)) + py * sg,
            1,
            1,
            P.paperR[1],
          );
    } else
      rect(
        c,
        Math.round(m + sx * (r - 3) - 0.5),
        Math.round(m + cy * (r - 3) - 0.5),
        2,
        2,
        P.paperR[0],
      );
  }
  for (let y = 0; y < m; y++)
    for (let x = 0; x < m; x++) {
      const dx = x - m,
        dy = y - m,
        d = Math.hypot(dx, dy),
        a = (Math.atan2(dy, dx) * 180) / Math.PI + 360;
      if (d > r - 6.5 && d < r - 5.5 && a > 198 && a < 252) rect(c, x, y, 1, 1, P.glass[3]);
      else if (d > r - 7.5 && d < r - 6.5 && a > 208 && a < 240)
        rect(c, x, y, 1, 1, mix(P.glass[3], P.paper, 0.5));
    }
  return cv;
}

export function brush(
  c: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: string,
  n: number,
) {
  const o = n >> 1,
    dx = x1 - x0,
    dy = y1 - y0,
    k = Math.max(Math.abs(dx), Math.abs(dy), 1);
  c.fillStyle = col;
  for (let i = 0; i <= k; i++)
    c.fillRect(Math.round(x0 + (dx * i) / k) - o, Math.round(y0 + (dy * i) / k) - o, n, n);
}

export function screw(c: Ctx, x: number, y: number) {
  rect(c, x, y, 2, 2, P.brass[2]);
  rect(c, x, y, 1, 1, P.brass[3]);
  rect(c, x + 1, y + 1, 1, 1, P.ink);
}

const jarHW = (j: number) =>
  j < 11 ? Math.floor(Math.sqrt(11.3 * 11.3 - (11 - j) * (11 - j))) : 11;

function jarTone(edge: boolean, x: number, cx: number): string {
  if (edge) return x < cx ? P.glass[3] : P.ink;
  if (x < cx + 5) return mix(P.wall[1], P.glass[2], 0.45);
  return mix(P.wall[0], P.glass[1], 0.5);
}

function paintTicker(c: Ctx, L: RightLayout) {
  const tk = L.ticker,
    cx = tk.cx,
    ty = tk.y,
    fl = L.floor,
    sy = ty + 36;
  rect(c, cx - 3, sy, 7, fl - sy, P.ink);
  rect(c, cx - 2, sy, 5, fl - sy, P.steel[1]);
  rect(c, cx - 1, sy, 1, fl - sy, P.steel[3]);
  rect(c, cx + 1, sy, 1, fl - sy, P.steel[0]);
  for (let y = sy + 16; y < fl - 10; y += 30) {
    rect(c, cx - 4, y, 9, 3, P.ink);
    rect(c, cx - 3, y, 7, 1, P.brass[3]);
    rect(c, cx - 3, y + 1, 7, 1, P.brass[1]);
  }
  rect(c, cx - 9, fl - 6, 19, 6, P.ink);
  rect(c, cx - 8, fl - 5, 17, 4, P.steel[2]);
  rect(c, cx - 8, fl - 5, 17, 1, P.steel[4]);
  box(c, cx - 7, ty + 30, 15, 7, P.brass);
  rect(c, cx - 5, ty + 32, 1, 3, P.brass[3]);
  const inJar = (x: number, y: number) => {
    const j = y - ty;
    return j >= 0 && j <= 25 && Math.abs(x - cx) <= jarHW(j);
  };
  const midL = mix(P.glass[3], P.wall[1], 0.5),
    midR = mix(P.ink, P.wall[1], 0.5);
  for (let y = ty - 1; y <= ty + 25; y++)
    for (let x = cx - 12; x <= cx + 12; x++) {
      if (!inJar(x, y)) {
        const nb =
          (inJar(x - 1, y) ? 1 : 0) +
          (inJar(x + 1, y) ? 1 : 0) +
          (inJar(x, y - 1) ? 1 : 0) +
          (inJar(x, y + 1) ? 1 : 0);
        if (nb >= 2) rect(c, x, y, 1, 1, x < cx ? midL : midR);
        continue;
      }
      const edge = !inJar(x - 1, y) || !inJar(x + 1, y) || !inJar(x, y - 1);
      rect(c, x, y, 1, 1, jarTone(edge, x, cx));
    }
  rect(c, cx - 2, ty - 3, 5, 3, P.ink);
  rect(c, cx - 1, ty - 2, 3, 1, P.brass[3]);
  rect(c, cx - 1, ty - 1, 3, 1, P.brass[1]);
  box(c, cx - 6, ty + 15, 15, 10, P.brass);
  rect(c, cx - 6, ty + 11, 3, 3, P.ink);
  rect(c, cx - 6, ty + 11, 1, 1, P.steel[3]);
  rect(c, cx - 11, ty + 15, 1, 4, P.ink);
  rect(c, cx - 10, ty + 17, 13, 2, P.paper);
  rect(c, cx - 10, ty + 18, 13, 1, P.paperR[2]);
  for (let y = ty; y < ty + 12; y++)
    for (let x = cx - 11; x < cx; x++) {
      const dx = x - cx,
        dy = y - (ty + 11),
        d = Math.hypot(dx, dy),
        a = (Math.atan2(dy, dx) * 180) / Math.PI + 360;
      if (d > 8.5 && d < 9.5 && a > 200 && a < 247) rect(c, x, y, 1, 1, P.paper);
      else if (d > 7.5 && d < 8.5 && a > 212 && a < 236) rect(c, x, y, 1, 1, P.glass[3]);
    }
  rect(c, cx - 9, ty + 11, 1, 4, P.paper);
  rect(c, cx - 8, ty + 12, 1, 3, P.glass[3]);
  box(c, cx - 14, ty + 25, 29, 6, P.brass);
  for (const rx of [cx - 11, cx + 10]) {
    rect(c, rx, ty + 27, 2, 2, P.brass[3]);
    rect(c, rx + 1, ty + 28, 1, 1, P.ink);
  }
  const r = L.roller,
    bx = r.x + r.w - 3;
  rect(c, bx - 1, r.y + 4, 4, ty + 27 - r.y - 4, P.ink);
  rect(c, bx, r.y + 4, 2, ty + 26 - r.y - 4, P.steel[2]);
  rect(c, bx, r.y + 4, 1, ty + 26 - r.y - 4, P.steel[4]);
  rect(c, bx - 1, ty + 25, cx - 14 - bx + 2, 3, P.ink);
  rect(c, bx, ty + 26, cx - 14 - bx + 1, 1, P.steel[3]);
}

export function drawRoller(c: Ctx, L: RightLayout) {
  const r = L.roller;
  rect(c, r.x, r.y, r.w, 5, P.ink);
  rect(c, r.x + 1, r.y + 1, r.w - 2, 1, P.brass[3]);
  rect(c, r.x + 1, r.y + 2, r.w - 2, 1, P.brass[2]);
  rect(c, r.x + 1, r.y + 3, r.w - 2, 1, P.brass[1]);
  rect(c, r.x + 1, r.y + 1, 1, 3, P.steel[3]);
  rect(c, r.x + r.w - 2, r.y + 1, 1, 3, P.steel[1]);
}

export function reedTone(u: number): number {
  if (u < 0.22) return 3;
  if (u < 0.7) return 2;
  return 1;
}

export function basketParts(L: RightLayout): { back: Cv; front: Cv } {
  const b = L.basket,
    w = b.w,
    h = b.h;
  const [bk, kc] = canvas(w + 2, 5),
    [fr, fc] = canvas(w + 2, h + 2),
    Wk = P.wicker;
  rect(kc, 1, 1, w, 3, P.ink);
  rect(kc, 2, 2, w - 2, 2, Wk[0]);
  for (let y = 0; y < h; y++) {
    const ins = Math.floor(y / 7),
      x0 = 1 + ins,
      x1 = w - ins;
    rect(fc, x0, y + 1, x1 - x0 + 1, 1, P.ink);
    if (y === 0 || y === h - 1) continue;
    for (let x = x0 + 1; x < x1; x++) {
      const u = (x - x0) / (x1 - x0),
        band = (y - 2) % 3 === 2,
        stake = (x - x0) % 5 === 2;
      let k = reedTone(u);
      if (band) k = Math.max(0, k - 1);
      if (stake && !band) k = Math.max(0, k - 2);
      if (y === 1) k = u < 0.7 ? 3 : 2;
      rect(fc, x, y + 1, 1, 1, Wk[k]);
    }
  }
  return { back: bk, front: fr };
}

export function coilTone(d: number, x: number): string {
  if (d > 0.55) return x < 4 ? P.paper : P.paperR[2];
  if (d > 0.4) return P.paperR[1];
  return P.paperR[0];
}

function coilSprite(): Cv {
  const [cv, c] = canvas(9, 6);
  for (let y = 0; y < 6; y++)
    for (let x = 0; x < 9; x++) {
      const dx = (x - 4) / 4.4,
        dy = (y - 5) / 5.2,
        d = dx * dx + dy * dy;
      if (d > 1) continue;
      rect(c, x, y, 1, 1, coilTone(d, x));
    }
  return cv;
}

export function paintLeft(wall: Ctx, c: Ctx, W: number, H: number, L: LeftLayout) {
  paintWall(wall, c, W, H, 0, L);
  const k = L.clock;
  rect(c, k.cx - 7, 5, 3, k.cy - k.r - 4, P.ink);
  rect(c, k.cx + 5, 5, 3, k.cy - k.r - 4, P.ink);
  rect(c, k.cx - 6, 5, 1, k.cy - k.r - 4, P.steel[3]);
  rect(c, k.cx + 6, 5, 1, k.cy - k.r - 4, P.steel[3]);
  const ly = k.cy + k.r + 6;
  rect(c, k.cx - 6, ly - 2, 1, 2, P.ink);
  rect(c, k.cx + 6, ly - 2, 1, 2, P.ink);
  box(c, k.cx - 10, ly, 21, 9, P.brass);
  text(c, 'LEFT', k.cx - 7, ly + 2, P.ink);
  const o = L.odo;
  box(c, o.x, o.y, o.w, 40, P.enamel);
  for (const [rx, ry] of [
    [o.x + 2, o.y + 2],
    [o.x + o.w - 4, o.y + 2],
    [o.x + 2, o.y + 36],
    [o.x + o.w - 4, o.y + 36],
  ])
    screw(c, rx, ry);
  box(c, o.x + 4, o.y + 3, o.w - 8, 9, P.brass);
  text(c, 'HIGH BID', o.x + ((o.w - tw('HIGH BID')) >> 1), o.y + 5, P.ink);
  const dw = o.D * 8 + 1,
    dx0 = o.x + ((o.w - dw) >> 1);
  rect(c, dx0 - 1, o.y + 14, dw + 2, 15, P.brass[1]);
  for (let i = 0; i < o.D; i++) {
    rect(c, dx0 + i * 8, o.y + 15, 8, 13, P.ink);
    rect(c, dx0 + i * 8 + 1, o.y + 16, 7, 11, P.flap[0]);
    rect(c, dx0 + i * 8 + 1, o.y + 16, 7, 1, P.flap[1]);
  }
  const sheen = mix(P.flap[0], P.paper, 0.14);
  for (let i = 0; i < o.D; i++)
    for (let y = 0; y < 11; y++)
      for (let x = 0; x < 7; x++) {
        const q = x + i * 8 + y;
        if ((q >= 9 && q <= 11) || q === 14)
          rect(c, dx0 + i * 8 + 1 + x, o.y + 16 + y, 1, 1, sheen);
      }
  rect(c, o.x + 3, o.y + 30, o.w - 6, 7, P.ink);
  L.odo.dx0 = dx0;
  const b = L.board;
  [b.cv8, b.cv4] = [8, 4].map((n) => {
    const [hv, hc] = canvas(b.w, b.h);
    flapHousing(hc, 0, 0, b.w, b.h, b.N, n, n === 8 ? 9 : 18, n === 8 ? 0 : 5);
    return hv;
  });
  rect(c, b.x + b.w - 1, b.y + 5, W - b.x - b.w + 1, 4, P.ink);
  rect(c, b.x + b.w - 1, b.y + 6, W, 2, P.steel[1]);
  rect(c, b.x + b.w - 1, b.y + 6, W, 1, P.steel[3]);
  if (L.marq) {
    const m = L.marq;
    box(c, m.x, m.y, m.w, m.h, P.steel);
    rect(c, m.x + 2, m.y + 2, m.w - 4, m.h - 4, P.ink);
    for (let x = m.x + 2; x < m.x + m.w - 2; x += 2)
      for (let y = m.y + 2; y < m.y + m.h - 2; y += 2)
        rect(c, x, y, 1, 1, mix(P.ink, P.amber[0], 0.5));
  }
  if (L.low) {
    const y0 = L.low.y;
    disc(c, 15, y0 + 15, 14, P.ink);
    ball(c, 15, y0 + 15, 13, P.steel.slice(1));
    disc(c, 15, y0 + 15, 11, P.ink);
    L.low.fan = { x: 15, y: y0 + 15 };
    const rw = Math.max(30, L.U - 36),
      rx = 33;
    box(c, rx, y0 + 1, rw, 28, P.enamel);
    L.low.leds = [];
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < Math.floor((rw - 8) / 5); x++) {
        const lx = rx + 4 + x * 5,
          ly = y0 + 4 + y * 5;
        rect(c, lx - 1, ly - 1, 4, 4, P.ink);
        rect(c, lx, ly, 2, 2, P.enamel[0]);
        L.low.leds.push([lx, ly]);
      }
    box(c, rx + 3, y0 + 18, 25, 9, P.brass);
    text(c, 'RELAY', rx + 6, y0 + 20, P.ink);
    screw(c, rx + rw - 5, y0 + 21);
    if (L.low.h >= 60) {
      const py = y0 + 40;
      rect(c, 0, py - 1, L.U, 5, P.ink);
      rect(c, 0, py, L.U, 3, P.steel[2]);
      rect(c, 0, py, L.U, 1, P.steel[4]);
      disc(c, 22, py + 1, 8, P.ink);
      ball(c, 22, py + 1, 7, P.brass);
      disc(c, 22, py + 1, 5, P.paperR[3]);
      L.low.dial = { x: 22, y: py + 1 };
      for (let x = 40; x < L.U - 4; x += 22) {
        rect(c, x, py - 3, 5, 9, P.ink);
        rect(c, x + 1, py - 2, 3, 7, P.brass[2]);
        rect(c, x + 1, py - 2, 1, 7, P.brass[3]);
      }
      const ry0 = py + 11,
        rh = L.rail - 4 - ry0;
      if (rh >= 30) L.books = bookcase(c, 2, ry0, L.U - 6, rh, 41);
    }
  }
  paintRail(c, W, L, 0);
}

export function gaugeZone(v: number): string {
  if (v < 0.3) return P.steel[3];
  if (v < 0.62) return P.greenR[2];
  if (v < 0.82) return P.amber[2];
  return P.redR[2];
}

function capInset(y: number, th: number): number {
  let cap = 0;
  if (y < 5) cap = 5 - y;
  else if (y > th - 6) cap = y - (th - 6);
  return Math.round((cap * cap) / 5);
}

export function copperTone(u: number): number {
  if (u < 0.12) return 2;
  if (u < 0.32) return 3;
  if (u < 0.58) return 2;
  if (u < 0.82) return 1;
  return 0;
}

export function paintRight(wall: Ctx, c: Ctx, W: number, H: number, L: RightLayout) {
  paintWall(wall, c, W, H, 1, L);
  const py = L.pipe.y;
  rect(c, 0, py - 2, W, 7, P.ink);
  rect(c, 0, py - 1, W, 5, P.steel[2]);
  rect(c, 0, py - 1, W, 1, P.steel[4]);
  rect(c, 0, py + 3, W, 1, P.steel[0]);
  for (let x = W - 26; x > 0; x -= 24) {
    rect(c, x, py - 3, 3, 9, P.ink);
    rect(c, x + 1, py - 2, 1, 7, P.steel[3]);
  }
  for (const vx of L.pipe.vents) {
    rect(c, vx - 2, py - 7, 5, 6, P.ink);
    rect(c, vx - 1, py - 6, 3, 5, P.brass[2]);
    rect(c, vx - 1, py - 6, 1, 5, P.brass[3]);
    rect(c, vx - 2, py - 8, 5, 2, P.ink);
  }
  {
    const vx = L.pipe.valve;
    rect(c, vx, py - 6, 1, 4, P.ink);
    disc(c, vx, py - 8, 4, P.ink);
    disc(c, vx, py - 8, 3, P.redR[2]);
    disc(c, vx, py - 8, 1, P.ink);
    rect(c, vx - 2, py - 10, 1, 1, P.redR[3]);
  }
  for (const g of L.gears) {
    disc(c, g.x, g.y, 3, P.ink);
  }
  const g = L.gauge;
  {
    const R = g.r + 4,
      [bv, bc] = canvas(R * 2 + 1, R + 3);
    disc(bc, R, R, R, P.ink);
    ball(bc, R, R, R - 1, P.brass, true);
    c.drawImage(bv, g.cx - R, g.cy - R);
  }
  disc(c, g.cx, g.cy, g.r, P.ink);
  for (let y = -g.r + 1; y <= 1; y++)
    for (let x = -g.r + 1; x < g.r; x++) {
      const d = Math.hypot(x, y);
      if (d >= g.r - 0.6) continue;
      let col = d > g.r - 1.6 && x + y < 0 ? P.paperR[2] : P.paperR[3];
      const a = (Math.atan2(y, x) * 180) / Math.PI + 360;
      if (d > g.r - 12.5 && d < g.r - 11.5 && a > 200 && a < 250) col = P.glass[3];
      else if (d > g.r - 13.5 && d < g.r - 12.5 && a > 210 && a < 240)
        col = mix(P.glass[3], P.paper, 0.5);
      if (d > g.r - 6 && d < g.r - 2) col = gaugeZone(1 - Math.atan2(-y, x) / Math.PI);
      rect(c, g.cx + x, g.cy + y, 1, 1, col);
    }
  rect(c, g.cx - g.r - 3, g.cy + 2, g.r * 2 + 7, 17, P.ink);
  box(c, g.cx - g.r - 2, g.cy + 2, g.r * 2 + 5, 16, P.brass);
  rect(c, g.cx - g.r + 1, g.cy + 2, g.r * 2 - 1, 1, P.ink);
  for (const [rx, ry] of [
    [g.cx - g.r, g.cy + 5],
    [g.cx + g.r, g.cy + 5],
    [g.cx - g.r, g.cy + 13],
    [g.cx + g.r, g.cy + 13],
  ])
    screw(c, rx, ry);
  rect(c, g.cx - 10, g.cy + 11, 21, 5, P.ink);
  for (let i = 0; i < 5; i++) rect(c, g.cx - 9 + i * 4, g.cy + 12, 3, 3, P.brass[0]);
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI + (i / 10) * Math.PI;
    line(
      c,
      g.cx + Math.cos(a) * (g.r - 7),
      g.cy + Math.sin(a) * (g.r - 7),
      g.cx + Math.cos(a) * (g.r - (i % 5 ? 8 : 10)),
      g.cy + Math.sin(a) * (g.r - (i % 5 ? 8 : 10)),
      P.ink,
    );
  }
  text(c, 'HEAT', g.cx - 7, g.cy + 5, P.ink);
  const s = L.stack;
  rect(c, s.x - 1, 5, 3, s.y - 5, P.ink);
  rect(c, s.x, 5, 1, s.y - 5, P.steel[3]);
  for (let i = 0; i < 3; i++) {
    rect(c, s.x - 3, s.y + i * 6, 7, 6, P.ink);
  }
  rect(c, s.x - 3, s.y + 18, 7, 3, P.steel[2]);
  rect(c, s.x - 3, s.y + 20, 7, 1, P.ink);
  for (const t of L.tubes) {
    rect(c, t.x - 1, t.top, 6, t.bot - t.top, P.ink);
    const th = t.bot - t.top;
    rect(c, t.x, t.top, 1, th, P.glass[2]);
    rect(c, t.x + 1, t.top, 1, th, mix(P.glass[3], P.paper, 0.45));
    rect(c, t.x + 2, t.top, 1, th, P.glass[1]);
    rect(c, t.x + 3, t.top, 1, th, P.glass[0]);
    for (let y = t.top + 16; y < t.bot - 6; y += 34) {
      rect(c, t.x - 1, y, 6, 3, P.ink);
      rect(c, t.x - 1, y, 6, 1, P.brass[3]);
      rect(c, t.x, y + 1, 4, 1, P.brass[1]);
    }
    rect(c, t.x - 2, t.bot - 6, 8, 6, P.ink);
    rect(c, t.x - 1, t.bot - 5, 6, 4, P.brass[1]);
    rect(c, t.x - 1, t.bot - 5, 6, 1, P.brass[3]);
  }
  const rv = L.recv;
  box(c, rv.x, rv.y, rv.w, rv.h, P.brass);
  rect(c, rv.x + 3, rv.y + 4, rv.w - 6, 5, P.ink);
  text(c, 'IN', rv.x + 4, rv.y + 4, P.brass[3]);
  rect(c, L.bell.x - 1, 5, 3, 3, P.ink);
  rect(c, L.beacon.x - 4, 5, 9, 3, P.ink);
  rect(c, L.beacon.x - 3, 5, 7, 2, P.steel[3]);
  paintTicker(c, L);
  if (L.boiler) {
    const bo = L.boiler,
      x0 = bo.x,
      w = bo.w,
      Cu = P.copper,
      th = bo.h - 3,
      aa = mix(P.ink, P.wall[1], 0.5);
    for (const lx of [x0 + 3, x0 + w - 6]) {
      rect(c, lx, bo.y + bo.h - 5, 3, 6, P.ink);
      rect(c, lx + 1, bo.y + bo.h - 5, 1, 5, P.steel[3]);
    }
    const ins = (y: number) => capInset(y, th);
    const isT = (x: number, y: number) => y >= 0 && y < th && x >= ins(y) && x < w - ins(y);
    for (let y = -1; y <= th; y++)
      for (let x = -1; x <= w; x++) {
        if (!isT(x, y)) {
          if (
            (isT(x - 1, y) ? 1 : 0) +
              (isT(x + 1, y) ? 1 : 0) +
              (isT(x, y - 1) ? 1 : 0) +
              (isT(x, y + 1) ? 1 : 0) >=
            2
          )
            rect(c, x0 + x, bo.y + y, 1, 1, aa);
          continue;
        }
        let col: string;
        if (!isT(x + 1, y) || !isT(x, y + 1)) col = P.ink;
        else if (!isT(x - 1, y) || !isT(x, y - 1)) col = Cu[0];
        else {
          const i0 = ins(y),
            u = (x - i0) / Math.max(1, w - 2 * i0);
          let k = copperTone(u);
          if (y < 4 && u < 0.6) k = Math.min(4, k + 1);
          if (y > th - 5) k = Math.max(0, k - 1);
          if (u >= 0.2 && u < 0.26 && y > 3 && y < th - 6) k = 4;
          col = Cu[k];
        }
        rect(c, x0 + x, bo.y + y, 1, 1, col);
      }
    for (let y = bo.y + 24; y < bo.y + th - 10; y += 18) {
      rect(c, x0 + 1, y, w - 2, 1, Cu[0]);
      for (let x = x0 + 3; x < x0 + w - 3; x += 4) {
        rect(c, x, y - 2, 1, 1, Cu[4]);
        rect(c, x + 1, y - 1, 1, 1, Cu[0]);
      }
    }
    const gx = x0 + w - 7;
    rect(c, gx - 1, bo.y + 6, 5, th - 13, P.ink);
    rect(c, gx, bo.y + 7, 3, th - 15, P.glass[1]);
    for (const cy of [bo.y + 4, bo.y + th - 8]) {
      rect(c, gx - 2, cy, 7, 3, P.ink);
      rect(c, gx - 1, cy + 1, 5, 1, P.brass[2]);
      rect(c, gx - 1, cy + 1, 1, 1, P.brass[3]);
    }
    bo.glass = { x: gx, y: bo.y + 7, h: th - 15 };
    box(c, x0 + 2, bo.y + 8, 15, 9, P.brass);
    text(c, 'PSI', x0 + 4, bo.y + 10, P.ink);
    rect(c, x0 + 11, bo.y - 4, 4, 5, P.ink);
    rect(c, x0 + 12, bo.y - 3, 2, 3, P.brass[2]);
    rect(c, x0 + 10, bo.y - 6, 6, 2, P.ink);
    rect(c, x0 + 11, bo.y - 6, 4, 1, P.brass[3]);
    bo.vent = { x: x0 + 13, y: bo.y - 7 };
  }
  if (L.info) {
    const f = L.info;
    rect(c, f.x + 6, 58, 2, f.y - 58, P.ink);
    rect(c, f.x + f.w - 8, 58, 2, f.y - 58, P.ink);
    flapHousing(c, f.x, f.y, f.w, f.h, f.N, 7);
  }
  if (L.rack) L.books = bookcase(c, L.rack.x, L.rack.y, L.rack.w, L.rack.h, 53);
  const ct = L.counter;
  rect(c, ct.x - 1, ct.y, ct.w + 2, L.floor - ct.y, P.ink);
  rect(c, ct.x, ct.y + 1, ct.w, L.floor - ct.y - 1, P.wood[1]);
  rect(c, ct.x, ct.y + 1, ct.w, 2, P.wood[3]);
  rect(c, ct.x, ct.y + 3, ct.w, 1, P.wood[0]);
  for (let x = ct.x + 3; x < ct.x + ct.w - 3; x += 11) {
    rect(c, x, ct.y + 6, 8, L.floor - ct.y - 10, P.wood[0]);
    rect(c, x + 1, ct.y + 7, 6, L.floor - ct.y - 12, P.wood[2]);
  }
  const rg = L.reg;
  box(c, rg.x, rg.y + 6, rg.w, rg.h - 6, P.brass);
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 5; x++) {
      rect(c, rg.x + 3 + x * 5, rg.y + 9 + y * 3, 4, 2, P.ink);
      rect(c, rg.x + 3 + x * 5, rg.y + 9 + y * 3, 3, 1, x === 4 ? P.redR[2] : P.paperR[2]);
    }
  rect(c, rg.x + 3, rg.y, rg.w - 6, 7, P.ink);
  rect(c, rg.x + 4, rg.y + 1, rg.w - 8, 5, P.flap[0]);
  rect(c, rg.x + rg.w - 2, rg.y + 10, 5, 2, P.ink);
  rect(c, rg.x + rg.w + 2, rg.y + 6, 2, 6, P.ink);
  disc(c, rg.x + rg.w + 3, rg.y + 6, 1, P.redR[2]);
}
