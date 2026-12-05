// Things in the sky: a biplane with a banner, a helicopter, a blimp, birds, the moon and the stars.
import { R, INK, Sprite, box, shape, text, measure } from './pix';

export function plane(f = 0) {
  const s = new Sprite(30, 14);
  box(s, 4, 5, 18, 5, R.white);
  s.rect(22, 6, 2, 3, R.red[2]);
  s.rect(13, 6, 3, 2, R.glass[3]);
  box(s, 10, 2, 10, 2, R.red);
  box(s, 9, 11, 11, 2, R.red);
  s.vline(12, 4, 7, R.wood[1]);
  s.vline(17, 4, 7, R.wood[1]);
  box(s, 1, 2, 3, 7, R.red);
  s.set(0, 8, R.grey[2]);
  if (f % 2) s.rect(25, 5, 1, 5, R.grey[3]);
  else s.rect(25, 3, 1, 9, R.grey[2]);
  return s.outline();
}

export function banner(label: string, ropeLeft: boolean) {
  const flagW = measure(label) + 8,
    ropeW = 7,
    s = new Sprite(flagW + ropeW + 2, 12),
    fx = ropeLeft ? ropeW + 1 : 1,
    rope = ropeLeft ? 1 : flagW + 1;
  s.hline(rope, 5, ropeW, R.grey[2]);
  box(s, fx, 1, flagW, 10, R.paper);
  s.hline(fx + 1, 9, flagW - 2, R.paper[1]);
  text(s, label, fx + 4, 3, INK, 'tiny', { alignTop: true });
  return s.outline();
}

export function heli(f = 0) {
  const s = new Sprite(32, 15);
  box(s, 12, 6, 14, 6, R.steel);
  s.rect(22, 7, 4, 3, R.glass[3]);
  s.rect(3, 8, 10, 2, R.steel[1]);
  s.vline(2, 5, 6, R.grey[2]);
  s.vline(18, 4, 2, R.grey[1]);
  if (f % 2) s.hline(11, 3, 16, R.grey[3]);
  else s.hline(3, 3, 32 - 6, R.grey[2]);
  s.hline(11, 13, 16, R.grey[1]);
  s.vline(15, 12, 2, R.grey[1]);
  s.vline(23, 12, 2, R.grey[1]);
  return s.outline();
}

export function blimp() {
  const s = new Sprite(50, 22),
    cx = 25,
    cy = 9,
    rx = 22,
    ry = 8;
  shape(s, (i, j) => ((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cy) / ry) ** 2 <= 1, R.white, {
    x0: 0,
    y0: 0,
    x1: 50,
    y1: 22,
    band: 2,
  });
  s.hline(6, cy, 38, R.red[2]);
  s.hline(7, cy + 1, 36, R.red[1]);
  box(s, 1, 3, 4, 3, R.red);
  box(s, 1, 12, 4, 3, R.red);
  box(s, 21, 17, 9, 3, R.grey);
  s.vline(23, 15, 2, R.grey[1]);
  s.vline(28, 15, 2, R.grey[1]);
  return s.outline();
}

export function bird(f = 0) {
  const s = new Sprite(9, 5),
    c = R.black[1];
  s.set(4, 2, c);
  if (f % 2) {
    s.set(3, 3, c);
    s.set(5, 3, c);
    s.set(2, 3, c);
    s.set(6, 3, c);
  } else {
    s.set(3, 1, c);
    s.set(5, 1, c);
    s.set(2, 0, c);
    s.set(6, 0, c);
  }
  return s;
}

export function moon() {
  const s = new Sprite(15, 15),
    c = 7;
  for (let y = 0; y < 15; y++)
    for (let x = 0; x < 15; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      if (d < 6.5) s.set(x, y, d < 5 ? '#f1ecd2' : '#d8d0ae');
    }
  for (const [x, y] of [
    [5, 5],
    [9, 4],
    [8, 9],
    [4, 9],
  ])
    s.set(x, y, '#cfc7a2');
  s.rect(6, 6, 2, 1, '#cfc7a2');
  return s;
}
