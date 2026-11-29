import { INK, R, Sprite, bayer, box, cylH, disc, mix, shape } from '../street/pix';
import type { Col, Ramp } from '../street/pix';
import { hash } from './desk-kit';
import { tapeLines } from './tape-lines';
import type { TapeInk } from './tape-lines';

const GLYPHS: Record<string, readonly string[]> = {
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.....', '..#..', '.#...'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '%': ['##...', '##..#', '...#.', '..#..', '.#...', '#..##', '...##'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};
const DOT_W = 6;
const dotWidth = (str: string) => str.length * DOT_W - 1;
// Ribbon ink: most dots full, a few faded, so it reads as struck by pins rather than drawn.
function dots(s: Sprite, str: string, x: number, y: number, ink: Col, faded: Col) {
  [...str].forEach((ch, k) => {
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 5; i++)
        if (g[j][i] === '#') {
          const X = x + k * DOT_W + i,
            Y = y + j;
          s.set(X, Y, hash(X, Y, 7) < 0.16 ? faded : ink);
        }
  });
}

export const MW = 104,
  KEY_X = 11,
  KEY_Y = 8;
function keySprite(cap: Ramp) {
  const k = new Sprite(10, 7);
  k.rect(0, 0, 10, 7, INK);
  k.rect(1, 1, 8, 3, cap[2]);
  k.hline(1, 1, 8, cap[3]);
  k.set(8, 2, cap[1]);
  k.set(8, 3, cap[1]);
  k.rect(1, 4, 8, 2, cap[1]);
  k.hline(1, 5, 8, mix(cap[0], INK, 0.3));
  return k;
}
const KEYS = { digit: keySprite(R.keycap), fn: keySprite(R.grey), red: keySprite(R.red) };
const SEG: Record<string, readonly (readonly [number, number])[]> = {
  a: [
    [1, 0],
    [2, 0],
  ],
  b: [
    [3, 1],
    [3, 2],
  ],
  c: [
    [3, 4],
    [3, 5],
  ],
  d: [
    [1, 6],
    [2, 6],
  ],
  e: [
    [0, 4],
    [0, 5],
  ],
  f: [
    [0, 1],
    [0, 2],
  ],
  g: [
    [1, 3],
    [2, 3],
  ],
};
const SEG_MAP: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  ' ': '',
};
function segDigit(s: Sprite, x: number, y: number, ch: string, on: string, ghost: string) {
  for (const [k, pts] of Object.entries(SEG)) {
    const lit = (SEG_MAP[ch] ?? '').includes(k);
    for (const [i, j] of pts) s.set(x + i, y + j, lit ? on : ghost);
  }
}
export function machine(
  s: Sprite,
  cx: number,
  by: number,
  turnover: number | null,
  tapeOn: boolean,
): { slotY: number } {
  const B = R.beige,
    x0 = cx - MW / 2,
    side = 9;
  const front = by - 9,
    deckBack = front - 42;
  // right side face in shadow, giving the depth of the three-quarter view
  shape(
    s,
    (i, j) =>
      i >= x0 + MW &&
      i < x0 + MW + side &&
      j >= deckBack + 6 - (i - x0 - MW) * 0.6 &&
      j <= by - (i - x0 - MW) * 0.6,
    B.map((c) => mix(c, '#100a14', 0.4)),
    { x0: x0 + MW - 1, y0: deckBack - 2, x1: x0 + MW + side + 1, y1: by + 1 },
  );
  // the top deck sloping back, a front bevel band, rubber feet
  box(s, x0, deckBack, MW, front - deckBack, B, { band: 1, flatTop: true });
  for (let j = deckBack + 1; j < front; j++)
    for (let i = x0 + 2; i < x0 + MW - 2; i++)
      if (bayer(i, j) < 0.08 + (j - deckBack) / 600) s.set(i, j, B[1]);
  s.hline(x0, deckBack, MW, B[3]);
  box(s, x0 - 1, front, MW + 2, by - front, B, { band: 1 });
  s.hline(x0 - 1, front, MW + 2, B[3]);
  s.hline(x0, front + 1, MW, mix(B[3], B[2], 0.5));
  for (let i = x0 + 4; i < x0 + MW - 4; i += 4) s.set(i, front + 5, B[1]);
  box(s, x0 + 4, by, 10, 2, R.black, {});
  box(s, x0 + MW - 14, by, 10, 2, R.black, {});
  // keyboard: five rows of four, then the function column with a tall plus key, all on one pitch
  const kx = x0 + 8,
    ky = deckBack + 15;
  s.rect(kx - 2, ky - 2, KEY_X * 6 + 3, KEY_Y * 5 + 3, B[1]);
  s.hline(kx - 2, ky + KEY_Y * 5 + 1, KEY_X * 6 + 3, B[3]);
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 4; c++)
      s.stamp(r === 0 ? KEYS.fn : KEYS.digit, kx + c * KEY_X, ky + r * KEY_Y);
  for (let r = 0; r < 5; r++) {
    if (r === 2) continue;
    const tall = r === 3,
      k = r === 4 ? KEYS.red : KEYS.fn;
    if (tall) {
      const t = new Sprite(10, 15);
      t.rect(0, 0, 10, 15, INK);
      t.rect(1, 1, 8, 11, R.grey[2]);
      t.hline(1, 1, 8, R.grey[3]);
      t.rect(1, 12, 8, 2, R.grey[1]);
      t.vline(8, 2, 10, R.grey[1]);
      s.stamp(t, kx + 4 * KEY_X, ky + 2 * KEY_Y);
    } else s.stamp(k, kx + 4 * KEY_X, ky + r * KEY_Y);
  }
  for (let r = 0; r < 5; r++) s.stamp(KEYS.fn, kx + 5 * KEY_X, ky + r * KEY_Y);
  // legends: a few marks, level on each cap
  const mark = (x: number, y: number, m: readonly string[]) =>
    m.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch === '#') s.set(x + i, y + j, '#3a3530');
      }),
    );
  mark(kx + 4 * KEY_X + 3, ky + 2 * KEY_Y + 4, ['.#.', '###', '.#.']);
  mark(kx + 4 * KEY_X + 3, ky + KEY_Y + 2, ['...', '###', '...']);
  for (let r = 1; r < 5; r++)
    for (let c = 0; c < 4; c++) {
      s.set(kx + c * KEY_X + 4, ky + r * KEY_Y + 2, '#8a8070');
      s.set(kx + c * KEY_X + 5, ky + r * KEY_Y + 2, '#8a8070');
    }
  // right of the keys: the lever slot and a dial
  const rx = kx + KEY_X * 6 + 4;
  s.rect(rx, ky, 9, KEY_Y * 5 - 2, B[1]);
  s.vline(rx + 4, ky + 2, KEY_Y * 5 - 6, '#1a1410');
  disc(s, rx + 4, ky + 6, 3, R.grey[1]);
  disc(s, rx + 4, ky + 6, 2, R.grey[3]);
  // LCD in a dark bezel across the back of the deck, segment digits of the turnover with ghosts
  const lx = x0 + 8,
    ly = deckBack + 3,
    lw = MW - 16;
  s.rect(lx - 1, ly - 1, lw + 2, 11, '#14100e');
  s.rect(lx, ly, lw, 9, R.lcd[3]);
  s.hline(lx, ly, lw, R.lcd[2]);
  const digits = turnover === null ? '' : String(Math.min(99999999, turnover));
  const cells = 12;
  for (let k = 0; k < cells; k++) {
    const ch = digits[digits.length - cells + k] || ' ';
    segDigit(s, lx + 3 + k * 6, ly + 1, ch, '#1e2a18', mix(R.lcd[3], R.lcd[2], 0.6));
  }
  // the paper roll on its arms behind, and the tear bar where the tape leaves
  const rollY = deckBack - 14;
  box(s, cx - 34, rollY + 4, 4, 14, R.grey, { band: 1 });
  box(s, cx + 30, rollY + 4, 4, 14, R.grey, { band: 1 });
  if (tapeOn) {
    cylH(s, cx - 30, rollY, 60, 12, R.paper);
    for (const ex of [cx - 31, cx + 29]) {
      s.vline(ex, rollY + 1, 10, R.paper[1]);
      s.vline(ex + 1, rollY + 2, 8, R.paper[0]);
    }
    disc(s, cx - 30, rollY + 6, 1.6, R.grey[1]);
    disc(s, cx + 30, rollY + 6, 1.6, R.grey[1]);
  } else disc(s, cx, rollY + 6, 2, R.grey[1]);
  box(s, cx - 44, deckBack - 4, 88, 5, R.grey, { band: 1 });
  for (let i = cx - 42; i < cx + 42; i += 2) s.set(i, deckBack - 5, R.grey[3]);
  return { slotY: deckBack - 3 };
}

const TAPE_W = 88,
  PITCH = 9;
const TAPE_INK: Record<TapeInk, readonly [string, string]> = {
  ink: ['#2a2440', '#6a6480'],
  grey: ['#5a5468', '#8a8494'],
  red: ['#a8282e', '#d0706a'],
};
export function tape(s: Sprite, cx: number, slotY: number, turnover: number): void {
  const lines = tapeLines(turnover),
    x0 = cx - TAPE_W / 2;
  // extra paper below the slot so a feed can rise one line without showing the end
  const h = lines.length * PITCH + 14,
    top = slotY - h,
    bottom = slotY + PITCH + 2;
  const P = ['#bfb49c', '#d8ceb6', '#ece4d0', '#f6f0e0'];
  for (let y = top; y < bottom; y++)
    for (let x = x0; x < x0 + TAPE_W; x++) {
      let c = P[2];
      if (x === x0) c = P[3];
      else if (x >= x0 + TAPE_W - 2) c = P[1];
      if (hash(x, y, 31) < 0.05) c = P[1];
      else if (hash(x, y, 33) < 0.03) c = P[3];
      s.set(x, y, c);
    }
  // the curl at the top, rolling back
  for (let i = 0; i < TAPE_W; i++) {
    s.set(x0 + i, top - 1, P[3]);
    s.set(x0 + i, top - 2, P[2]);
    s.set(x0 + i, top - 3, P[1]);
    s.set(x0 + i, top, P[0]);
    s.set(x0 + i, top + 1, P[1]);
  }
  s.set(x0, top - 2, null);
  s.set(x0 + TAPE_W - 1, top - 2, null);
  let y = top + 6;
  for (const l of lines) {
    if (l.kind === 'rule') {
      for (let x = x0 + 4; x < x0 + TAPE_W - 4; x += 3) {
        s.set(x, y + 3, '#8a8494');
        s.set(x + 1, y + 3, '#8a8494');
      }
      y += PITCH - 3;
      continue;
    }
    if (l.kind === 'bar') {
      const segs = 8,
        on = Math.round(l.share * segs);
      for (let k = 0; k < segs; k++)
        for (let j = 0; j < 5; j++)
          for (let i = 0; i < 4; i++) {
            const X = x0 + 4 + k * 5 + i,
              Y = y + 1 + j;
            if ((i + j) % 2 === 0) s.set(X, Y, k < on ? TAPE_INK.ink[0] : '#c0b8a4');
          }
      dots(s, l.pct, x0 + TAPE_W - 5 - dotWidth(l.pct), y, TAPE_INK.ink[0], TAPE_INK.ink[1]);
      y += PITCH;
      continue;
    }
    const [c0, c1] = TAPE_INK[l.ink];
    if (l.a) dots(s, l.a, x0 + 4, y, c0, c1);
    if (l.b) dots(s, l.b, x0 + TAPE_W - 5 - dotWidth(l.b), y, c0, c1);
    y += PITCH;
  }
}
