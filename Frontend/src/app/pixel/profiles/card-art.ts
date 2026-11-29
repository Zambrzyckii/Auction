import type { CardTier } from './card-tier';

export interface CardPalette {
  readonly ink: string;
  readonly panel: string;
  readonly panel2: string;
  readonly panelHi: string;
  readonly paper: string;
  readonly paper2: string;
  readonly paper3: string;
  readonly mute: string;
  readonly slat: string;
  readonly slatLo: string;
  readonly fieldLo: string;
  readonly redHi: string;
  readonly redLo: string;
  readonly common: string;
  readonly rare: string;
  readonly epic: string;
  readonly legend: string;
}

export const PALETTE_TOKENS: Readonly<Record<keyof CardPalette, string>> = {
  ink: '--m-ink',
  panel: '--m-panel',
  panel2: '--m-panel2',
  panelHi: '--m-panel-hi',
  paper: '--m-paper',
  paper2: '--m-paper2',
  paper3: '--m-paper3',
  mute: '--m-mute',
  slat: '--m-slat',
  slatLo: '--m-slat-lo',
  fieldLo: '--m-field-lo',
  redHi: '--m-red-hi',
  redLo: '--m-red-lo',
  common: '--m-common',
  rare: '--m-rare',
  epic: '--m-epic',
  legend: '--m-legend',
};

export function paletteFrom(css: (token: string) => string): CardPalette {
  return {
    ink: css(PALETTE_TOKENS.ink),
    panel: css(PALETTE_TOKENS.panel),
    panel2: css(PALETTE_TOKENS.panel2),
    panelHi: css(PALETTE_TOKENS.panelHi),
    paper: css(PALETTE_TOKENS.paper),
    paper2: css(PALETTE_TOKENS.paper2),
    paper3: css(PALETTE_TOKENS.paper3),
    mute: css(PALETTE_TOKENS.mute),
    slat: css(PALETTE_TOKENS.slat),
    slatLo: css(PALETTE_TOKENS.slatLo),
    fieldLo: css(PALETTE_TOKENS.fieldLo),
    redHi: css(PALETTE_TOKENS.redHi),
    redLo: css(PALETTE_TOKENS.redLo),
    common: css(PALETTE_TOKENS.common),
    rare: css(PALETTE_TOKENS.rare),
    epic: css(PALETTE_TOKENS.epic),
    legend: css(PALETTE_TOKENS.legend),
  };
}

export interface Ramp {
  readonly hi: string;
  readonly mid: string;
  readonly lo: string;
  readonly dk: string;
}

const RAMP_TONES: Readonly<Record<CardTier, Omit<Ramp, 'mid'>>> = {
  common: { hi: '#d6d0d4', lo: '#6e6672', dk: '#4a4452' },
  rare: { hi: '#dce8fc', lo: '#3f63a6', dk: '#25385f' },
  epic: { hi: '#ead8fb', lo: '#7c50b2', dk: '#482b70' },
  legend: { hi: '#fff0b8', lo: '#b77a12', dk: '#6c420a' },
};

export function rampOf(pal: CardPalette, tier: CardTier): Ramp {
  const tones = RAMP_TONES[tier];
  return { hi: tones.hi, mid: pal[tier], lo: tones.lo, dk: tones.dk };
}

export interface CardFace {
  readonly tier: CardTier;
  readonly noPhoto: boolean;
  readonly since: string | null;
  readonly set: string;
  readonly number: string;
}

export const CARD_W = 104;
export const CARD_H = 146;
export const PHOTO_PX = 40;
export const PAGER_W = 34;
export const PAGER_H = 20;

const F: Record<string, string> = {
  A: '.#.#.####.##.#',
  B: '##.#.###.#.###.',
  C: '.###..#..#...##',
  D: '##.#.##.##.###.',
  E: '####..##.#..###',
  F: '####..##.#..#..',
  G: '.###..#.##.#.##',
  H: '#.##.####.##.#',
  I: '###.#..#..#.###',
  J: '..#..#..##.#.#.',
  K: '#.##.###.#.##.#',
  L: '#..#..#..#..###',
  M: '#.#######.##.#',
  N: '##.#.##.##.##.#',
  O: '.#.#.##.##.#.#.',
  P: '##.#.###.#..#..',
  Q: '.#.#.##.###..##',
  R: '##.#.###.#.##.#',
  S: '.###...#...###.',
  T: '###.#..#..#..#.',
  U: '#.##.##.##.####',
  V: '#.##.##.#.#..#.',
  W: '#.##.#######.#',
  X: '#.##.#.#.#.##.#',
  Y: '#.##.#.#..#..#.',
  Z: '###..#.#.#..###',
  0: '####.##.##.####',
  1: '.#.##..#..#.###',
  2: '##...#.#.#..###',
  3: '##...#.#...###.',
  4: '#.##.####..#..#',
  5: '####..##...###.',
  6: '.###..####.####',
  7: '###..#.#..#..#.',
  8: '####.####.#####',
  9: '####.####..###.',
  '#': '#.####.####.#.#',
  '/': '..#..#.#.#..#..',
  '-': '......###......',
  '.': '.............#.',
  '?': '##...#.#.....#.',
  '!': '.#..#..#.....#.',
  ' ': '...............',
  ':': '....#.....#....',
  ',': '..........#.#..',
};

const FIX: Record<string, string[]> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
};
for (const [k, rows] of Object.entries(FIX)) F[k] = rows.join('');

export function text(
  c: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  color: string,
): void {
  let cx = x;
  c.fillStyle = color;
  for (const ch of s.toUpperCase()) {
    const g = F[ch] || F['?'];
    for (let i = 0; i < 15; i++)
      if (g[i] === '#') c.fillRect(cx + (i % 3), y + Math.floor(i / 3), 1, 1);
    cx += 4;
  }
}

export function textW(s: string): number {
  return s.length * 4 - 1;
}

function ctx(cv: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  if (!c) return null;
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, w, h);
  return c;
}

function px(c: CanvasRenderingContext2D, x: number, y: number, col: string, w = 1, h = 1): void {
  c.fillStyle = col;
  c.fillRect(x, y, w, h);
}

function box(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  col: string,
): void {
  px(c, x + 1, y, col, w - 2, h);
  px(c, x, y + 1, col, w, h - 2);
}

const W = CARD_W;
const H = CARD_H;
const R = W - 8;
const B = H - 8;
const WIN = { x: 12, y: 12, s: 80 };
const PLATE = WIN.y + WIN.s + 4;

export function chromeTone(r: Ramp, k: number): string {
  if (k < 9) return r.hi;
  if (k < 20) return r.mid;
  if (k < 23) return r.lo;
  if (k < 25) return r.dk;
  if (k < 29) return r.lo;
  if (k < 41) return r.mid;
  return r.hi;
}

export function holoTone(r: Ramp, x: number, y: number): string {
  const k = (x + y) % 7;
  if (k === 0) return r.hi;
  if (k === 3) return r.lo;
  return r.mid;
}

export function foilTone(r: Ramp, x: number, y: number): string {
  const k = (x + 2 * y) % 6;
  if (k === 0) return r.hi;
  if (k === 3) return r.lo;
  return r.mid;
}

export function borderTone(r: Ramp, tier: CardTier, x: number, y: number): string {
  if (tier === 'rare') {
    const t = x < 7 || x > R ? y : x + 40;
    return chromeTone(r, t % 46);
  }
  if (tier === 'epic') return holoTone(r, x, y);
  if (tier === 'legend') return foilTone(r, x, y);
  return r.mid;
}

export function gemTone(r: Ramp, row: number): string {
  if (row < 2) return r.hi;
  if (row < 4) return r.mid;
  return r.lo;
}

export function ledTone(pal: CardPalette, count: number, lit: boolean): string {
  if (count <= 0) return pal.redLo;
  if (lit) return '#ffb0a0';
  return pal.redHi;
}

const GEM_SHAPES: Readonly<Record<CardTier, readonly string[]>> = {
  common: ['.###.', '#####', '#####', '#####', '.###.'],
  rare: ['..#..', '.###.', '#####', '.###.', '..#..'],
  epic: ['#.#.#', '.###.', '#####', '.###.', '#.#.#'],
  legend: ['..#..', '.###.', '#####', '.#.#.', '#...#'],
};

function gem(
  c: CanvasRenderingContext2D,
  pal: CardPalette,
  tier: CardTier,
  cx: number,
  cy: number,
): void {
  const r = rampOf(pal, tier);
  const shapes = GEM_SHAPES[tier];
  shapes.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '#') px(c, cx - 3 + i, cy - 3 + j, pal.ink, 3, 3);
    }),
  );
  shapes.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '#') px(c, cx - 2 + i, cy - 2 + j, gemTone(r, j));
    }),
  );
}

const CAMERA = [
  '......######..........',
  '.....#hhhhhh#.........',
  '#################.....',
  '#mmmmmmmmmmmmmmmm#####',
  '#mmm####mmmmmmmmmmmmm#',
  '#mm#hhhh#mmmmmmmm##mm#',
  '#m#hhkkhh#mmmmmmm##mm#',
  '#m#hkkkkh#mmmmmmmmmmm#',
  '#m#hkkkkh#mmmmmmmmmmm#',
  '#m#hhkkhh#mmmmmmmmmmm#',
  '#mm#hhhh#mmmmmmmmmmmm#',
  '#mmm####mmmmmmmmmmmmm#',
  '#llllllllllllllllllll#',
  '.####################.',
];

function camera(c: CanvasRenderingContext2D, pal: CardPalette, x: number, y: number): void {
  const col: Record<string, string> = {
    '#': pal.ink,
    h: '#8a8290',
    m: pal.slat,
    k: pal.fieldLo,
    l: '#463f50',
  };
  CAMERA.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      const color = col[ch];
      if (color) px(c, x + i, y + j, color);
    }),
  );
}

export function paintCardBase(cv: HTMLCanvasElement, pal: CardPalette, o: CardFace): void {
  const c = ctx(cv, W, H);
  if (!c) return;
  const r = rampOf(pal, o.tier);
  box(c, 0, 0, W, H, pal.ink);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      if (x >= 7 && x <= R && y >= 7 && y <= B) continue;
      px(c, x, y, borderTone(r, o.tier, x, y));
    }
  px(c, 2, 1, r.hi, W - 4, 1);
  px(c, 1, 2, r.hi, 1, H - 4);
  px(c, 2, H - 2, r.dk, W - 4, 1);
  px(c, W - 2, 2, r.dk, 1, H - 4);
  px(c, 6, 6, r.lo, W - 12, 1);
  px(c, 6, 6, r.lo, 1, H - 12);
  px(c, R + 1, 6, r.hi, 1, H - 12);
  px(c, 6, B + 1, r.hi, W - 12, 1);
  px(c, 1, 1, pal.ink);
  px(c, W - 2, 1, pal.ink);
  px(c, 1, H - 2, pal.ink);
  px(c, W - 2, H - 2, pal.ink);
  for (const [sx, sy] of [
    [2, 2],
    [W - 6, 2],
    [2, H - 6],
    [W - 6, H - 6],
  ]) {
    px(c, sx, sy, pal.ink, 4, 4);
    px(c, sx, sy, r.hi, 3, 3);
    px(c, sx + 1, sy + 1, r.mid, 2, 2);
    px(c, sx + 2, sy + 2, r.lo);
  }
  if (o.tier === 'legend') {
    for (const [sx, sy] of [
      [W / 2, 3],
      [3, H / 2],
      [W - 4, H / 2],
      [W / 2, H - 4],
    ]) {
      px(c, sx - 1, sy, '#ffffff', 3, 1);
      px(c, sx, sy - 1, '#ffffff', 1, 3);
      px(c, sx - 2, sy, r.hi);
      px(c, sx + 2, sy, r.hi);
      px(c, sx, sy - 2, r.hi);
      px(c, sx, sy + 2, r.hi);
    }
  }
  px(c, 7, 7, pal.ink, W - 14, H - 14);
  px(c, 8, 8, pal.paper, W - 16, H - 16);
  px(c, 8, 8, pal.paper2, W - 16, 1);
  px(c, 8, 8, pal.paper2, 1, H - 16);
  for (const [bx, by, dx, dy] of [
    [9, 9, 1, 1],
    [R - 2, 9, -1, 1],
    [9, B - 2, 1, -1],
    [R - 2, B - 2, -1, -1],
  ]) {
    px(c, Math.min(bx, bx + dx * 4), by, r.lo, 5, 1);
    px(c, bx, Math.min(by, by + dy * 4), r.lo, 1, 5);
  }
  const we = WIN.x + WIN.s;
  px(c, 10, 10, pal.paper3, WIN.s + 4, 1);
  px(c, 10, 10, pal.paper3, 1, WIN.s + 4);
  px(c, 11, we + 2, '#f8f2e4', WIN.s + 3, 1);
  px(c, we + 2, 11, '#f8f2e4', 1, WIN.s + 4);
  px(c, 11, 11, pal.ink, WIN.s + 2, WIN.s + 2);
  if (o.noPhoto) {
    px(c, WIN.x, WIN.y, pal.panel2, WIN.s, WIN.s);
    px(c, WIN.x, WIN.y + WIN.s - 22, '#2a2531', WIN.s, 22);
    camera(c, pal, WIN.x + (WIN.s - 22) / 2, WIN.y + 22);
    text(
      c,
      'NO PHOTO',
      WIN.x + Math.floor((WIN.s - textW('NO PHOTO')) / 2),
      WIN.y + WIN.s - 14,
      pal.mute,
    );
  } else px(c, WIN.x, WIN.y, pal.fieldLo, WIN.s, WIN.s);
  const pw = W - 20;
  const ph = 16;
  box(c, 10, PLATE, pw, ph, pal.ink);
  px(c, 11, PLATE + 1, pal.panel, pw - 2, ph - 2);
  px(c, 11, PLATE + 1, pal.panel2, pw - 2, 1);
  px(c, 11, PLATE + ph - 2, '#1d1924', pw - 2, 1);
  px(c, 11, PLATE + 2, r.mid, 2, ph - 4);
  px(c, 10 + pw - 3, PLATE + 2, r.mid, 2, ph - 4);
  px(c, 11, PLATE + 2, r.hi, 1, ph - 4);
  px(c, 10 + pw - 2, PLATE + 2, r.lo, 1, ph - 4);
  const line = PLATE + ph + 4;
  if (o.since) {
    const since = 'SINCE ' + o.since;
    text(c, since, W / 2 - Math.ceil(textW(since) / 2), line, pal.slat);
  }
  for (let x = 12; x < W - 12; x += 2) px(c, x, line + 7, pal.paper3);
  text(c, o.set, 12, line + 12, pal.slat);
  text(c, o.number, W - 12 - textW(o.number), line + 12, pal.slat);
  gem(c, pal, o.tier, Math.round((12 + textW(o.set) + W - 12 - textW(o.number)) / 2), line + 14);
}

export function paintCardTop(
  cv: HTMLCanvasElement,
  pal: CardPalette,
  o: { readonly tier: CardTier },
): void {
  const c = ctx(cv, W, H);
  if (!c) return;
  const r = rampOf(pal, o.tier);
  px(c, WIN.x, WIN.y, pal.fieldLo, WIN.s, 1);
  px(c, WIN.x, WIN.y, pal.fieldLo, 1, WIN.s);
  const bx = 3;
  const by = 3;
  const bw = 26;
  const bh = 28;
  const oct = (x: number, y: number, w: number, h: number, col: string, k: number) => {
    for (let j = 0; j < h; j++) {
      const cut = Math.max(0, k - j, k - (h - 1 - j));
      px(c, x + cut, y + j, col, w - 2 * cut, 1);
    }
  };
  oct(bx, by + 1, bw, bh, pal.ink, 4);
  oct(bx, by, bw, bh, pal.ink, 4);
  oct(bx + 1, by + 1, bw - 2, bh - 2, r.mid, 4);
  oct(bx + 1, by + 1, bw - 2, 2, r.hi, 4);
  oct(bx + 3, by + 3, bw - 6, bh - 6, pal.ink, 3);
  oct(bx + 4, by + 4, bw - 8, bh - 8, pal.panel, 2);
  px(c, bx + 6, by + 4, pal.panel2, bw - 12, 1);
  text(c, 'LV', bx + Math.floor((bw - textW('LV')) / 2), by + 6, r.hi);
}

export function pixelPhoto(cv: HTMLCanvasElement, img: HTMLImageElement): void {
  cv.width = 40;
  cv.height = 40;
  const c = cv.getContext('2d');
  if (!c) return;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - s) / 2;
  const sy = (img.naturalHeight - s) / 2;
  c.clearRect(0, 0, 40, 40);
  c.drawImage(img, sx, sy, s, s, 0, 0, 40, 40);
}

export function paintPager(
  cv: HTMLCanvasElement,
  pal: CardPalette,
  count: number,
  lit: boolean,
): void {
  const c = ctx(cv, 34, 20);
  if (!c) return;
  box(c, 0, 2, 34, 18, pal.ink);
  px(c, 1, 3, pal.slat, 32, 16);
  px(c, 1, 3, '#77707f', 32, 1);
  px(c, 1, 3, '#6c6575', 1, 16);
  px(c, 1, 17, pal.slatLo, 32, 2);
  px(c, 9, 0, pal.ink, 16, 3);
  px(c, 10, 1, pal.slatLo, 14, 2);
  px(c, 3, 5, pal.ink, 20, 11);
  px(c, 4, 6, lit ? '#c9e59a' : '#93b36b', 18, 9);
  px(c, 4, 6, lit ? '#e2f4bf' : '#a7c47f', 18, 1);
  const n = String(Math.min(99, count)).padStart(2, '0');
  text(c, n, 4 + Math.floor((18 - textW(n)) / 2), 8, '#24361a');
  px(c, 26, 5, pal.ink, 5, 5);
  px(c, 27, 6, ledTone(pal, count, lit), 3, 3);
  px(c, 27, 6, count > 0 ? '#ffd8cc' : '#8a3a46');
  px(c, 25, 12, pal.ink, 3, 3);
  px(c, 29, 12, pal.ink, 3, 3);
  px(c, 25, 12, pal.panelHi, 2, 2);
  px(c, 29, 12, pal.panelHi, 2, 2);
}
