import type { SceneEnv } from '../backdrop-engine';
import type { BackdropInfo, BoardRow, Mood } from '../mood';
import {
  FLIP,
  P,
  SPR,
  TAU,
  brush,
  canvas,
  clamp,
  disc,
  drawRoller,
  easeInOut,
  easeOut,
  gearAt,
  glyph,
  halo,
  hash,
  line,
  mix,
  rect,
  rng,
  text,
  tw,
} from './board-art';
import { FADE, shafts } from './board-layout';
import type { LeftLayout, RightLayout } from './board-layout';

export const ACTIVE: Partial<Record<Mood, number>> = { idle: 1, lead: 1, outbid: 1 };

type Ctx = CanvasRenderingContext2D;
type Cv = HTMLCanvasElement;
type Rect4 = [number, number, number, number];
interface Pt {
  x: number;
  y: number;
}
interface Basket {
  back: Cv;
  front: Cv;
}
interface Cells {
  N: number;
  c: Cell[];
}

interface Steam {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

interface Confetto {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ph: number;
  col: string;
  t0: number;
  dead?: boolean;
}

interface Landed {
  x: number;
  y: number;
  col: string;
}

interface Capsule {
  tube: number;
  t0: number;
  dur: number;
  done?: boolean;
}

interface TapeLine {
  txt: string;
  col: string;
  pos?: number;
}

interface Tape {
  lines: TapeLine[];
  queue: TapeLine[];
  target: number;
  feed: number;
  next: number;
  wheel: number;
}

interface Cell {
  cur: string;
  tgt: string;
  start: number;
  flips: number;
}

interface Glint {
  tr: Rect4;
  t0: number;
  next: number;
}

export interface BoardState {
  side: 0 | 1;
  ready: boolean;
  rnd: () => number;
  mood: Mood | null;
  bidT: number;
  extT: number;
  leftRaw: number | null;
  leftT: number;
  needle: { v: number; vel: number };
  stopT: number[];
  gear: number[];
  gw: number[];
  fanA: number;
  steam: Steam[];
  conf: Confetto[];
  landed: Landed[];
  caps: Capsule[];
  recvT: number;
  regT: number;
  odo: { from: number; to: number; t0: number };
  tape: Tape | null;
  tapeLast: number;
  slideT: number;
  slideI: number;
  fileT: number;
  snapT: number | null;
  bellT: number;
  pulseT: number;
  sold: number;
  twitch: number;
  bidTimes: number[];
  W: number;
  H: number;
  L: LeftLayout | RightLayout;
  bg: Cv;
  goldArc: Cv | null;
  kc: Rect4[] | null;
  rail?: Cv;
  basket?: Basket;
  cells?: Cells;
  rowsR?: number;
  drawnOnce?: boolean;
  surgeT?: number;
  clunkT?: number;
  last30: boolean;
  power: number;
  glint?: Glint;
  puff?: number;
  lazy?: number;
  steamAcc?: number;
  blow?: number;
}

const leftOf = (s: BoardState) => s.L as LeftLayout;
const tapeOf = (s: BoardState) => s.tape as Tape;
const rightOf = (s: BoardState) => s.L as RightLayout;

export function rowMeta(b: BoardRow): string {
  if (b.me && b.lead) return 'melead';
  if (b.me) return 'me';
  if (b.lead) return 'lead';
  return '';
}

export function lostPower(still: boolean, since: number, beat: SceneEnv['beat']): number {
  if (still) return 0.45;
  const pulse =
    beat && beat.kind === 'fade' ? 0.25 * Math.max(0, Math.sin(beat.k * Math.PI * 3)) : 0;
  return 1 - 0.55 * clamp(since / 2.5, 0, 1) - pulse;
}

export function gearSpeed(still: boolean, gw: number, target: number, dt: number): number {
  if (still) return 0;
  const rate = target === 0 ? 1.6 : 3;
  return gw + (target - gw) * Math.min(1, dt * rate);
}

export function steamLook(k: number): string {
  if (k < 0.4) return P.paper;
  if (k < 0.75) return P.paperR[1];
  return P.steel[3];
}

export function clockLeft(left: number | null, still: boolean, t: number, leftT: number): number {
  if (left === null) return 0;
  if (still) return left;
  return Math.max(0, left - (t - leftT));
}

export function digitColour(mood: Mood): string {
  if (mood === 'lead') return P.glow.green;
  if (mood === 'won') return P.thi;
  if (mood === 'outbid') return P.rhi;
  return P.paper;
}

export function odoTag(mood: Mood, item: SceneEnv['item'], last30: boolean): string {
  if (mood === 'won') return 'SOLD';
  if (!item) return 'WAIT';
  if (ACTIVE[mood]) return last30 ? 'LAST' : 'OPEN';
  return 'SHUT';
}

export function marqueeText(
  mood: Mood,
  name: string,
  price: number | null,
  bids: number,
  last30: boolean,
): string {
  const msg = marqueeLine(mood, name, price, bids, last30);
  return msg.toUpperCase();
}

function marqueeLine(
  mood: Mood,
  name: string,
  price: number | null,
  bids: number,
  last30: boolean,
): string {
  if (mood === 'won') return `SOLD TO YOU * $${price} * `;
  if (mood === 'lost') return 'CLOSED * ';
  if (mood === 'ended') return `CLOSED * ${name} * `;
  if (last30) return `FINAL SECONDS * HIGH ${price} * `;
  return `${name} * HIGH ${price} * BIDS ${bids || 0} * `;
}

export function marqueeColour(mood: Mood, last30: boolean): string {
  if (mood === 'won') return P.thi;
  if (last30 || mood === 'outbid') return P.rhi;
  if (mood === 'lead') return P.glow.green;
  return P.amber[2];
}

export function ledCount(mood: Mood, total: number, t: number, since: number): number {
  if (mood === 'lost') return Math.max(0, total - Math.floor((t - since) * 6));
  if (mood === 'ended') return 0;
  return total;
}

export function ledColour(mood: Mood, i: number): string {
  if (mood === 'lead') return i % 3 ? P.glow.green : P.amber[2];
  if (mood === 'outbid') return i % 3 ? P.rhi : P.amber[2];
  if (mood === 'won') return P.thi;
  return i % 4 ? P.amber[2] : P.glow.green;
}

export function boardTitle(mood: Mood): string {
  if (mood === 'won') return 'SOLD';
  if (mood === 'lost' || mood === 'ended') return 'CLOSED';
  return 'BIDS';
}

export function tintAlpha(m: string, still: boolean, t: number): number {
  if (m !== 'melead') return 0.18;
  return 0.22 + (still ? 0 : 0.06 * Math.sin(t * 2.4));
}

export function beaconWidth(y: number): number {
  if (y < 1) return 1;
  if (y < 3) return 2;
  return 3;
}

export function bellRing(since: number): number {
  if (since < 2) return 1 - since / 2.4;
  return since % 5 < 0.6 ? 0.6 : 0;
}

export function steamRate(mood: Mood, last30: boolean, t: number, since: number): number {
  if (mood === 'outbid') return 6;
  if (last30) return 4;
  if (mood === 'lost' || mood === 'ended') return t - since < 3 ? 1 : 0;
  return 1.4;
}

export function lotLeft(
  left: number | null,
  still: boolean,
  t: number,
  leftT: number,
): number | null {
  if (left === null) return null;
  return Math.max(0, Math.floor(left - (still ? 0 : t - leftT)));
}

export function lotClock(left: number | null, mood: Mood, item: SceneEnv['item']): string {
  if (left === null) {
    if (mood === 'won') return 'SOLD';
    return item ? 'CLOSED' : '--:--';
  }
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

export function lotClockColour(last30: boolean, mood: Mood): string {
  if (last30) return P.rhi;
  return mood === 'won' ? P.thi : P.glow.green;
}

export function amt(n: number): string {
  n = Math.round(n || 0);
  if (n < 10000) return String(n);
  return n < 1e6 ? Math.floor(n / 1000) + 'K' : 'MAX';
}

export function tapeFall(snapped: boolean, still: boolean, snapT: number, t: number): number {
  if (!snapped) return 0;
  return !still && snapT > 0 ? t - snapT : 99;
}

export function tapeSway(still: boolean, t: number): number {
  if (still) return 0;
  return Math.sin(t * 0.83) + Math.sin(t * 0.31 + 1) > 1.1 ? 1 : 0;
}

export function rowsFor(
  e: BackdropInfo,
  N: number,
  mood: Mood,
  R: number,
): { rows: string[]; meta: string[] } {
  const nameL = N - 6,
    rows: string[] = [],
    meta: string[] = [];
  const row = (n: string, a: string | number | null) =>
    String(n)
      .toUpperCase()
      .replace(/[^A-Z0-9 $+\-.]/g, '')
      .slice(0, nameL)
      .padEnd(nameL) +
    ' ' +
    String(a).slice(-5).padStart(5);
  const mid = (s: string) => {
    s = s.slice(0, N);
    const l = (N - s.length) >> 1;
    return ' '.repeat(l) + s + ' '.repeat(N - s.length - l);
  };
  const list = e.list || [];
  if (mood === 'won') {
    rows.push(mid('* SOLD *'), mid('TO YOU'), row('FOR', '$' + e.price));
    meta.push('sold', 'sold', 'sold');
    if (R === 8) {
      rows.push('');
      meta.push('');
      for (const b of list.slice(0, 4)) {
        rows.push(row(b.who, b.amount));
        meta.push(b.me ? 'me' : '');
      }
    }
  } else if (!list.length) {
    if (!e.item) {
      rows.push(mid('LOT'), mid('PENDING'), '', mid('OPENS SOON'));
      meta.push('dim', 'dim', '', 'dim');
    } else {
      rows.push(mid('NO BIDS'), '', row('START', e.price));
      meta.push('dim', '', 'dim');
    }
  } else
    for (const b of list.slice(0, R)) {
      rows.push(row(b.who, b.amount));
      meta.push(rowMeta(b));
    }
  while (rows.length < R) {
    rows.push('');
    meta.push('');
  }
  return { rows: rows.slice(0, R).map((r) => r.padEnd(N).slice(0, N)), meta };
}

export function update(s: BoardState, t: number, e: SceneEnv, dt: number): void {
  const still = e.still,
    mood = e.mood;
  if (!s.ready) {
    s.ready = true;
    s.mood = mood;
    s.bidT = e.bidT;
    s.extT = e.extT;
    s.odo = { from: e.price || 0, to: e.price || 0, t0: -9 };
    s.needle.v = heatTarget(s, t, e);
    if (mood === 'lost') s.snapT = -9;
    tapeSeed(s, e);
  }
  if (still) tapeSeed(s, e);
  if (mood !== s.mood) {
    const was = s.mood;
    s.mood = mood;
    if (!still) {
      if (mood === 'outbid') burst(s, 16);
      if (mood === 'won') {
        s.bellT = t;
        confetti(s, t, 80);
        tapeOf(s).queue.push({ txt: 'SOLD', col: P.tape.gold });
        s.fileT = t;
        if (s.side === 1) slips(s, t);
      }
      if (mood === 'lost') s.snapT = t + 0.3;
      if (mood === 'lead' && was !== 'lead') s.surgeT = t;
    }
    if (mood !== 'lost') s.snapT = null;
  }
  if (still && mood === 'lost') s.snapT = -9;
  if (e.bidT !== s.bidT) {
    s.bidT = e.bidT;
    if (!still && e.bidT > 0) {
      s.bidTimes.push(t);
      s.odo = { from: s.odo.to, to: e.price ?? 0, t0: t };
      s.caps.push({ tube: s.caps.length % 3, t0: t, dur: 0.75 });
      tapeBid(s, e);
      s.regT = t;
      s.pulseT = t;
      s.slideT = t;
      s.slideI =
        s.L.books && s.L.books.length
          ? (s.slideI + 1 + Math.floor(s.rnd() * 2)) % s.L.books.length
          : 0;
      if (mood === 'outbid') burst(s, 6);
    } else s.odo = { from: e.price || 0, to: e.price || 0, t0: -9 };
  }
  if (s.odo.t0 < 0 || still) s.odo.from = s.odo.to = e.price || 0;
  if (e.extT !== s.extT) {
    s.extT = e.extT;
    if (!still && e.extT > 0) s.clunkT = t;
  }
  if (e.left !== s.leftRaw) {
    s.leftRaw = e.left;
    s.leftT = t;
  }
  s.bidTimes = s.bidTimes.filter((b) => t - b < 20);
  s.last30 = !!ACTIVE[mood] && e.left !== null && e.left < 30;
  const since = t - e.since;
  let pw = 1;
  if (mood === 'lost') pw = lostPower(still, since, e.beat);
  else if (mood === 'ended') pw = 0.62;
  s.power = pw;
  const base =
    { idle: 0.5, lead: 1.0, outbid: 1.8, won: 1.3, lost: 0.7, ended: 0 }[mood] *
    (s.last30 ? 2.2 : 1);
  for (let i = 0; i < 4; i++) {
    const stopAt = [1.8, 1.0, 2.6, 0.5][i],
      target = mood === 'lost' && since > stopAt ? 0 : base;
    const was = s.gw[i];
    s.gw[i] = gearSpeed(still, s.gw[i], target, dt);
    if (Math.abs(s.gw[i]) < 0.04 && target === 0) {
      s.gw[i] = 0;
      if (was && !still) s.stopT[i] = t;
    }
    s.gear[i] += s.gw[i] * dt;
  }
  const tgt = heatTarget(s, t, e);
  if (still) {
    s.needle.v = tgt;
    s.needle.vel = 0;
  } else {
    const kk = mood === 'outbid' ? 140 : 60,
      dmp = mood === 'outbid' ? 7 : 10;
    s.needle.vel += ((tgt - s.needle.v) * kk - s.needle.vel * dmp) * dt;
    s.needle.v = clamp(s.needle.v + s.needle.vel * dt, 0, 1.02);
  }
}

export function heatTarget(s: BoardState, t: number, e: SceneEnv): number {
  const n = s.bidTimes.length,
    left = e.left === null ? 999 : e.left;
  const press = clamp(n * 0.03 + (left < 60 ? ((60 - left) / 60) * 0.08 : 0), 0, 0.14);
  switch (e.mood) {
    case 'lead':
      return 0.42 + press;
    case 'outbid':
      return 0.86 + press * 0.5;
    case 'won':
      return 1;
    case 'lost':
      return 0.02;
    case 'ended':
      return 0.04;
    default:
      return 0.12 + press;
  }
}

function burst(s: BoardState, n: number) {
  if (s.side !== 1) return;
  const L = rightOf(s);
  for (const vx of L.pipe.vents)
    for (let i = 0; i < n; i++)
      s.steam.push({
        x: vx + (s.rnd() - 0.5) * 2,
        y: L.pipe.y - 9,
        vx: (s.rnd() - 0.5) * 10,
        vy: -18 - s.rnd() * 22,
        life: 0,
        max: 0.8 + s.rnd() * 0.8,
      });
}

const CONF = () => [P.paper, P.thi, P.green, P.pink, P.paperR[2], P.legend];

function confetti(s: BoardState, t: number, n: number) {
  const cols = CONF();
  for (let i = 0; i < n; i++) {
    const fromTubes = s.side === 1,
      x0 = fromTubes ? rightOf(s).recv.x + 4 + s.rnd() * 14 : 6 + s.rnd() * (s.L.U - 10);
    s.conf.push({
      x: x0,
      y: fromTubes ? rightOf(s).recv.y : -2 - s.rnd() * 30,
      vx: fromTubes ? -6 - s.rnd() * 26 : (s.rnd() - 0.5) * 8,
      vy: fromTubes ? -30 - s.rnd() * 30 : 4 + s.rnd() * 10,
      ph: s.rnd() * TAU,
      col: cols[i % cols.length],
      t0: t + (fromTubes ? s.rnd() * 0.5 : s.rnd() * 1.2),
    });
  }
}

function slips(s: BoardState, t: number) {
  const tk = rightOf(s).ticker;
  for (let i = 0; i < 12; i++)
    s.conf.push({
      x: tk.cx - 6 + s.rnd() * 12,
      y: tk.y - 2,
      vx: (s.rnd() - 0.5) * 36,
      vy: -26 - s.rnd() * 24,
      ph: s.rnd() * TAU,
      col: i & 1 ? P.paper : P.paperR[2],
      t0: t + 0.4 + s.rnd() * 0.8,
    });
}

function stepParticles(s: BoardState, t: number, dt: number, e: SceneEnv) {
  for (const p of s.steam) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy *= 1 - dt * 1.2;
    p.vx += Math.sin(t * 2 + p.y * 0.1) * 6 * dt;
  }
  s.steam = s.steam.filter((p) => p.life < p.max);
  const floor = s.L.floor;
  for (const p of s.conf) {
    if (t < p.t0) continue;
    p.vy = Math.min(p.vy + 50 * dt, s.side ? 18 : 26);
    p.vx *= 1 - dt * 1.5;
    p.x += (p.vx + Math.sin(t * 5 + p.ph) * 5) * dt;
    p.y += p.vy * dt;
    if (p.y >= floor + 2 + (p.ph % 6)) {
      p.dead = true;
      if (s.landed.length < 90)
        s.landed.push({
          x: Math.round(p.x),
          y: Math.round(floor + 2 + (p.ph % 8)),
          col: p.col,
        });
    }
  }
  s.conf = s.conf.filter((p) => !p.dead && p.x > -4 && p.x < s.W + 4);
  if (e.mood !== 'won') s.landed.length = 0;
}

function trims(s: BoardState): Rect4[] {
  const out: Rect4[] = [];
  if (s.side === 0) {
    const L = leftOf(s),
      o = L.odo,
      b = L.board,
      k = L.clock;
    out.push(
      [o.x + 4, o.y + 3, o.w - 8, 9],
      [b.x + ((b.w - 34) >> 1), b.y + 3, 34, 10],
      [k.cx - 10, k.cy + k.r + 6, 21, 9],
      [0, L.rail, s.W, 2],
    );
    if (L.low) out.push([36, L.low.y + 18, 25, 9]);
  } else {
    const L = rightOf(s),
      g = L.gauge,
      r = L.recv,
      tk = L.ticker;
    out.push(
      [g.cx - g.r - 2, g.cy + 2, g.r * 2 + 5, 16],
      [r.x, r.y, r.w, r.h],
      [tk.cx - 14, tk.y + 25, 29, 6],
      [0, L.rail, s.W, 2],
    );
  }
  return out.filter(([x]) => x < s.L.U);
}

function drawGlint(c: Ctx, s: BoardState, t: number, e: SceneEnv) {
  if (e.still || (e.mood === 'lost' && t - e.since > 1)) return;
  if (!s.glint || t > s.glint.t0 + 1.4) {
    if (!s.glint || t > s.glint.next) {
      const tr = trims(s);
      s.glint = { tr: tr[Math.floor(s.rnd() * tr.length)], t0: t, next: t + 4 + s.rnd() * 5 };
    } else return;
  }
  const [x, y, w, h] = s.glint.tr,
    q = easeInOut(clamp((t - s.glint.t0) / 1.4, 0, 1)),
    gx = Math.round(x - h + q * (w + h * 2));
  const hi = mix(P.thi, P.paper, 0.55);
  for (let r = 1; r < h - 1; r++) {
    const xx = gx + (h - 1 - r);
    if (xx > x && xx < x + w - 2) {
      rect(c, xx, y + r, 1, 1, hi);
      rect(c, xx + 1, y + r, 1, 1, P.thi);
    }
  }
}

function drawDust(c: Ctx, s: BoardState, t: number, e: SceneEnv) {
  if (e.still || e.mood === 'lost') return;
  const sh = shafts(s.side, s.W),
    a = mix(P.wall[3], P.paper, 0.55),
    b = mix(P.wall[3], P.paper, 0.25);
  for (let i = 0; i < 7; i++) {
    const S = sh[i & 1],
      u = (t * (0.012 + hash(i * 5 + s.side) * 0.01) + hash(i * 11 + 3)) % 1,
      dy = Math.floor(u * S.len);
    const x =
      S.x +
      Math.floor(dy * 0.45) +
      Math.floor(hash(i * 7) * S.w) +
      Math.round(Math.sin(t * 0.7 + i * 2.1) * 1.5);
    if (x < FADE || x >= s.L.U) continue;
    rect(c, x, 56 + dy, 1, 1, i % 3 ? b : a);
  }
}

function gearA(s: BoardState, i: number, t: number) {
  const k = t - (s.stopT[i] || -9);
  return s.gear[i] + (k < 1 ? -0.07 * Math.sin(k * 16) * Math.exp(-k * 5) : 0);
}

function drawSteam(c: Ctx, s: BoardState) {
  for (const p of s.steam) {
    const k = p.life / p.max,
      col = steamLook(k),
      sz = k < 0.3 ? 1 : 2;
    if (k > 0.7 && hash(Math.round(p.x) * 31 + Math.round(p.y) * 7) > 0.5) continue;
    rect(c, p.x, p.y, sz, sz, col);
  }
}

function drawConfetti(c: Ctx, s: BoardState, t: number, still: boolean) {
  if (still) {
    const r = rng(77 + s.side),
      cols = CONF();
    for (let i = 0; i < 46; i++) {
      const x = 4 + Math.floor(r() * (s.L.U - 6)),
        y = i < 26 ? s.L.floor + 1 + Math.floor(r() * 9) : 8 + Math.floor(r() * (s.L.floor - 20));
      rect(c, x, y, i < 26 ? 2 : 1, 1 + (i & 1), cols[i % cols.length]);
    }
    return;
  }
  for (const p of s.landed) rect(c, p.x, p.y, 2, 1, p.col);
  for (const p of s.conf) {
    if (t < p.t0) continue;
    const f = Math.sin(t * 9 + p.ph) > 0;
    rect(c, p.x, p.y, f ? 2 : 1, f ? 1 : 2, p.col);
  }
}

function keepClear(s: BoardState): Rect4[] {
  const out = trims(s).filter((r) => r[3] < 20);
  if (s.side === 0) {
    const L = leftOf(s),
      o = L.odo,
      b = L.board,
      k = L.clock;
    out.push(
      [o.x, o.y, o.w, 40],
      [b.x, b.y, b.w, b.h],
      [k.cx - k.r - 5, k.cy - k.r - 5, k.r * 2 + 11, k.r * 2 + 11],
    );
    if (L.marq) out.push([L.marq.x, L.marq.y, L.marq.w, L.marq.h]);
    if (L.low) out.push([33, L.low.y + 1, Math.max(30, L.U - 36), 28]);
  } else {
    const L = rightOf(s),
      st = L.strip;
    out.push([L.reg.x, L.reg.y - 2, L.reg.w, 10], [st.x - 2, st.top, 21, L.basket.top - st.top]);
    if (L.info) out.push([L.info.x, L.info.y, L.info.w, L.info.h]);
  }
  return out;
}

function drawSlips(c: Ctx, s: BoardState, t: number) {
  const kc = s.kc || (s.kc = keepClear(s));
  for (let i = 0; i < 2; i++) {
    const span = s.H + 30,
      y = ((t * (9 + i * 3) + i * 151 + s.side * 77) % span) - 15,
      x = (s.side ? s.W - 20 - i * 40 : 14 + i * 46) + Math.sin(t * 1.1 + i * 2) * 7;
    if (
      x > s.L.U ||
      kc.some(([rx, ry, rw, rh]) => x + 3 > rx && x - 1 < rx + rw && y + 3 > ry && y - 1 < ry + rh)
    )
      continue;
    const f = Math.floor(t * 3 + i) % 3;
    rect(c, x - 1, y - 1, f === 1 ? 3 : 4, f === 1 ? 4 : 3, P.ink);
    rect(c, x, y, f === 1 ? 1 : 2, f === 1 ? 2 : 1, f === 2 ? P.paperR[2] : P.paper);
  }
}

function drawCity(c: Ctx, s: BoardState, t: number) {
  for (let i = 0; i < 9; i++) {
    const col = Math.floor(hash(i * 13 + s.side * 5) * 9),
      ox = 4 + col * 17 + 1 + Math.floor(hash(i * 29 + 3) * 10),
      y = 8 + 26 + Math.floor(hash(i * 41 + s.side) * 16);
    if (ox > s.L.U) continue;
    const x = s.side ? s.W - ox - 1 : ox,
      on = hash(i * 7 + Math.floor(t * 0.25 + hash(i) * 4)) > 0.35;
    if (on) rect(c, x, y, 1, 1, i % 3 ? P.lamp : P.amber[2]);
  }
}

function dim(c: Ctx, s: BoardState) {
  if (s.power >= 0.999) return;
  c.globalAlpha = (1 - s.power) * 0.8;
  rect(c, 0, 0, s.W, s.H, P.ink);
  c.globalAlpha = 1;
}

function wash(c: Ctx, s: BoardState, col: string, a: number) {
  if (a <= 0.004) return;
  c.globalAlpha = a;
  rect(c, 0, 0, s.W, s.H, col);
  c.globalAlpha = 1;
}

function drawBooks(c: Ctx, s: BoardState, t: number, e: SceneEnv) {
  const bk = s.L.books;
  if (!bk || !bk.length) return;
  const won = e.mood === 'won',
    fq = e.still ? 1 : (t - s.fileT) / 0.9;
  for (let i = 0; i < bk.length; i++) {
    const b = bk[i];
    let lift = 0;
    const q = (t - (won && i === 0 ? s.fileT : s.slideT)) / 0.6;
    if (!e.still && (i === s.slideI || (won && i === 0)) && q >= 0 && q < 1)
      lift = Math.round(4 * (q < 0.4 ? easeOut(q / 0.4) : 1 - easeInOut((q - 0.4) / 0.6)));
    if (won && i === 0 && fq > 0.45) {
      const tx = b.x + b.w - 4,
        ty = b.y + 1 - lift;
      rect(c, tx, ty, 4, 4, P.ink);
      rect(c, tx + 1, ty + 1, 2, 3, P.brass[2]);
      rect(c, tx + 1, ty + 1, 1, 3, P.brass[3]);
    }
    c.drawImage(b.cv, b.x, b.y - lift);
  }
}

export function drawLeft(c: Ctx, s: BoardState, t: number, e: SceneEnv, dt: number) {
  const L = leftOf(s),
    mood = e.mood,
    still = e.still,
    beat = e.beat;
  c.drawImage(s.bg, 0, 0);
  drawCity(c, s, t);
  const k = L.clock;
  let left = clockLeft(e.left, still, t, s.leftT);
  let jx = 0;
  if (s.clunkT && t - s.clunkT < 0.7 && !still) {
    const q = (t - s.clunkT) / 0.7;
    left -= 30 * (1 - easeOut(q * 1.4)) - (q > 0.4 && q < 0.7 ? Math.sin((q - 0.4) * 30) * 1.5 : 0);
    jx = q < 0.25 ? 1 : 0;
  }
  left = Math.max(0, left);
  gearAt(c, SPR.gearClock, k.cx - 15, k.cy + 15, gearA(s, 3, t), 7);
  const face = s.last30 ? SPR.clockRed : SPR.clock;
  c.drawImage(face, k.cx + jx - (face.width >> 1), k.cy - (face.height >> 1));
  const tremble = s.last30 && !still ? Math.sin(t * 40) * 0.03 : 0;
  const as = ((left % 60) / 60) * TAU + tremble,
    am = (((left / 60) % 60) / 60) * TAU,
    hx = k.cx + jx,
    hy = k.cy;
  const mx = hx + Math.sin(am) * (k.r - 6),
    my = hy - Math.cos(am) * (k.r - 6);
  brush(c, hx, hy, mx, my, P.ink, 3);
  brush(c, hx, hy, mx, my, P.steel[2], 1);
  const sx2 = hx + Math.sin(as) * (k.r - 3),
    sy2 = hy - Math.cos(as) * (k.r - 3);
  brush(
    c,
    hx - Math.sin(as) * 4,
    hy + Math.cos(as) * 4,
    sx2,
    sy2,
    s.last30 ? P.redR[1] : P.redR[2],
    1,
  );
  rect(c, hx - 1, hy - 1, 3, 3, P.ink);
  rect(c, hx - 1, hy - 1, 2, 2, P.brass[3]);
  rect(c, hx, hy, 1, 1, P.brass[1]);
  const o = L.odo,
    D = o.D,
    dx0 = o.dx0 as number,
    q = s.odo.t0 < 0 ? 1 : clamp((t - s.odo.t0) / 0.6, 0, 1);
  const from = String(Math.round(s.odo.from)).padStart(D, ' ').slice(-D),
    to = String(Math.round(s.odo.to)).padStart(D, ' ').slice(-D);
  const dcol = digitColour(mood);
  for (let i = 0; i < D; i++) {
    const x = dx0 + i * 8 + 2,
      y = o.y + 17,
      a = from[i],
      b = to[i],
      qi = easeOut(clamp(q * 1.6 - i * 0.12, 0, 1));
    if (a === b || qi >= 1) glyph(c, b, x, y, dcol, 2);
    else {
      const off = Math.round(qi * 5);
      glyph(c, a, x, y - off * 2, dcol, 2, off, 5);
      glyph(c, b, x, y + (5 - off) * 2 - (5 - off) * 2, dcol, 2, 0, off);
    }
  }
  rect(c, dx0, o.y + 15, D * 8, 1, P.ink);
  rect(c, dx0, o.y + 27, D * 8, 1, P.ink);
  if (s.clunkT && t - s.clunkT < 3 && !still)
    text(
      c,
      '+30 SEC',
      o.x + 5,
      o.y + 31,
      Math.floor((t - s.clunkT) * 2.5) % 2 ? P.amber[3] : P.thi,
    );
  else text(c, 'BIDS ' + String(e.bids || 0).padStart(2, '0'), o.x + 5, o.y + 31, P.amber[2]);
  if (o.w >= 50)
    text(
      c,
      odoTag(mood, e.item, s.last30),
      o.x + o.w - 19,
      o.y + 31,
      s.last30 ? P.rhi : P.greenR[1],
    );
  const lp = L.lamp,
    lampOn = !(mood === 'lost' && (still || t - e.since > 1.5)),
    sw = still ? 0 : Math.round(Math.sin(t * 0.8) * 1.4);
  const lx = lp.x + sw,
    ly = lp.len;
  line(c, lp.x, 5, lx, ly - 4, P.ink);
  if (lampOn) {
    c.globalAlpha = mood === 'ended' ? 0.06 : 0.1;
    for (let y = 0; y < 13; y++) {
      const w = 4 + Math.floor(y * 0.7);
      rect(c, lx - w, ly + 3 + y, w * 2 + 1, 1, P.lamp);
      if (y < 9) {
        const v = 2 + Math.floor(y * 0.4);
        rect(c, lx - v, ly + 3 + y, v * 2 + 1, 1, P.lamp);
      }
    }
    c.globalAlpha = 1;
    if (!still)
      for (let i = 0; i < 7; i++) {
        const yy = (t * (2 + hash(i) * 3) + i * 9) % 12,
          xx = Math.sin(t * 0.5 + i * 1.7) * (3 + yy * 0.6);
        if (Math.floor(t * 2 + i) % 3) rect(c, lx + xx, ly + 4 + yy, 1, 1, P.paperR[3]);
      }
  }
  rect(c, lx - 5, ly - 3, 11, 1, P.ink);
  rect(c, lx - 4, ly - 4, 9, 1, P.ink);
  rect(c, lx - 4, ly - 3, 9, 3, P.enamel[3]);
  rect(c, lx - 4, ly - 3, 4, 1, P.enamel[4]);
  rect(c, lx - 5, ly, 11, 1, P.ink);
  rect(c, lx - 4, ly, 9, 1, P.enamel[1]);
  rect(c, lx - 1, ly + 1, 3, 1, lampOn ? P.paper : P.steel[2]);
  drawBoard(c, s, t, e);
  const b = L.board,
    cy = b.y + 6,
    cx0 = b.x + b.w,
    span = s.W - cx0;
  if (!still) {
    const pq = (t - s.pulseT) / 0.45;
    if (pq >= 0 && pq < 1) {
      const x = s.W - pq * span;
      rect(c, x - 2, cy, 4, 2, P.thi);
      rect(c, x - 1, cy, 2, 1, P.paper);
    }
    const iq = (t * 0.3) % 1;
    if (ACTIVE[mood] || mood === 'won') rect(c, s.W - iq * span, cy, 2, 1, P.amber[2]);
  }
  if (L.marq && !(mood === 'lost' && (still || t - e.since > 2.5))) {
    const m = L.marq,
      name = e.item ? e.item.name : 'LOT PENDING';
    const msg = marqueeText(mood, name, e.price, e.bids, s.last30);
    const wpx = msg.length * 4,
      x0 = m.x + 3,
      x1 = m.x + m.w - 3,
      off = still ? 0 : Math.floor(t * 14) % wpx;
    const col = marqueeColour(mood, s.last30);
    for (let rep = 0; rep < 3; rep++)
      for (let i = 0; i < msg.length; i++) {
        const x = x0 - off + rep * wpx + i * 4;
        if (x > x1 - 3 || x < x0) continue;
        glyph(c, msg[i], x, m.y + 3, col);
      }
  }
  if (L.low) {
    const f = L.low.fan as Pt,
      fr = SPR.fan,
      per = TAU / 4;
    s.fanA += s.gw[0] * 3 * dt;
    c.drawImage(
      fr[Math.floor(((((s.fanA % per) + per) % per) / per) * fr.length) % fr.length],
      f.x - 11,
      f.y - 11,
    );
    for (let i = 0; i < 4; i++) {
      rect(c, f.x - 10, f.y - 6 + i * 4, 21, 1, P.ink);
    }
    rect(c, f.x - 1, f.y - 1, 3, 3, P.brass[2]);
    const leds = L.low.leds as [number, number][],
      on = ledCount(mood, leds.length, t, e.since);
    for (let i = 0; i < on; i++) {
      const rate = 0.6 + hash(i * 3) * 1.6,
        lit = still ? hash(i * 11) > 0.5 : hash(i * 17 + Math.floor(t * rate + hash(i) * 9)) > 0.45;
      if (!lit) continue;
      const col = ledColour(mood, i);
      rect(c, leds[i][0], leds[i][1], 2, 2, col);
    }
    if (L.low.dial) {
      const d = L.low.dial,
        a = -2.2 + s.needle.v * 3.4 + (still ? 0 : Math.sin(t * 7) * 0.08 * s.gw[0]);
      line(
        c,
        d.x,
        d.y,
        d.x + Math.cos(a - Math.PI / 2) * 4,
        d.y + Math.sin(a - Math.PI / 2) * 4,
        P.redR[1],
      );
    }
  }
  drawBooks(c, s, t, e);
  drawGlint(c, s, t, e);
  drawDust(c, s, t, e);
  drawSlips(c, s, t);
  if (mood === 'won') {
    if (!still && t > (s.puff || 0)) {
      if (s.puff) confetti(s, t, 14);
      s.puff = t + 2.5 + s.rnd() * 2;
    }
    stepParticles(s, t, still ? 0 : dt, e);
    drawConfetti(c, s, t, still);
  }
  if (mood === 'lead') wash(c, s, P.green, 0.05);
  if (mood === 'outbid')
    wash(c, s, P.red, still ? 0.07 : 0.05 + 0.04 * (0.5 + 0.5 * Math.cos(t * TAU * 0.8)));
  if (mood === 'won') wash(c, s, P.legend, 0.05);
  if (beat && beat.kind === 'surge') wash(c, s, P.green, 0.12 * (1 - beat.k));
  dim(c, s);
}

function drawBoard(c: Ctx, s: BoardState, t: number, e: SceneEnv) {
  const L = leftOf(s),
    b = L.board,
    N = b.N,
    mood = e.mood,
    still = e.still;
  const R = (e.list || []).length > 4 ? 8 : 4;
  const rowY = (r: number) => b.y + 15 + (R === 8 ? r * 9 : r * 18 + 5);
  c.drawImage((R === 8 ? b.cv8 : b.cv4) as Cv, b.x, b.y);
  const { rows, meta } = rowsFor(e, N, mood, R);
  const cells = (s.cells as Cells).c;
  if (s.rowsR !== R) {
    s.rowsR = R;
    for (const cell of cells) {
      cell.cur = cell.tgt = ' ';
      cell.flips = 0;
    }
  }
  for (let r = 0; r < R; r++)
    for (let i = 0; i < N; i++) {
      const cell = cells[r * N + i],
        ch = rows[r][i] || ' ';
      if (!s.drawnOnce || still) {
        cell.cur = cell.tgt = ch;
        cell.flips = 0;
        continue;
      }
      if (ch !== cell.tgt) {
        cell.tgt = ch;
        cell.start = t + i * 0.018 + r * 0.03 + (mood === 'won' ? r * 0.12 : 0);
        cell.flips = 3;
      }
    }
  s.drawnOnce = true;
  if (!still && mood === 'idle' && t > s.twitch) {
    const used = rows.map((x, r) => (x.trim() ? r : -1)).filter((r) => r >= 0);
    if (used.length) {
      const r = used[Math.floor(s.rnd() * used.length)],
        i = Math.floor(s.rnd() * N),
        cell = cells[r * N + i];
      if (cell.cur !== ' ') {
        cell.start = t;
        cell.flips = 2;
      }
    }
    s.twitch = t + 1.5 + s.rnd() * 2.5;
  }
  const title = boardTitle(mood);
  text(c, title, b.x + ((b.w - tw(title)) >> 1), b.y + 6, mood === 'won' ? P.redR[1] : P.ink);
  const beat = e.beat;
  for (let r = 0; r < R; r++) {
    const ry = rowY(r),
      m = meta[r];
    let col = P.paperR[2],
      pip: string | null = null,
      tint: string | null = null;
    if (m === 'melead') {
      col = P.glow.green;
      pip = P.green;
      tint = P.green;
    } else if (m === 'me') {
      col = mood === 'outbid' || mood === 'lost' ? P.rhi : P.paper;
      pip = mood === 'outbid' || mood === 'lost' ? P.red : null;
      tint = mood === 'outbid' ? P.red : null;
    } else if (m === 'lead') {
      col = P.paper;
      pip = P.legend;
    } else if (m === 'sold') {
      col = P.thi;
      pip = P.legend;
      tint = P.legend;
    } else if (m === 'dim') col = P.paperR[1];
    if (tint) {
      const a = tintAlpha(m, still, t);
      let w = N * 6 - 1;
      if (m === 'melead' && beat && beat.kind === 'surge') w = Math.round(w * easeOut(beat.k));
      c.globalAlpha = a;
      rect(c, b.x + 8, ry, w, 7, tint);
      c.globalAlpha = 1;
    }
    if (pip) {
      c.drawImage(halo(pip, 4, 0.7), b.x + 0, ry - 1);
      rect(c, b.x + 3, ry + 2, 3, 3, pip);
      rect(c, b.x + 3, ry + 2, 1, 1, P.paper);
    }
    for (let i = 0; i < N; i++) {
      const cell = cells[r * N + i],
        x = b.x + 8 + i * 6;
      if (cell.flips && t >= cell.start) {
        const ph = (t - cell.start) / 0.055;
        if (ph >= cell.flips) {
          cell.cur = cell.tgt;
          cell.flips = 0;
        } else {
          const step = Math.floor(ph),
            f = ph - step,
            ch = FLIP[Math.floor(hash(r * 97 + i * 13 + step * 7 + Math.floor(t)) * FLIP.length)];
          glyph(c, ch, x + 1, ry + 1, col);
          rect(c, x, ry + Math.min(6, Math.floor(f * 7)), 5, 1, P.flap[2]);
          continue;
        }
      }
      if (cell.cur !== ' ') glyph(c, cell.cur, x + 1, ry + 1, col);
    }
    if (m === 'me' && (mood === 'outbid' || mood === 'lost')) glyph(c, '~', b.x + 3, ry + 1, P.rhi);
  }
}

export function drawRight(c: Ctx, s: BoardState, t: number, e: SceneEnv, dt: number) {
  const L = rightOf(s),
    mood = e.mood,
    still = e.still,
    beat = e.beat;
  c.drawImage(s.bg, 0, 0);
  drawCity(c, s, t);
  const bc = L.beacon,
    on = mood === 'outbid';
  const ph = still ? 0.6 : 0.5 + 0.5 * Math.cos(t * TAU * 0.7);
  if (on) {
    c.globalAlpha = 0.16 * ph + 0.06;
    const a = still ? 0.6 : t * TAU * 0.7;
    for (const dir of [1, -1]) {
      const ax = Math.cos(a) * dir;
      for (let r = 4; r < 44; r += 1) {
        const x = bc.x + ax * r,
          y = bc.y + 4 + r * 0.55;
        rect(c, x, y, 2, 1 + (r >> 4), P.rhi);
      }
    }
    c.globalAlpha = 1;
    c.drawImage(halo(P.red, 9, 0.55 + 0.3 * ph), bc.x - 9, bc.y - 5);
  }
  for (let y = 0; y < 5; y++) {
    const w = beaconWidth(y);
    rect(c, bc.x - w - 1, bc.y + 2 + y, w * 2 + 3, 1, P.ink);
    let tone = P.redR[0];
    if (on) tone = y < 2 ? P.paper : mix(P.rlo, P.rhi, ph);
    rect(c, bc.x - w, bc.y + 2 + y, w * 2 + 1, 1, tone);
  }
  rect(c, bc.x - 4, bc.y + 7, 9, 2, P.ink);
  rect(c, bc.x - 3, bc.y + 7, 7, 1, P.steel[2]);
  const bl = L.bell;
  let shake = 0;
  if (mood === 'won' && !still) {
    const since = t - s.bellT,
      ring = bellRing(since);
    shake = Math.round(Math.sin(t * 34) * 2 * ring);
  }
  c.drawImage(SPR.bell, bl.x - 5 + shake, bl.y);
  rect(c, bl.x - shake, bl.y + 9, 1, 2, P.ink);
  rect(c, bl.x - shake, bl.y + 10, 1, 1, P.brass[3]);
  if (Math.abs(shake) > 0 || (still && mood === 'won')) {
    for (const d of [-1, 1]) {
      rect(c, bl.x + d * 8, bl.y + 2, 1, 2, P.thi);
      rect(c, bl.x + d * 10, bl.y + 4, 1, 2, P.thi);
    }
  }
  const gs = L.gears;
  const g0 = gearA(s, 0, t);
  gearAt(c, SPR.gearBig, gs[0].x, gs[0].y, g0, 12);
  gearAt(c, SPR.gearMid, gs[1].x, gs[1].y, (-g0 * 12) / 8 + 0.2, 8);
  gearAt(c, SPR.gearSmall, gs[2].x, gs[2].y, gearA(s, 2, t) * 1.6, 6);
  {
    const a = g0,
      px = gs[0].x + Math.cos(a) * 7,
      py = gs[0].y + Math.sin(a) * 7,
      sx = gs[0].x + 18;
    line(c, px, py, gs[0].x + 18, gs[0].y - 1 + Math.sin(a) * 3, P.steel[4]);
    rect(c, px - 1, py - 1, 2, 2, P.brass[3]);
    rect(c, sx - 1, gs[0].y - 6, 4, 10, P.ink);
    rect(c, sx, gs[0].y - 5, 2, 8, P.steel[2]);
    rect(c, sx, gs[0].y - 2 + Math.round(Math.sin(a) * 3), 2, 2, P.brass[3]);
  }
  const g = L.gauge;
  if (mood === 'won') {
    if (!s.goldArc) {
      const [av, ac] = canvas(g.r * 2, g.r + 2);
      for (let y = -g.r + 2; y <= 1; y++)
        for (let x = -g.r + 2; x < g.r - 1; x++) {
          const d = Math.hypot(x, y);
          if (d > g.r - 6 && d < g.r - 2) rect(ac, x + g.r, y + g.r, 1, 1, P.thi);
        }
      s.goldArc = av;
    }
    c.globalAlpha = 0.55;
    c.drawImage(s.goldArc, g.cx - g.r, g.cy - g.r);
    c.globalAlpha = 1;
  }
  let v =
    s.needle.v +
    (s.last30 && !still ? Math.sin(t * 47) * 0.025 : 0) +
    (mood === 'outbid' && !still ? Math.sin(t * 23) * 0.012 : 0);
  v = clamp(v, 0, 1.02);
  const na = Math.PI + v * Math.PI,
    nl = g.r - 4;
  line(
    c,
    g.cx,
    g.cy,
    g.cx + Math.cos(na) * nl,
    g.cy + Math.sin(na) * nl,
    mood === 'won' ? P.brass[0] : P.redR[1],
  );
  line(c, g.cx, g.cy, g.cx + Math.cos(na) * (nl - 6), g.cy + Math.sin(na) * (nl - 6), P.ink);
  disc(c, g.cx, g.cy, 2, P.ink);
  rect(c, g.cx - 1, g.cy - 1, 2, 2, P.brass[3]);
  if (beat && beat.kind === 'hit')
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * 1.9 + hash(i * 5) * 0.5,
        r = g.r + 2 + beat.k * 10 * (0.5 + hash(i));
      rect(c, g.cx + Math.cos(a) * r, g.cy + Math.sin(a) * r, 1, 1, i & 1 ? P.thi : P.rhi);
    }
  const sl = L.stack,
    lamps = [P.redR, P.amber, P.greenR];
  const lit = [
    mood === 'outbid',
    s.last30 ? still || Math.floor(t * 2) % 2 === 0 : false,
    mood === 'lead',
  ];
  if (mood === 'won') {
    const k = still ? 0 : Math.floor(t * 3) % 3;
    lit[0] = k === 0;
    lit[1] = k === 1 || still;
    lit[2] = k === 2;
  }
  if (mood === 'idle' && !s.last30) lit[1] = true;
  for (let i = 0; i < 3; i++) {
    const y = sl.y + i * 6 + 1,
      l = lit[i] && s.power > 0.7;
    if (l)
      c.drawImage(halo(lamps[i][2], 9, i === 1 && mood === 'idle' ? 0.3 : 0.6), sl.x - 9, y - 7);
    rect(c, sl.x - 2, y, 5, 4, l ? lamps[i][2] : lamps[i][0]);
    rect(c, sl.x - 2, y, 2, 1, l ? lamps[i][3] : lamps[i][1]);
    if (i === 1 && mood === 'idle' && l && !s.last30) rect(c, sl.x - 2, y, 5, 4, lamps[1][1]);
  }
  if (!still && ACTIVE[mood] && t > (s.lazy || 0)) {
    s.caps.push({ tube: Math.floor(s.rnd() * 3), t0: t, dur: 2.6 });
    s.lazy = t + 5 + s.rnd() * 6;
  }
  for (const cp of s.caps) {
    const q = (t - cp.t0) / cp.dur,
      tb = L.tubes[cp.tube];
    if (q >= 1) {
      cp.done = true;
      s.recvT = t;
      continue;
    }
    const y =
      tb.bot - 8 - (tb.bot - 8 - tb.top) * (q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2);
    rect(c, tb.x, y - 1, 4, 8, P.ink);
    rect(c, tb.x, y, 4, 6, P.brass[2]);
    rect(c, tb.x, y, 4, 1, P.brass[3]);
    rect(c, tb.x, y + 1, 1, 4, P.brass[3]);
    rect(c, tb.x + 3, y + 1, 1, 4, P.brass[1]);
    rect(c, tb.x, y + 5, 4, 1, P.brass[0]);
    rect(c, tb.x, y + 2, 4, 1, P.redR[2]);
    rect(c, tb.x, y + 2, 1, 1, P.redR[3]);
    rect(c, tb.x + 1, y, 1, 6, mix(P.glass[3], P.paper, 0.45));
    if (cp.dur < 1) {
      rect(c, tb.x + 1, y + 8, 2, 3, P.paper);
      rect(c, tb.x + 1, y + 11, 2, 3, P.paperR[1]);
    }
  }
  s.caps = s.caps.filter((cp) => !cp.done);
  const rv = L.recv,
    fq = (t - s.recvT) / 0.4;
  if (fq >= 0 && fq < 1 && !still) {
    rect(c, rv.x + 4, rv.y - 2 - Math.round(Math.sin(fq * Math.PI) * 2), rv.w - 8, 2, P.brass[3]);
    if (fq < 0.6) {
      rect(c, rv.x + 8, rv.y - 5 - fq * 6, 1, 1, P.paper);
      rect(c, rv.x + 13, rv.y - 4 - fq * 5, 1, 1, P.paper);
    }
  }
  if (!still) {
    const rate = steamRate(mood, s.last30, t, e.since);
    s.steamAcc = (s.steamAcc || 0) + rate * dt;
    while (s.steamAcc > 1) {
      s.steamAcc -= 1;
      const vx = L.pipe.vents[Math.floor(s.rnd() * L.pipe.vents.length)];
      s.steam.push({
        x: vx,
        y: L.pipe.y - 9,
        vx: (s.rnd() - 0.5) * 4,
        vy: -8 - s.rnd() * 8,
        life: 0,
        max: 1 + s.rnd(),
      });
    }
    if (mood === 'outbid' && t > (s.blow || 0)) {
      burst(s, 10);
      s.blow = t + 2.5 + s.rnd() * 2;
    }
  }
  if (mood === 'won' && !still && t > (s.puff || 0)) {
    if (s.puff) confetti(s, t, 18);
    s.puff = t + 3 + s.rnd() * 2;
  }
  stepParticles(s, t, still ? 0 : dt, e);
  drawSteam(c, s);
  if (still && mood === 'outbid')
    for (let i = 0; i < 18; i++)
      rect(
        c,
        L.pipe.vents[i & 1] + Math.round((hash(i) - 0.5) * (4 + i)),
        L.pipe.y - 10 - i * 1.4,
        i > 10 ? 2 : 1,
        i > 10 ? 2 : 1,
        i > 12 ? P.paperR[1] : P.paper,
      );
  if (L.boiler && L.boiler.glass) {
    const gl = L.boiler.glass,
      lvl =
        Math.round(gl.h * (0.3 + 0.5 * s.needle.v)) +
        (still ? 0 : Math.round(Math.sin(t * 3) * s.gw[0]));
    rect(c, gl.x, gl.y + gl.h - lvl, 3, lvl, P.glass[2]);
    rect(c, gl.x, gl.y + gl.h - lvl, 3, 1, P.glass[3]);
    if (!still && s.gw[0] > 0.05)
      for (let i = 0; i < 2; i++) {
        const by = gl.y + gl.h - ((t * (6 + i * 4) * s.gw[0] + i * 7) % Math.max(1, lvl));
        rect(c, gl.x + 1, by, 1, 1, P.paper);
      }
    if (!still && (s.last30 || mood === 'outbid') && Math.floor(t * 1.5) % 2 === 0) {
      const v = L.boiler.vent as Pt;
      for (let i = 0; i < 4; i++)
        rect(
          c,
          v.x - 1 + ((i * 3 + Math.floor(t * 9)) % 3),
          v.y - i * 2 - ((t * 20) % 2),
          1 + (i >> 1),
          1,
          i < 2 ? P.paper : P.paperR[1],
        );
    }
  }
  if (L.info) drawInfo(c, s, t, e);
  drawBooks(c, s, t, e);
  c.drawImage(s.rail as Cv, 0, 0);
  drawTicker(c, s, t, e, dt);
  drawGlint(c, s, t, e);
  drawDust(c, s, t, e);
  const rg = L.reg,
    rq = (t - s.regT) / 0.9,
    open =
      !still && rq >= 0 && rq < 1 ? Math.round(Math.sin(Math.min(1, rq * 1.5) * Math.PI) * 4) : 0;
  const figures = String(e.price || 0)
    .slice(-4)
    .padStart(4, ' ');
  for (let i = 0; i < 4; i++) {
    const pop = open && i >= 4 - String(e.price || 0).length ? 1 : 0;
    glyph(c, figures[i], rg.x + 5 + i * 5, rg.y + 1 - pop, mood === 'won' ? P.thi : P.glow.green);
  }
  rect(c, rg.x + 2 - open, rg.y + rg.h - 3, rg.w - 4, 4, P.ink);
  rect(c, rg.x + 3 - open, rg.y + rg.h - 2, rg.w - 6, 2, P.brass[1]);
  rect(c, rg.x + 3 - open, rg.y + rg.h - 2, rg.w - 6, 1, P.brass[3]);
  if (open)
    for (let i = 0; i < 3; i++) rect(c, rg.x + 4 + i * 4 - open, rg.y + rg.h - 3, 2, 1, P.green);
  drawSlips(c, s, t);
  if (mood === 'won') drawConfetti(c, s, t, still);
  if (mood === 'lead') wash(c, s, P.green, 0.05);
  if (mood === 'outbid') wash(c, s, P.red, still ? 0.07 : 0.05 + 0.04 * ph);
  if (mood === 'won') wash(c, s, P.legend, 0.05);
  if (beat && beat.kind === 'surge') wash(c, s, P.green, 0.12 * (1 - beat.k));
  dim(c, s);
}

function drawInfo(c: Ctx, s: BoardState, t: number, e: SceneEnv) {
  const f = rightOf(s).info as NonNullable<RightLayout['info']>,
    N = f.N,
    mood = e.mood;
  text(c, 'LOT', f.x + ((f.w - tw('LOT')) >> 1), f.y + 6, P.ink);
  const words = (e.item ? e.item.name : 'PENDING').toUpperCase().split(/\s+/),
    lines: string[] = [];
  for (const w of words) {
    const l = lines.length - 1;
    if (l >= 0 && lines[l].length + 1 + w.length <= N) lines[l] += ' ' + w;
    else lines.push(w.slice(0, N));
  }
  const left = lotLeft(e.left, e.still, t, s.leftT);
  const clock = lotClock(left, mood, e.item);
  const rar = e.item && e.item.rarity ? String(e.item.rarity).toUpperCase() : '';
  const tones: Record<string, string> = {
    COMMON: P.mute,
    RARE: P.glass[3],
    EPIC: P.pink,
    LEGENDARY: P.legend,
  };
  const rcol = tones[rar] || P.paperR[2];
  const rows: [string, string][] = [
    [lines[0] || '', P.paper],
    [lines[1] || '', P.paper],
    [lines[2] || '', P.paper],
    [rar, rcol],
    ['', ''],
    ['LEFT', P.paperR[1]],
    [clock, lotClockColour(s.last30, mood)],
  ];
  rows.forEach(([txt, col], r) => {
    if (!txt) return;
    const pad = r === 6 ? N - txt.length : 0;
    for (let i = 0; i < Math.min(N, txt.length); i++)
      glyph(c, txt[i], f.x + 9 + (i + pad) * 6, f.y + 16 + r * 9, col);
  });
  if (s.last30) {
    rect(c, f.x + 3, f.y + 15 + 6 * 9 + 2, 3, 3, Math.floor(t * 2) % 2 ? P.rhi : P.redR[1]);
  }
}

const PITCH = 7;

function lineCol(list: readonly BoardRow[], i: number) {
  const b = list[i];
  if (b.me) return P.tape.green;
  return list.slice(i + 1).some((x) => x.me) ? P.tape.red : P.tape.ink;
}

function tapeSeed(s: BoardState, e: SceneEnv) {
  const list = (e.list || []).slice(0, 8),
    lines: TapeLine[] = [],
    n = list.length;
  if (n && (e.bids || 0) <= n) lines.push({ txt: 'OPEN', col: P.tape.dim });
  for (let j = n - 1; j >= 0; j--) {
    if (j < n - 1)
      lines.push({ txt: '+' + amt(list[j].amount - list[j + 1].amount), col: P.tape.dim });
    lines.push({ txt: amt(list[j].amount), col: lineCol(list, j) });
  }
  if (!n && e.item) lines.push({ txt: amt(e.price ?? 0), col: P.tape.dim });
  if (e.mood === 'won') lines.push({ txt: 'SOLD', col: P.tape.gold });
  lines.forEach((l, i) => {
    l.pos = i * PITCH;
  });
  s.tape = {
    lines,
    queue: [],
    target: lines.length * PITCH,
    feed: lines.length * PITCH,
    next: 0,
    wheel: s.tape ? s.tape.wheel : 0,
  };
  s.tapeLast = e.price || 0;
}

function tapeBid(s: BoardState, e: SceneEnv) {
  const list = e.list || [],
    tp = tapeOf(s);
  if (!list.length || (e.price ?? 0) < s.tapeLast || !tp.lines.length) {
    tapeSeed(s, e);
    return;
  }
  let prev = s.tapeLast;
  for (let i = Math.min(list.length, 8) - 1; i >= 0; i--) {
    const b = list[i];
    if (b.amount <= prev) continue;
    if (prev) tp.queue.push({ txt: '+' + amt(b.amount - prev), col: P.tape.dim });
    tp.queue.push({ txt: amt(b.amount), col: lineCol(list, i) });
    prev = b.amount;
  }
  s.tapeLast = e.price ?? 0;
}

function drawTicker(c: Ctx, s: BoardState, t: number, e: SceneEnv, dt: number) {
  const L = rightOf(s),
    tk = L.ticker,
    cx = tk.cx,
    ty = tk.y,
    tp = tapeOf(s),
    still = e.still;
  const snapped = s.snapT !== null && t >= s.snapT,
    fall = tapeFall(snapped, still, s.snapT ?? 0, t);
  if (!still) {
    if (tp.queue.length && t > tp.next && !snapped) {
      const l = tp.queue.shift() as TapeLine;
      l.pos = tp.target;
      tp.lines.push(l);
      tp.target += PITCH;
      tp.next = t + 0.32;
    }
    tp.feed += (tp.target - tp.feed) * Math.min(1, dt * 7);
    if (tp.target - tp.feed < 0.05) tp.feed = tp.target;
  }
  const printing = tp.target - tp.feed > 0.3;
  if (printing) tp.wheel += dt * 7;
  gearAt(c, SPR.wheel, cx + 2, ty + 10, tp.wheel, 10);
  const hb = printing ? Math.floor(t * 8) & 1 : 0;
  rect(c, cx, ty + 14 - hb, 4, 2, P.ink);
  rect(c, cx + 1, ty + 14 - hb, 2, 1, P.steel[4]);
  const st = L.strip,
    bk = L.basket,
    y0 = st.top,
    y1 = bk.top + 3,
    dx = tapeSway(still, t);
  const drop = snapped ? Math.round(110 * Math.min(fall, 3) * Math.min(fall, 3)) : 0,
    r = L.roller;
  c.drawImage((s.basket as Basket).back, bk.x - 1, bk.top - 2);
  drawRoller(c, L);
  const sx0 = r.x + r.w - 4,
    sx1 = cx - 11;
  rect(c, sx0, r.y - 1, sx1 - sx0 + 1, 1, P.ink);
  rect(c, sx0, r.y, sx1 - sx0 + 1, 1, P.paper);
  const x = st.x + dx;
  if (fall < 1.2) {
    const a = drop ? y0 + drop : r.y,
      len = y1 - a,
      fr = Math.round(tp.feed),
      shown: [TapeLine, number][] = [];
    let pb = y0 + 3;
    for (const l of tp.lines) {
      const y = y0 + drop + 3 + (fr - (l.pos as number)) - PITCH;
      if (y < y0 - 4 || y + 5 > y1 - 1) continue;
      shown.push([l, y]);
      pb = Math.max(pb, y + 7);
    }
    if (len > 0) {
      rect(c, x + 18, a + 2, 2, Math.max(0, Math.min(len, bk.top - 1 - a) - 2), P.shadow);
      rect(c, x - 1, a, 19, len, P.ink);
      const steps: [number, string, string, string][] = [
        [a, P.paper, P.tape.shade, P.tape.lit],
        [pb, P.paperR[1], P.paperR[0], P.paperR[0]],
        [pb + 8, P.tape.dusk, P.tape.duskE, P.ink],
        [pb + 18, P.tape.wall, P.ink, P.ink],
      ];
      for (const [from, body, edge, lit] of steps) {
        const f = Math.max(a, from);
        if (f < a + len) {
          rect(c, x, f, 17, a + len - f, body);
          rect(c, x + 16, f, 1, a + len - f, edge);
          rect(c, x - 1, f, 1, a + len - f, lit);
        }
      }
      if (!drop) {
        rect(c, x - 1, a - 1, 19, 1, P.ink);
        rect(c, x, a, 17, 2, P.paper);
        rect(c, x, a + 2, 17, 1, P.paperR[2]);
      }
      for (const [l, y] of shown) text(c, l.txt, x + 16 - tw(l.txt), y, l.col);
    }
  }
  if (snapped) {
    rect(c, x - 1, r.y, 19, 6, P.ink);
    rect(c, x, r.y + 1, 17, 5, P.paper);
    rect(c, x, r.y + 1, 17, 1, P.paperR[2]);
    for (let i = 0; i < 17; i += 2)
      if (hash(i * 7 + 3) > 0.45) rect(c, x + i, r.y + 6, 2, 1, P.paper);
  }
  tp.lines = tp.lines.filter((l) => tp.feed - (l.pos as number) < y1 - y0 + PITCH * 2);
  const nC = Math.min(5, 2 + Math.floor((e.bids || 0) / 3) + (snapped ? 2 : 0));
  for (let i = 0; i < nC; i++) {
    const ox = [9, 3, 15, 6, 12][i],
      oy = [4, 3, 3, 1, 2][i];
    c.drawImage(SPR.coil, bk.x + ox, bk.top - oy);
  }
  c.drawImage((s.basket as Basket).front, bk.x - 1, bk.top - 1);
}
