import { R, Sprite, bayer, disc, measure, mix, shape, text } from '../street/pix';
import type { Ramp } from '../street/pix';
import { rotate } from '../casino/sprites';
import type { CashTier } from './cash-tier';
import { ell, hash, qmix } from './desk-kit';

const RUBBER = ['#3a0e14', '#6e1a20', '#a8302c', '#d85a40'];

// A generic note: engraved double border, hatched side panels, a central oval with a star,
// seals and denomination corners. Green ink ramp on a cream paper, a centre fold, one curled corner.
const BW = 56,
  BH = 24;
const bills = new Map<string, Sprite>();
function bill(denom: number, curl = true) {
  const key = denom + '|' + curl;
  const cached = bills.get(key);
  if (cached) return cached;
  const s = new Sprite(BW, BH),
    B = R.bill,
    paper = '#d9dcbc',
    paperLo = '#bcc4a0';
  s.rect(0, 0, BW, BH, paper);
  for (let y = 1; y < BH - 1; y++)
    for (let x = 1; x < BW - 1; x++) if (hash(x, y, 11) < 0.07) s.set(x, y, paperLo);
  // border: outer ink line, a guilloche band, an inner hairline
  s.hline(0, 0, BW, B[1]);
  s.hline(0, BH - 1, BW, B[1]);
  s.vline(0, 0, BH, B[1]);
  s.vline(BW - 1, 0, BH, B[1]);
  for (let x = 1; x < BW - 1; x++)
    for (const y of [1, 2, BH - 3, BH - 2]) s.set(x, y, (x + y) % 3 === 0 ? B[1] : B[2]);
  for (let y = 1; y < BH - 1; y++)
    for (const x of [1, 2, BW - 3, BW - 2]) s.set(x, y, (x + y) % 3 === 0 ? B[1] : B[2]);
  s.hline(3, 3, BW - 6, B[1]);
  s.hline(3, BH - 4, BW - 6, B[1]);
  s.vline(3, 3, BH - 6, B[1]);
  s.vline(BW - 4, 3, BH - 6, B[1]);
  // hatched side panels
  for (let y = 5; y < BH - 5; y++)
    if (y % 2 === 1) {
      s.hline(6, y, 11, B[2]);
      s.hline(BW - 17, y, 11, B[2]);
    }
  // central oval: ring, pale field, a five-point star
  const cx = BW / 2,
    cy = BH / 2;
  for (let y = 3; y < BH - 3; y++)
    for (let x = 17; x < BW - 17; x++) {
      const q = ((x + 0.5 - cx) / 10) ** 2 + ((y + 0.5 - cy) / 8) ** 2;
      if (q <= 1 && q > 0.62) s.set(x, y, B[1]);
      else if (q <= 0.62) s.set(x, y, '#e8ead0');
    }
  const STAR = ['..#..', '..#..', '#####', '.###.', '.#.#.'];
  STAR.forEach((r, j) =>
    [...r].forEach((ch, i) => {
      if (ch === '#') s.set(Math.floor(cx) - 2 + i, Math.floor(cy) - 2 + j, B[0]);
    }),
  );
  // seals and denomination corners
  disc(s, 11, BH - 7, 2.2, B[1]);
  s.set(11, BH - 8, B[3]);
  disc(s, BW - 12, 7, 2.2, B[1]);
  s.set(BW - 12, 6, B[3]);
  const d = String(denom);
  text(s, d, 5, 4, B[0], 'tiny', { alignTop: true });
  text(s, d, BW - 5 - measure(d), BH - 10, B[0], 'tiny', { alignTop: true });
  // fold down the middle: the left half a shade darker, a light crease
  for (let y = 1; y < BH - 1; y++)
    for (let x = 1; x < cx; x++) {
      const c = s.get(x, y)!;
      if (bayer(x, y) < 0.35) s.set(x, y, mix(c, '#5a6a48', 0.18));
    }
  s.vline(Math.floor(cx), 1, BH - 2, '#f2f2dc');
  // curled corner, top right: the underside of the flap and its shadow
  if (curl) {
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5 - j; i++) s.set(BW - 1 - i, j, null);
    for (let j = 0; j < 5; j++) for (let i = 0; i <= j; i++) s.set(BW - 6 + i + (5 - j), j, null);
    for (let k = 0; k < 5; k++) s.set(BW - 6 + k, 4 - k, B[1]);
    for (let j = 1; j < 5; j++) for (let i = 0; i < j; i++) s.set(BW - 5 + i, 5 - j, '#eef0d8');
    for (let j = 1; j < 5; j++) s.set(BW - 6, 5 - j + 1, paperLo);
  }
  bills.set(key, s);
  return s;
}
function stampRot(s: Sprite, src: Sprite, cx: number, by: number, deg: number) {
  const r = rotate(src, deg),
    x = Math.round(cx - r.w / 2),
    y = Math.round(by - r.h);
  s.stamp(r, x, y);
}
// A crumpled note: an irregular wad with facet creases in the same ink.
function crumpled(s: Sprite, x: number, y: number) {
  const B = R.bill;
  const pts = (i: number, j: number) => {
    const u = (i - x - 14) / 14,
      v = (j - y - 8) / 8.5;
    const r = 1 + 0.18 * Math.sin(Math.atan2(v, u) * 5 + 1);
    return u * u + v * v <= r * r;
  };
  shape(s, pts, ['#3e5c40', '#7c9670', '#b4c094', '#dfe4c2'], {
    x0: x - 4,
    y0: y - 4,
    x1: x + 34,
    y1: y + 22,
    band: 1,
  });
  for (const [a, b, c, d] of [
    [x + 4, y + 4, x + 14, y + 10],
    [x + 14, y + 10, x + 23, y + 3],
    [x + 14, y + 10, x + 12, y + 16],
    [x + 6, y + 12, x + 14, y + 10],
  ])
    s.line(a, b, c, d, '#5a7050');
  s.line(x + 15, y + 9, x + 24, y + 2, '#eef0d8');
  s.line(x + 15, y + 11, x + 22, y + 15, '#eef0d8');
  text(s, '1', x + 6, y + 5, R.bill[0], 'tiny', { alignTop: true });
  for (let i = 0; i < 6; i++) s.set(x + 6 + i * 2, y + 4 + (i % 2), B[1]);
  disc(s, x + 15, y + 9, 1.4, B[1]);
}
function coin(s: Sprite, x: number, y: number, ramp: Ramp) {
  shape(s, ell(x, y, 5, 2.6), ramp, { x0: x - 6, y0: y - 4, x1: x + 6, y1: y + 4 });
  s.hline(x - 4, y + 2, 8, ramp[0]);
  s.hline(x - 3, y - 2, 6, ramp[3]);
  s.set(x - 1, y, ramp[1]);
  s.set(x + 1, y, ramp[1]);
}
// Props that lie on the desk in front of the billfold: a front face, a lighter top face seen from above.
const NOTE = ['#3e5c40', '#8a9c78', '#c4cca4', '#e2e6c8'];
function noteTone(x: number, y: number, j: number) {
  if (j % 2) return '#a9b48e';
  if (hash(x, y, 41) < 0.12) return '#7c9670';
  return '#d3d9b6';
}
function stackFace(s: Sprite, x: number, y: number, w: number, h: number) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) s.set(x + i, y + j, noteTone(x + i, y + j, j));
  s.hline(x, y + h - 1, w, NOTE[0]);
}
// Bills folded in half and held with a red rubber band, lying on the desk.
function wad(s: Sprite, x: number, y: number) {
  shape(s, (i, j) => i >= x + 1 && i < x + 33 && j >= y && j < y + 3, NOTE, {
    x0: x,
    y0: y - 1,
    x1: x + 34,
    y1: y + 4,
    flatTop: true,
  });
  s.hline(x + 2, y, 30, NOTE[3]);
  stackFace(s, x, y + 3, 34, 9);
  for (let j = y + 3; j < y + 12; j++) s.set(x, j, NOTE[1]);
  for (const bx of [x + 8, x + 24]) {
    for (let j = y; j < y + 12; j++) {
      s.set(bx, j, RUBBER[2]);
      s.set(bx + 1, j, RUBBER[1]);
    }
    s.set(bx, y, RUBBER[3]);
  }
}
function brickTopTone(i: number, j: number) {
  if (j === 0) return NOTE[3];
  if (i >= 6 && i <= 8) return R.cream[3];
  return NOTE[2];
}
// Strapped bundles, two wide and two high, a paper strap round each, the top face lit.
function brick(s: Sprite, x: number, y: number) {
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 2; c++) {
      const bx = x + c * 16,
        by = y + 3 + r * 8;
      stackFace(s, bx, by, 15, 8);
      for (let j = by; j < by + 8; j++) {
        s.set(bx + 6, j, R.cream[3]);
        s.set(bx + 7, j, R.cream[2]);
        s.set(bx + 8, j, R.cream[1]);
      }
      s.set(bx + 7, by + 3, R.red[2]);
    }
  for (let c = 0; c < 2; c++) {
    const bx = x + c * 16;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 15; i++) s.set(bx + i, y + j, brickTopTone(i, j));
    for (let i = 2; i < 13; i += 3) s.set(bx + i, y + 1, NOTE[1]);
  }
}
function clipTone(i: number) {
  if (i === 0) return R.gold[3];
  if (i === 6) return R.gold[1];
  return R.gold[2];
}
// A gold money clip folded over a wad: the bent top of the clip on the top face, its plate down the front.
function clip(s: Sprite, x: number, y: number) {
  shape(s, (i, j) => i >= x + 1 && i < x + 27 && j >= y && j < y + 3, NOTE, {
    x0: x,
    y0: y - 1,
    x1: x + 28,
    y1: y + 4,
    flatTop: true,
  });
  s.hline(x + 2, y, 24, NOTE[3]);
  stackFace(s, x, y + 3, 28, 8);
  for (let j = y + 3; j < y + 10; j++) {
    s.set(x, j, NOTE[2]);
    s.set(x + 1, j, NOTE[3]);
  }
  const cx0 = x + 11,
    G = R.gold;
  for (let i = 0; i < 7; i++) {
    s.set(cx0 + i, y, G[3]);
    s.set(cx0 + i, y + 1, G[2]);
    s.set(cx0 + i, y + 2, G[3]);
  }
  for (let j = y + 3; j < y + 10; j++) for (let i = 0; i < 7; i++) s.set(cx0 + i, j, clipTone(i));
  s.hline(cx0, y + 10, 7, G[0]);
  s.set(cx0 + 2, y + 5, '#fff4c0');
  s.set(cx0 + 2, y + 6, G[3]);
}

// A thick leather bifold opened like a book and standing on the desk. The spine dips in the middle, each half
// bulges a little, the outer corners are rounded and rubbed. The bills sit in the money pocket between the back
// shell and the front lining, so the lining's lip overlaps their bottoms with a dark gap in between.
const FW = 132,
  FH = 44;
const HIDE = R.hide;
function fold(cx: number, by: number) {
  const half = FW / 2,
    x0 = cx - half,
    x1 = cx + half;
  const u = (x: number) => Math.abs(x + 0.5 - cx) / half;
  const bulge = (x: number) => Math.sin(Math.PI * Math.min(1, u(x)));
  const dip = (x: number) => {
    const d = Math.abs(x + 0.5 - cx);
    return d < 10 ? Math.round((10 - d) * 0.5) : 0;
  };
  const corner = (x: number) => {
    const e = Math.min(x - x0, x1 - 1 - x);
    return e < 6 ? [5, 3, 2, 1, 1, 0][e] : 0;
  };
  return {
    x0,
    x1,
    corner,
    top: (x: number) => by - FH - Math.round(3 * bulge(x)) + dip(x),
    bot: (x: number) => by + Math.round(1.6 * bulge(x)) - (Math.abs(x + 0.5 - cx) < 5 ? 2 : 0),
  };
}
// The back shell of the money pocket, seen behind the bills.
function billfoldBack(s: Sprite, cx: number, by: number) {
  const F = fold(cx, by),
    D = HIDE.map((c) => mix(c, '#100818', 0.3));
  for (let x = F.x0 + 3; x < F.x1 - 3; x++) {
    const t = F.top(x) - 4 + (F.corner(x) > 1 ? 1 : 0);
    s.set(x, t, D[3]);
    s.set(x, t + 1, D[2]);
    s.set(x, t + 2, D[1]);
    s.set(x, t + 3, '#120a10');
    s.set(x, t + 4, '#0c070c');
  }
}
// Shadow of the pocket falling on the bottoms of the bills just above the lip.
function pocketShade(s: Sprite, cx: number, by: number) {
  const F = fold(cx, by);
  for (let x = F.x0 + 3; x < F.x1 - 3; x++)
    for (let k = 1; k <= 4; k++) {
      const y = F.top(x) - k,
        c = s.get(x, y);
      if (c && c !== '#120a10' && c !== '#0c070c') s.set(x, y, mix(c, '#140a10', 0.55 - k * 0.11));
    }
}
function rimTone(edge: number, left: boolean, L: Ramp, Rr: Ramp) {
  if (edge === 0) return '#140a10';
  if (edge === 1) return left ? mix(L[3], '#d8a878', 0.25) : Rr[1];
  return left ? L[3] : Rr[2];
}
function pocketTone(x: number, y: number, lip: number, ly: number, L: Ramp) {
  if (y === lip) return mix(L[3], '#e0b484', 0.2);
  if (y === lip + 1) return L[3];
  if (y - ly > 10 && bayer(x, y) < 0.35) return L[1];
  if (hash(x, y, 29) < 0.05) return L[1];
  return L[2];
}
function billfoldFront(s: Sprite, cx: number, by: number) {
  const F = fold(cx, by),
    thread = '#c9a36c';
  const L = HIDE,
    Rr = HIDE.map((c) => mix(c, '#120a1a', 0.22));
  for (let x = F.x0; x < F.x1; x++) {
    const left = x < cx,
      P = left ? L : Rr,
      t = F.top(x) + F.corner(x),
      b = F.bot(x) - F.corner(x);
    const toSpine = Math.abs(x + 0.5 - cx),
      edge = Math.min(x - F.x0, F.x1 - 1 - x);
    for (let y = t; y <= b; y++) {
      let c = P[2];
      if (y - t < 2) c = P[3];
      else if (b - y < 2) c = P[1];
      else if (y - t < 5 && bayer(x, y) < 0.5) c = P[3];
      else if (b - y < 6 && bayer(x, y) < 0.45) c = P[1];
      // pebble grain, a dark pore with a lit rim above it
      const g = hash(Math.floor(x / 2), Math.floor(y / 2), 23);
      if (c === P[2] && g < 0.1 && (x + y) % 2 === 0) c = P[1];
      if (c === P[2] && g > 0.93 && (x & 1) === 0 && (y & 1) === 0) c = mix(P[2], P[3], 0.5);
      // deeper toward the spine
      if (toSpine < 9) c = qmix(c, '#100810', ((9 - toSpine) / 9) * 0.45, x, y);
      // the thickness of the leather at the outer edges, rubbed lighter at the rim
      if (edge < 3) c = rimTone(edge, left, L, Rr);
      s.set(x, y, c);
    }
    s.set(x, t - 1, '#140a10');
  }
  // the spine: a dark crease
  for (let y = F.top(cx) + 1; y <= F.bot(cx) - 1; y++) {
    s.set(cx - 1, y, '#1a0e12');
    s.set(cx, y, '#0e070c');
  }
  // the money pocket lip: a rolled edge with stitching following it
  for (let x = F.x0 + 3; x < F.x1 - 3; x++) {
    if (Math.abs(x + 0.5 - cx) < 2) continue;
    const t = F.top(x) + F.corner(x),
      P = x < cx ? L : Rr;
    s.set(x, t, mix(P[3], '#e0b484', 0.3));
    s.set(x, t + 1, P[3]);
    s.set(x, t + 2, P[1]);
    if ((x & 1) === 0 && Math.abs(x + 0.5 - cx) > 4 && Math.min(x - F.x0, F.x1 - 1 - x) > 4)
      s.set(x, t + 4, x < cx ? thread : mix(thread, Rr[1], 0.3));
  }
  // left half: three stacked card pockets, only the top few pixels of each card show above its lip
  const px0 = F.x0 + 8,
    px1 = cx - 7,
    cards: readonly (readonly [Ramp, number])[] = [
      [R.red, 6],
      [R.denim, 14],
      [R.gold, 3],
    ];
  const mid = Math.round((px0 + px1) / 2);
  const notch = (x: number) => {
    const d = Math.abs(x - mid);
    if (d >= 7) return 0;
    return d < 4 ? 2 : 1;
  };
  for (let k = 0; k < 3; k++) {
    const ly = F.top(px0) + 13 + k * 8,
      [C, inset] = cards[k],
      cx0 = px0 + inset,
      cw = 34;
    for (let x = cx0; x < cx0 + cw; x++) {
      const e = Math.min(x - cx0, cx0 + cw - 1 - x),
        top = ly - 4 + (e === 0 ? 1 : 0);
      s.set(x, top, e === 0 ? C[1] : C[3]);
      for (let y = top + 1; y < ly + 3; y++) s.set(x, y, e === 0 ? C[1] : C[2]);
    }
    for (let x = cx0 + 4; x < cx0 + 14; x++) s.set(x, ly - 2, k === 2 ? R.gold[3] : '#e8e0d0');
    // the pocket face with a thumb notch in its rolled lip, the shadow it throws on the card behind
    for (let x = px0; x < px1; x++) {
      const lip = ly + notch(x),
        bot = F.bot(x) - 4;
      s.set(x, lip - 1, mix(s.get(x, lip - 1) || L[1], '#140a10', 0.5));
      for (let y = lip; y < bot; y++) s.set(x, y, pocketTone(x, y, lip, ly, L));
      if ((x & 1) === 1 && x > px0 + 1 && x < px1 - 2) s.set(x, lip + 3, mix(thread, L[2], 0.25));
    }
    for (let y = ly + 3; y < F.bot(px0) - 5; y += 2) {
      s.set(px0 + 1, y, mix(thread, L[2], 0.25));
      s.set(px1 - 2, y, mix(thread, L[2], 0.25));
    }
    s.vline(px0 - 1, ly, F.bot(px0) - 4 - ly, L[1]);
    s.vline(px1, ly, F.bot(px1) - 4 - ly, '#1a0e12');
  }
  // right half: a clear ID window in a stitched leather surround, a faceless card behind it, a glare
  const wx0 = cx + 9,
    wx1 = F.x1 - 9,
    wt = F.top(wx0) + 10,
    wb = wt + 17;
  for (let x = wx0 - 2; x <= wx1 + 1; x++) {
    s.set(x, wt - 2, Rr[3]);
    s.set(x, wb + 2, Rr[1]);
    if ((x & 1) === 0) {
      s.set(x, wt - 4, mix(thread, Rr[1], 0.3));
      s.set(x, wb + 4, mix(thread, Rr[1], 0.3));
    }
  }
  for (let y = wt - 4; y <= wb + 4; y += 2) {
    s.set(wx0 - 4, y, mix(thread, Rr[1], 0.3));
    s.set(wx1 + 3, y, mix(thread, Rr[1], 0.3));
  }
  for (let x = wx0; x < wx1; x++) {
    const i = x - wx0;
    s.set(x, wt - 1, '#140a10');
    for (let y = wt; y <= wb; y++) {
      const r = y - wt;
      let c = '#b6b0a0';
      if (r >= 3 && r <= 5) c = '#4d6d8c';
      if (r >= 9 && r <= 13 && i >= wx1 - wx0 - 14 && i < wx1 - wx0 - 6)
        c = r === 9 ? R.gold[3] : R.gold[2];
      if ((r === 9 || r === 12 || r === 15) && i > 3 && i < wx1 - wx0 - 18 - (r === 12 ? 8 : 0))
        c = '#77736a';
      if ((i - r + 40) % 26 < 3) c = mix(c, '#ffffff', 0.35);
      s.set(x, y, c);
    }
  }
  for (let y = wt - 1; y <= wb; y++) {
    s.set(wx0 - 1, y, '#140a10');
    s.set(wx1, y, Rr[3]);
  }
  // wear: rubbed corners and one soft crease on the right half
  for (const [ex, ey] of [
    [F.x0 + 3, F.top(F.x0 + 3) + 3],
    [F.x1 - 5, F.top(F.x1 - 5) + 3],
    [F.x0 + 3, F.bot(F.x0 + 3) - 4],
    [F.x1 - 5, F.bot(F.x1 - 5) - 4],
  ])
    for (let k = 0; k < 5; k++)
      s.set(
        ex + Math.floor(hash(k, ex, 3) * 3),
        ey + Math.floor(hash(k, ey, 5) * 2),
        mix(HIDE[3], '#d8a878', 0.35),
      );
  for (let k = 0; k < 8; k++) s.set(F.x1 - 30 + k, F.bot(F.x1 - 30) - 6 - (k >> 2), Rr[1]);
  return F;
}
// Closed and lying flat: the shut billfold for the room while the wallet is being set up.
function billfoldShut(s: Sprite, cx: number, by: number) {
  const hide = R.hide,
    x0 = cx - 46,
    w = 92,
    top = by - 16;
  shape(
    s,
    (i, j) =>
      i >= x0 &&
      i < x0 + w &&
      j >= top &&
      j <= by &&
      !((i - x0 < 2 || x0 + w - 1 - i < 2) && (j - top < 2 || by - j < 2)),
    hide,
    { x0: x0 - 1, y0: top - 1, x1: x0 + w + 1, y1: by + 1, band: 1 },
  );
  for (let x = x0 + 2; x < x0 + w - 2; x++) {
    s.set(x, top, hide[3]);
    s.set(x, by - 6, hide[3]);
    s.set(x, by - 5, hide[1]);
    s.set(x, by - 4, hide[0]);
    s.set(x, by - 3, hide[1]);
  }
  for (let x = x0 + 4; x < x0 + w - 4; x += 2) {
    s.set(x, top + 2, '#d9b47a');
    s.set(x, by - 8, mix('#d9b47a', hide[2], 0.3));
  }
  for (let y = top + 3; y < by - 8; y += 2) {
    s.set(x0 + 3, y, '#d9b47a');
    s.set(x0 + w - 4, y, '#d9b47a');
  }
  for (let k = 0; k < 7; k++)
    s.set(
      x0 + 2 + Math.floor(hash(k, 1, 8) * 6),
      top + 1 + Math.floor(hash(k, 2, 8) * 4),
      mix(hide[3], '#e0b080', 0.4),
    );
  s.vline(x0 + 30, top + 4, 7, hide[1]);
  s.vline(x0 + 62, top + 5, 5, hide[1]);
}
function moth(s: Sprite, x: number, y: number) {
  const M = ['#3a3028', '#6a5a48', '#9a8a70', '#c4b494'];
  const wing = ['.###......', '#####.....', '######....', '.######...', '..#####...'];
  wing.forEach((r, j) =>
    [...r].forEach((ch, i) => {
      if (ch !== '#') return;
      const c = (i + j) % 3 === 0 ? M[1] : M[2];
      s.set(x - 1 - i, y + j, c);
      s.set(x + 1 + i, y + j, c);
    }),
  );
  s.vline(x, y, 6, M[0]);
  s.set(x, y - 1, M[0]);
  s.set(x - 2, y - 2, M[0]);
  s.set(x + 2, y - 2, M[0]);
  s.set(x - 3, y - 3, M[0]);
  s.set(x + 3, y - 3, M[0]);
  s.set(x - 4, y + 1, M[3]);
  s.set(x + 4, y + 1, M[3]);
  s.set(x - 5, y + 2, M[0]);
  s.set(x + 5, y + 2, M[0]);
}

const FANS: Record<CashTier | 'shut', readonly (readonly [number, number, number, number])[]> = {
  empty: [],
  crumbs: [],
  shut: [],
  start: [
    [-16, -6, 20, 14],
    [14, 5, 20, 11],
  ],
  fat: [
    [-38, -14, 50, 10],
    [-20, -7, 20, 6],
    [0, 0, 100, 3],
    [20, 7, 50, 6],
    [38, 14, 100, 10],
  ],
  wad: [
    [-44, -18, 20, 9],
    [-27, -11, 50, 5],
    [-9, -4, 100, 2],
    [9, 4, 100, 2],
    [27, 11, 50, 5],
    [44, 18, 100, 9],
  ],
  brick: [
    [-46, -21, 100, 10],
    [-31, -14, 100, 6],
    [-16, -7, 50, 3],
    [0, 0, 100, 1],
    [16, 7, 100, 3],
    [31, 14, 50, 6],
    [46, 21, 100, 10],
  ],
};
export function cash(s: Sprite, cx: number, by: number, tier: CashTier | 'shut') {
  if (tier === 'shut') {
    billfoldShut(s, cx, by);
    return;
  }
  billfoldBack(s, cx, by);
  const F = fold(cx, by);
  // bills stand in the money pocket: [x offset, degrees, denomination, how deep they sit below the lip]
  for (const [dx, deg, den, sink] of FANS[tier])
    stampRot(s, bill(den), cx + dx, F.top(cx + dx) + sink + 3, deg);
  if (tier === 'crumbs') crumpled(s, cx + 10, F.top(cx + 24) - 8);
  pocketShade(s, cx, by);
  billfoldFront(s, cx, by);
  if (tier === 'empty') moth(s, cx + 34, F.top(cx + 34) + 34);
  // props on the desk in front of the billfold, each with its own shadow in the room layer (cashFloor)
  if (tier === 'wad') wad(s, cx + 34, by - 8);
  if (tier === 'brick') {
    brick(s, cx - 76, by - 16);
    clip(s, cx + 42, by - 7);
  }
  if (tier === 'crumbs') {
    coin(s, cx + 40, by + 2, R.gold);
    coin(s, cx + 52, by + 1, R.grey);
  }
}
export function cashFloor(s: Sprite, cx: number, by: number, tier: CashTier) {
  const shade = (x0: number, x1: number, y: number) => {
    for (let j = 0; j < 3; j++)
      for (let x = x0 + j; x < x1 + 5; x++) {
        const Y = y + j,
          c = s.get(x, Y);
        if (c && bayer(x, Y) < 0.8 - j * 0.2) s.set(x, Y, mix(c, '#06030a', 0.55));
      }
  };
  if (tier === 'wad') shade(cx + 34, cx + 68, by + 4);
  if (tier === 'brick') {
    shade(cx - 76, cx - 45, by + 3);
    shade(cx + 42, cx + 70, by + 4);
  }
}
