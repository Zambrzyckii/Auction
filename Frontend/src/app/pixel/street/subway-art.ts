import { R, Sprite, bayer, cylH, cylV, measure, rand, srand, text } from './pix';
import {
  CEILING,
  GAP_NAME,
  PIT,
  PLATFORM,
  POSTERS,
  SIGN_AT,
  STATION_NAME,
  WALL_TOP,
  flightFeet,
  stairs,
} from './subway';
import type { BandLayout, Stair } from './subway';
import { SUBWAY_PLATE } from './signs';

const PLATE_H = SUBWAY_PLATE.h;
const PLATE_TEXT_Y = SUBWAY_PLATE.textY;
const PAD_X = SUBWAY_PLATE.padX;

export const TUBE_W = 14;
export const DOOR_STAGES = 7;
export const DOOR_Y = 5;
export const CAR_W = 72;
const DOOR_X = [4, 52];

const cv = (s: Sprite) => s.canvas();

function soil(s: Sprite, W: number, cut: number) {
  for (let y = 0; y < cut; y++)
    for (let x = 0; x < W; x++) {
      if (y === 0) s.set(x, y, R.concrete[1]);
      else if (y === 1) s.set(x, y, R.concrete[0]);
      else {
        let c = bayer(x, y) < 0.35 ? R.coat[1] : R.coat[0];
        if (rand() < 0.05) c = R.coat[2];
        s.set(x, y, c);
      }
    }
  for (let k = 0; k < (W * cut) / 700; k++) {
    const x = Math.floor(rand() * W),
      y = 3 + Math.floor(rand() * Math.max(1, cut - 4));
    if (y + 1 < cut) s.rect(x, y, 2, 2, rand() < 0.5 ? R.concrete[1] : R.concrete[2]);
  }
}

function pipe(s: Sprite, W: number, y: number, thick: number, ramp: readonly string[]) {
  cylH(s, 0, y, W, thick, ramp);
  for (let x = 30; x < W; x += 71) {
    s.rect(x, y - 1, 3, thick + 2, ramp[1]);
    s.hline(x, y - 1, 3, ramp[3]);
  }
}

function pipes(s: Sprite, W: number, cut: number) {
  if (cut < 4) return;
  pipe(s, W, 2, cut >= 9 ? 3 : 2, R.rust);
  if (cut < 12) return;
  pipe(s, W, cut - 5, 3, R.steel);
  for (let y = cut - 53, k = 0; y > 12; y -= 48, k++) pipe(s, W, y, 3, k % 2 ? R.steel : R.rust);
}

function cavities(s: Sprite, sts: Stair[], cut: number) {
  for (const st of sts)
    for (const f of st.legs) {
      const lo = Math.min(f.xa, f.xb),
        hi = Math.max(f.xa, f.xb);
      for (let x = lo; x <= hi; x++) {
        const feet = Math.floor(flightFeet(f, x));
        for (let y = Math.max(2, feet - 29); y < Math.min(cut, feet + 2); y++)
          s.set(x, y, R.black[0]);
      }
    }
}

function plate(s: Sprite, str: string, cx: number, y: number, fill: string, ink: string) {
  const w = measure(str, 'tiny') + 2 * PAD_X,
    x = Math.round(cx - w / 2);
  s.rect(x, y, w, PLATE_H, R.white[2]);
  s.rect(x + 1, y + 1, w - 2, PLATE_H - 2, fill);
  text(s, str, x + PAD_X, y + PLATE_TEXT_Y, ink, 'tiny', { alignTop: true });
}

function wall(s: Sprite, W: number, top: number, rows: number) {
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < W; x++) {
      let c: string = R.teal[2];
      if (y === 0) c = R.cream[2];
      else if (y === rows - 1) c = R.concrete[1];
      else if (y % 3 === 0 || (x + (Math.floor(y / 3) % 2) * 3) % 6 === 0) c = R.teal[1];
      else if (rand() < 0.04) c = R.teal[3];
      s.set(x, top + y, c);
    }
}

function track(s: Sprite, W: number, top: number) {
  for (let x = 0; x < W; x++) {
    s.set(x, top, R.black[0]);
    s.set(x, top + 1, R.black[0]);
    s.set(x, top + 2, R.steel[3]);
    s.set(x, top + 3, x % 7 < 3 ? R.wood[1] : R.asphalt[0]);
    s.set(x, top + 4, R.steel[3]);
    s.set(x, top + 5, rand() < 0.2 ? R.asphalt[2] : R.steel[1]);
  }
}

function platform(s: Sprite, W: number, top: number) {
  for (let y = 0; y < PLATFORM; y++)
    for (let x = 0; x < W; x++) {
      let c: string = R.concrete[2];
      if (y === 0) c = R.taxi[2];
      else if (y === 1) c = R.taxi[1];
      else if (y === PLATFORM - 1) c = R.concrete[1];
      else if ((x + (y % 2) * 7) % 14 === 0) c = R.concrete[1];
      else if (rand() < 0.06) c = R.concrete[3];
      s.set(x, top + y, c);
    }
}

function station(s: Sprite, W: number, cut: number, N: number) {
  const wallRows = N - CEILING - PIT - PLATFORM;
  for (let x = 0; x < W; x++) {
    s.set(x, cut, R.concrete[0]);
    s.set(x, cut + 1, R.concrete[1]);
  }
  wall(s, W, cut + CEILING, wallRows);
  for (let x = 20; x < W; x += 96) cylV(s, x, cut + CEILING, 5, wallRows + PIT, R.concrete);
  track(s, W, cut + CEILING + wallRows);
  plate(s, STATION_NAME, W / 2 + SIGN_AT.name, cut + WALL_TOP, R.denim[1], R.white[3]);
  plate(s, GAP_NAME, W / 2 + SIGN_AT.gap, cut + WALL_TOP, R.rust[1], R.taxi[3]);
}

function treadTone(r: number, dx: number): string {
  if (r === 0) return R.concrete[3];
  if (dx % 2 === 0) return R.concrete[1];
  return r < 3 ? R.concrete[2] : R.concrete[1];
}

function treads(W: number, rows: number, sts: Stair[]) {
  const s = new Sprite(W, rows);
  for (const st of sts)
    for (const f of st.legs) {
      const lo = Math.min(f.xa, f.xb),
        hi = Math.max(f.xa, f.xb);
      for (let x = lo; x <= hi; x++) {
        const dx = Math.abs(x - f.xa),
          top = Math.floor(f.y0 + dx / 2) + 2;
        for (let r = 0; r < 6; r++) s.set(x, top + r, treadTone(r, dx));
        s.set(x, top - 13, R.steel[3]);
        if (dx % 8 === 0) s.vline(x, top - 12, 12, R.steel[1]);
      }
    }
  return s.outline();
}

export function bandArt(l: BandLayout, world: number) {
  srand(41);
  const back = new Sprite(world, l.rows),
    front = new Sprite(world, l.rows),
    sts = stairs(l, world);
  soil(back, world, l.cut);
  pipes(back, world, l.cut);
  cavities(back, sts, l.cut);
  if (l.station > 0) {
    station(back, world, l.cut, l.station);
    platform(front, world, l.cut + l.station - PLATFORM);
  }
  return { back: cv(back), front: cv(front), stairs: cv(treads(world, l.rows, sts)) };
}

function car(rows: number) {
  const ih = rows - 2,
    s = new Sprite(70, ih),
    win = Math.max(2, ih - 25),
    glass = Math.max(3, win - 2);
  s.hline(0, 0, 70, R.steel[3]);
  s.hline(0, 1, 70, R.steel[2]);
  s.rect(0, 2, 70, ih - 2, R.steel[2]);
  s.hline(0, ih - 5, 70, R.taxi[2]);
  s.hline(0, ih - 4, 70, R.steel[0]);
  s.rect(0, ih - 3, 70, 3, R.black[1]);
  for (const x of [20, 36]) {
    s.rect(x, win, 14, 11, R.lit[2]);
    s.hline(x, win, 14, R.lit[3]);
    s.hline(x, win + 10, 14, R.lit[1]);
  }
  for (const x of DOOR_X) {
    s.rect(x, 3, 14, ih - 6, R.steel[1]);
    s.vline(x, 3, ih - 6, R.steel[0]);
    s.vline(x + 13, 3, ih - 6, R.steel[0]);
    s.vline(x + 6, 3, ih - 6, R.steel[0]);
    s.rect(x + 2, glass, 3, 14, R.glass[2]);
    s.rect(x + 9, glass, 3, 14, R.glass[2]);
    s.hline(x + 1, 3, 12, R.steel[3]);
  }
  const out = new Sprite(CAR_W, rows);
  out.stamp(s, 1, 1);
  return out.outline();
}

export function trainArt(rows: number) {
  const doors: HTMLCanvasElement[] = [],
    dh = rows - 10;
  for (let k = 1; k <= DOOR_STAGES; k++) {
    const d = new Sprite(k * 2, dh);
    d.rect(0, 0, k * 2, dh, R.lit[2]);
    d.hline(0, 0, k * 2, R.lit[3]);
    d.hline(0, dh - 1, k * 2, R.lit[1]);
    doors.push(cv(d));
  }
  return { car: cv(car(rows)), doors };
}

export function doorLocalX(k: number, door: number): number {
  return 1 + DOOR_X[door] + 7 - k;
}

export function lightArt() {
  const tube = (col: string) => cv(new Sprite(TUBE_W, 1).rect(0, 0, TUBE_W, 1, col));
  return { on: tube(R.white[3]), off: tube(R.grey[1]) };
}

export function posterArt() {
  const w = Math.max(...POSTERS.map((p) => measure(p, 'tiny'))) + 2 * PAD_X;
  return POSTERS.map((line) => {
    const s = new Sprite(w, PLATE_H);
    s.rect(0, 0, w, PLATE_H, R.paper[1]);
    s.rect(1, 1, w - 2, PLATE_H - 2, R.paper[3]);
    const tw = measure(line, 'tiny');
    text(s, line, Math.round((w - tw) / 2), PLATE_TEXT_Y, R.red[1], 'tiny', { alignTop: true });
    return cv(s);
  });
}
