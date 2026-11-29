import { R, bayer, box, disc, measure, mix, shape, text } from '../street/pix';
import type { Ramp, Sprite } from '../street/pix';
import { hash, rivet } from './desk-kit';

// Gunmetal cash box seen front-on and a little from above: lid top, lid front, body, right side.
export const BOX_W = 92;

function lidSideTone(j: number, top: number, back: boolean, LS: Ramp) {
  if (j === top) return LS[3];
  if (back) return LS[1];
  return LS[2];
}
function bodySideTone(j: number, top: number, bottom: number, back: boolean, BS: Ramp) {
  if (j === top) return BS[3];
  if (j === bottom) return BS[0];
  if (back) return BS[1];
  return BS[2];
}

export function lockbox(s: Sprite, cx: number, by: number, open: boolean, held: boolean) {
  const S = R.gunmetal,
    hi = '#a9b6c8',
    x0 = cx - BOX_W / 2,
    side = 7;
  const bodyTop = by - 30,
    lidTop = bodyTop - 11,
    topFace = lidTop - 8;
  // right side faces, receding on the same slope as the lid top (2 rows up per pixel back): the lid's side,
  // a dark seam on the lid line, then the body's side in deeper shadow
  const LS = S.map((c) => mix(c, '#05040a', 0.18)),
    BS = S.map((c) => mix(c, '#05040a', 0.35));
  for (let k = 0; k <= 4; k++) {
    const i = x0 + BOX_W + k,
      back = k === 4,
      seam = bodyTop - 1 - 2 * k;
    const top = open ? bodyTop - 2 * k : lidTop - 2 * k;
    for (let j = top; j <= by - 2 * k; j++) {
      let c: string;
      if (!open && j < seam) c = lidSideTone(j, top, back, LS);
      else if (!open && j === seam) c = '#0a0810';
      else c = bodySideTone(j, top, by - 2 * k, back, BS);
      s.set(i, j, c);
    }
  }
  // body front with a vertical bevel, rivets in each corner, scratches and two dents
  box(s, x0, bodyTop, BOX_W, by - bodyTop + 1, S, { band: 1 });
  s.vline(x0 + 1, bodyTop + 1, by - bodyTop - 1, S[3]);
  for (let j = bodyTop + 3; j < by - 2; j++) if (bayer(x0, j) < 0.5) s.set(x0 + 2, j, S[3]);
  for (const [rx, ry] of [
    [x0 + 4, bodyTop + 3],
    [x0 + BOX_W - 6, bodyTop + 3],
    [x0 + 4, by - 5],
    [x0 + BOX_W - 6, by - 5],
  ])
    rivet(s, rx, ry, [S[0], S[1], S[3], hi]);
  for (const [sx, sy, len] of [
    [x0 + 14, by - 12, 9],
    [x0 + 60, bodyTop + 8, 6],
    [x0 + 70, by - 9, 11],
  ])
    for (let k = 0; k < len; k++) s.set(sx + k, sy - Math.floor(k / 4), mix(S[3], hi, 0.5));
  for (const [dx, dy] of [
    [x0 + 22, bodyTop + 14],
    [x0 + 78, bodyTop + 19],
  ]) {
    s.set(dx, dy, S[0]);
    s.set(dx + 1, dy, S[0]);
    s.set(dx, dy + 1, S[3]);
    s.set(dx + 1, dy + 1, S[3]);
  }
  // an embossed panel pressed into the front, lit on top and left
  const ex0 = x0 + 9,
    ex1 = x0 + BOX_W - 10,
    ey0 = bodyTop + 7,
    ey1 = by - 13;
  for (let j = ey0; j <= ey1; j++)
    for (let i = ex0; i <= ex1; i++) {
      if (bayer(i, j) < ((j - ey0) / (ey1 - ey0)) * 0.5) s.set(i, j, S[1]);
    }
  s.hline(ex0, ey0, ex1 - ex0, hi);
  s.vline(ex0, ey0, ey1 - ey0, S[3]);
  s.hline(ex0 + 1, ey1, ex1 - ex0, S[0]);
  s.vline(ex1, ey0 + 1, ey1 - ey0, S[0]);
  for (let j = by - 11; j < by - 1; j++)
    for (let i = x0 + 2; i < x0 + BOX_W - 1; i++) if (bayer(i, j) < 0.35) s.set(i, j, S[1]);
  // a recessed label frame low on the front
  s.hline(x0 + 26, by - 8, 40, S[0]);
  s.hline(x0 + 26, by - 4, 40, S[3]);
  s.vline(x0 + 26, by - 8, 4, S[0]);
  s.vline(x0 + 65, by - 8, 5, S[3]);
  if (!open) {
    // lid: top face, front band wider by one pixel each side, a folding handle and two hinges at the back
    shape(
      s,
      (i, j) =>
        j >= topFace &&
        j < lidTop &&
        i >= x0 + (lidTop - j) * 0.5 - 1 &&
        i < x0 + BOX_W + 1 + (lidTop - j) * 0.5,
      S,
      { x0: x0 - 2, y0: topFace - 1, x1: x0 + BOX_W + side + 6, y1: lidTop + 1, flatTop: true },
    );
    for (let j = topFace; j < lidTop; j++)
      for (let i = x0; i < x0 + BOX_W + side + 4; i++) {
        const c = s.get(i, j);
        if (c === S[2]) s.set(i, j, bayer(i, j) < 0.3 ? S[3] : S[2]);
      }
    s.hline(x0 + 4, topFace, BOX_W - 2, hi);
    box(s, x0 - 1, lidTop, BOX_W + 2, 11, S, { band: 1 });
    s.hline(x0 - 1, lidTop, BOX_W + 2, hi);
    s.hline(x0, lidTop + 10, BOX_W, S[0]);
    for (let i = x0 + 6; i < x0 + BOX_W - 6; i += 10)
      rivet(s, i, lidTop + 4, [S[0], S[1], S[3], hi]);
    for (const hx of [x0 + 14, x0 + BOX_W - 22]) {
      box(s, hx, topFace - 2, 9, 3, S, { band: 1 });
      s.hline(hx + 1, topFace - 2, 7, hi);
    }
    // handle: two posts and a bar, standing up
    const hx0 = cx - 15,
      hy = topFace - 5;
    box(s, hx0, hy + 1, 3, 5, S, { band: 1 });
    box(s, hx0 + 27, hy + 1, 3, 5, S, { band: 1 });
    box(s, hx0, hy - 1, 30, 3, S, { band: 1 });
    s.hline(hx0 + 1, hy - 1, 28, hi);
    // hasp and padlock, brass with a steel shackle and a keyhole
    const px = cx,
      py = lidTop + 6;
    box(s, px - 4, lidTop + 2, 8, 12, R.steel, { band: 1 });
    s.set(px - 3, lidTop + 3, R.steel[3]);
    s.set(px + 2, lidTop + 3, R.steel[3]);
    padlock(s, px, py + 4, false);
    if (held) tag(s, px + 9, py + 10, ['HELD FOR', 'BIDS AND', 'ENTRY FEES']);
  } else {
    // lid swung back on its hinges: the underside, foreshortened and turned away from the lamp
    const ly0 = bodyTop - 22,
      D = S.map((c) => mix(c, '#06050c', 0.3));
    box(s, x0 + 2, ly0, BOX_W - 4, 18, D, { band: 1 });
    for (let j = ly0 + 2; j < ly0 + 16; j++)
      for (let i = x0 + 4; i < x0 + BOX_W - 4; i++)
        s.set(i, j, bayer(i, j) < 0.2 + (j - ly0) / 50 ? D[1] : D[2]);
    s.hline(x0 + 4, ly0 + 16, BOX_W - 8, D[0]);
    s.hline(x0 + 8, ly0 + 4, BOX_W - 16, D[0]);
    s.vline(x0 + 8, ly0 + 4, 9, D[0]);
    s.hline(x0 + 9, ly0 + 13, BOX_W - 17, D[3]);
    s.vline(x0 + BOX_W - 9, ly0 + 5, 9, D[3]);
    for (const rx of [cx - 15, cx + 13]) rivet(s, rx, ly0 + 7, [D[0], D[1], D[3], S[3]]);
    for (let i = x0 + 6; i < x0 + BOX_W - 6; i += 10)
      rivet(s, i, ly0 + 1, [D[0], D[1], D[3], S[3]]);
    box(s, cx - 15, ly0 - 3, 30, 3, S, { band: 1 });
    s.hline(cx - 14, ly0 - 3, 28, hi);
    for (const hx of [x0 + 14, x0 + BOX_W - 22]) {
      box(s, hx, bodyTop - 4, 9, 4, S, { band: 1 });
      s.hline(hx + 1, bodyTop - 4, 7, hi);
    }
    // the open mouth: dark inside, a coin tray with five even compartments, empty
    s.rect(x0 + 1, bodyTop - 1, BOX_W - 2, 2, S[3]);
    const ty = bodyTop + 1;
    s.rect(x0 + 3, ty, BOX_W - 6, 9, '#0b0a12');
    const cw = Math.floor((BOX_W - 8) / 5);
    for (let k = 0; k < 5; k++) {
      const tx = x0 + 4 + k * cw;
      s.rect(tx + 1, ty + 2, cw - 2, 6, '#1d2230');
      s.hline(tx + 1, ty + 2, cw - 2, '#0b0a12');
      s.hline(tx + 1, ty + 7, cw - 2, S[2]);
      s.vline(tx, ty + 1, 8, S[3]);
    }
    s.vline(x0 + 4 + 5 * cw, ty + 1, 8, S[3]);
    s.hline(x0 + 3, ty + 9, BOX_W - 6, S[3]);
    // the hasp staple on the front, the padlock hanging open from it, its tag below
    box(s, cx - 3, bodyTop + 1, 6, 7, R.steel, { band: 1 });
    padlock(s, cx, bodyTop + 12, true);
    tag(s, cx + 9, bodyTop + 16, ['NOTHING', 'ON HOLD']);
  }
}

function padlock(s: Sprite, x: number, y: number, open: boolean) {
  const G2 = R.gold,
    St = R.steel;
  // shackle: a U with a cylinder shade, lifted when open
  const lift = open ? 4 : 0,
    sy = y - 9 - lift;
  for (let j = 0; j < 9; j++) {
    s.set(x - 5, sy + j + 2, St[2]);
    s.set(x - 4, sy + j + 2, St[3]);
    if (!open || j > 3) {
      s.set(x + 4, sy + j + 2, St[1]);
      s.set(x + 5, sy + j + 2, St[0]);
    }
  }
  s.hline(x - 3, sy, 7, St[3]);
  s.hline(x - 4, sy + 1, 9, St[2]);
  s.set(x - 4, sy, St[2]);
  s.set(x + 4, sy, St[1]);
  if (open)
    for (let j = 0; j < 4; j++) {
      s.set(x + 4, sy + j + 2, null);
      s.set(x + 5, sy + j + 2, null);
    }
  // body: brass with a highlight down the left, a darker bottom, a keyhole
  shape(
    s,
    (i, j) =>
      i >= x - 7 &&
      i < x + 7 &&
      j >= y &&
      j < y + 12 &&
      !((i === x - 7 || i === x + 6) && j === y + 11),
    G2,
    { x0: x - 8, y0: y - 1, x1: x + 8, y1: y + 13, band: 1 },
  );
  s.vline(x - 5, y + 2, 8, G2[3]);
  s.set(x - 4, y + 2, '#fff4c0');
  s.hline(x - 6, y + 10, 12, G2[1]);
  s.set(x, y + 4, '#1a1008');
  s.set(x - 1, y + 4, '#1a1008');
  s.set(x, y + 5, '#1a1008');
  s.set(x - 1, y + 5, '#1a1008');
  s.vline(x, y + 6, 3, '#1a1008');
  s.set(x + 1, y + 6, G2[3]);
}

// Manila tag on a string, straight, a punched hole with a reinforcement ring, typed lines.
function tag(s: Sprite, x: number, y: number, lines: readonly string[]) {
  const T = ['#6e5430', '#a8874e', '#d8b878', '#ecd49a'];
  const tw = Math.max(...lines.map((l) => measure(l))) + 12,
    th = lines.length * 7 + 6;
  for (let k = 0; k < 6; k++) {
    s.set(x - 9 + k, y - 12 + k * 2, '#e8e0d0');
    s.set(x - 9 + k, y - 11 + k * 2, '#e8e0d0');
  }
  box(s, x, y, tw, th, T, { band: 1 });
  for (let j = 0; j < 3; j++) {
    s.set(x + j, y + j, null);
    s.set(x + j, y + th - 1 - j, null);
  }
  s.hline(x + 3, y, tw - 3, T[3]);
  disc(s, x + 5, y + Math.floor(th / 2), 2.3, T[1]);
  s.set(x + 5, y + Math.floor(th / 2), '#0b0a12');
  s.set(x + 4, y + Math.floor(th / 2), '#0b0a12');
  lines.forEach((l, k) => text(s, l, x + 10, y + 3 + k * 7, '#2a1e14', 'tiny', { alignTop: true }));
  for (let i = 0; i < tw; i++) if (hash(i, y, 13) < 0.2) s.set(x + i, y + th - 2, T[1]);
}
