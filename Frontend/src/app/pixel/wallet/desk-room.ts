import { R, Sprite, bayer, box, disc, glyphMask, mix, shape } from '../street/pix';
import { hash, qmix } from './desk-kit';
import type { DeskLayout } from './desk-kit';

export function wall(s: Sprite, L: DeskLayout) {
  const { W, wallBottom: B } = L,
    P = R.panel,
    rail = B - 30;
  // boards with a groove and a lit edge, grain streaks, grime gathering low and under the ceiling
  for (let y = 0; y < B; y++)
    for (let x = 0; x < W; x++) {
      const u = x % 14;
      let c = P[2];
      if (u === 13) c = P[0];
      else if (u === 0) c = P[3];
      else if (u === 12) c = P[1];
      else {
        const g = Math.sin(y * 0.11 + Math.floor(x / 14) * 1.7 + u * 0.9);
        if (g > 0.86 && bayer(x, y) < 0.7) c = P[1];
        else if (g < -0.93 && bayer(x, y) < 0.4) c = P[3];
      }
      if (y < 18 && bayer(x, y) < (18 - y) / 30) c = mix(c, '#07050a', 0.55);
      if (y > rail - 34 && y < rail && bayer(x * 3, y) < (y - rail + 34) / 120) c = P[1];
      if (hash(Math.floor(x / 14), Math.floor(y / 9), 3) < 0.05 && bayer(x, y) < 0.3) c = P[0];
      s.set(x, y, c);
    }
  // dado rail moulding, then wainscot panels below with a bevelled frame
  box(s, 0, rail, W, 4, R.deskwood, { band: 1 });
  s.hline(0, rail, W, R.deskwood[3]);
  s.hline(0, rail + 4, W, '#0c0709');
  const pw = 46;
  for (let x0 = 4; x0 + pw <= W - 2; x0 += pw + 6) {
    const y0 = rail + 8,
      h = B - y0 - 4;
    s.hline(x0, y0, pw, P[0]);
    s.vline(x0, y0, h, P[0]);
    s.hline(x0 + 1, y0 + h - 1, pw - 1, P[3]);
    s.vline(x0 + pw - 1, y0 + 1, h - 1, P[3]);
  }
}

// What is outside the window: night, a building edge with lit windows, and a neon OPEN in hollow tubes
// with a dithered glow. The blinds sample it, so the sign shows in bands.
function outsideSprite(w: number, h: number, big: boolean) {
  const O = new Sprite(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let c = mix('#100c1e', '#241230', y / h);
      const bx = x / w;
      if (bx > 0.04 && bx < 0.24 && y > h * 0.18)
        c =
          x % 7 > 2 && y % 9 > 4 && hash(Math.floor(x / 7), Math.floor(y / 9), 2) < 0.3
            ? '#6a4a24'
            : '#0b0912';
      O.set(x, y, c);
    }
  const m = glyphMask('OPEN', 'jersey'),
    k = big ? 2 : 1;
  const gw = m.w * k,
    gh = (m.bottom - m.top + 1) * k,
    ox = Math.round(w * 0.62 - gw / 2),
    oy = Math.round(h * 0.48 - gh / 2);
  const on = new Set(m.pts.map(([x, y]) => x + ',' + y));
  const grid = new Int8Array(w * h).fill(-1),
    q: number[] = [];
  for (const [x, y] of m.pts) {
    const edge =
      !on.has(x - 1 + ',' + y) ||
      !on.has(x + 1 + ',' + y) ||
      !on.has(x + ',' + (y - 1)) ||
      !on.has(x + ',' + (y + 1));
    if (!edge) continue;
    for (let j = 0; j < k; j++)
      for (let i = 0; i < k; i++) {
        const X = ox + x * k + i,
          Y = oy + (y - m.top) * k + j;
        if (X >= 0 && Y >= 0 && X < w && Y < h && grid[Y * w + X] !== 0) {
          grid[Y * w + X] = 0;
          q.push(Y * w + X);
        }
      }
  }
  for (let qi = 0; qi < q.length; qi++) {
    const id = q[qi],
      d = grid[id];
    if (d >= 5) continue;
    const x = id % w,
      y = (id / w) | 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (grid[n] === -1) {
        grid[n] = d + 1;
        q.push(n);
      }
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = grid[y * w + x];
      if (d < 0) continue;
      const c = O.get(x, y)!;
      if (d === 0) O.set(x, y, '#ffe6f4');
      else if (d === 1) O.set(x, y, '#ff7fd2');
      else if (d === 2) O.set(x, y, mix(c, '#d0409a', 0.75));
      else if (bayer(x, y) < (6 - d) / 6) O.set(x, y, mix(c, '#b23386', 0.45));
    }
  // a thin cyan tube to the right
  for (let y = Math.round(h * 0.25); y < Math.round(h * 0.75); y++) {
    const X = Math.round(w * 0.92);
    O.set(X, y, '#c8ffff');
    O.set(X - 1, y, '#4fd0e0');
    O.set(X + 1, y, '#4fd0e0');
  }
  return O;
}

export function windowBlinds(s: Sprite, L: DeskLayout) {
  const { x, y, w, h } = L.win,
    fr = R.concrete;
  // casing with a bevel, the inner glass area
  box(s, x - 5, y - 5, w + 10, h + 9, fr, { band: 2 });
  s.hline(x - 5, y - 5, w + 10, fr[3]);
  for (let i = 0; i < 9; i++) {
    const sx = x - 3 + Math.floor(hash(i, 1, 9) * (w + 6));
    s.set(sx, y - 4, fr[1]);
  }
  s.rect(x, y, w, h, '#0a0812');
  // headrail
  box(s, x - 2, y, w + 4, 4, R.grey, { band: 1 });
  s.hline(x - 2, y, w + 4, R.grey[3]);
  // slats: dark against the neon, a pink rim on the underside, a warm top catching the room lamp
  const pitch = 5,
    O = outsideSprite(w, h, w >= 140);
  for (let sy = y + 4; sy < y + h; sy += pitch) {
    for (let i = 0; i < w; i++) {
      const X = x + i;
      s.set(X, sy, O.get(i, sy - y) || '#100c1e');
      const glow = O.get(i, Math.min(h - 1, sy + 2 - y)) || '#100c1e';
      s.set(X, sy + 1, mix('#5e5664', glow, 0.2));
      s.set(X, sy + 2, mix('#433d4b', glow, 0.12));
      s.set(X, sy + 3, mix('#2a2531', glow, 0.3));
      if (sy + 4 < y + h) s.set(X, sy + 4, mix('#1a1620', glow, 0.55));
    }
  }
  // ladder strings and the cord with a tassel, straight
  for (const lx of [x + Math.round(w * 0.25), x + Math.round(w * 0.75)])
    for (let j = y + 4; j < y + h; j++) if (j % 5 !== 0) s.set(lx, j, '#8a8794');
  for (let j = y + 4; j < y + h + 14; j++) s.set(x + w - 4, j, '#d6cfc4');
  box(s, x + w - 6, y + h + 14, 5, 6, R.cream, { band: 1 });
  // sill with a lit top and a chipped front
  box(s, x - 9, y + h + 4, w + 18, 5, fr, { band: 1 });
  s.hline(x - 9, y + h + 4, w + 18, fr[3]);
  for (let i = 0; i < 6; i++) s.set(x - 6 + Math.floor(hash(i, 2, 4) * (w + 12)), y + h + 7, fr[0]);
  // pink light falling through the slats onto the wall below, in bands
  for (let j = y + h + 10; j < L.wallBottom; j++)
    for (let i = -8; i < w + 8; i++) {
      const X = x + i + Math.floor((j - y - h) * 0.3),
        band = j % pitch < 2;
      const k = 1 - (j - y - h) / (L.wallBottom - y - h + 20);
      const c = s.get(X, j);
      if (c && band && bayer(X, j) < 0.45 * k) s.set(X, j, mix(c, '#ff5fa2', 0.3));
    }
}

export function lamp(s: Sprite, L: DeskLayout) {
  const { x, y } = L.lamp,
    sh = R.enamel;
  for (let j = 0; j < y; j++) {
    s.set(x, j, '#0c0a10');
    s.set(x - 1, j, '#2a2630');
  }
  box(s, x - 4, y - 4, 8, 4, R.gold, { band: 1 });
  // conical enamel shade, narrow at the top, a rolled rim
  const top = 10,
    bot = 34,
    hgt = 20;
  shape(
    s,
    (i, j) => {
      const k = (j - y) / hgt;
      const half = top + (bot - top) * k;
      return j >= y && j < y + hgt && Math.abs(i + 0.5 - x) <= half;
    },
    sh,
    { band: 2 },
  );
  for (let j = y; j < y + hgt; j++) {
    const k = (j - y) / hgt,
      half = top + (bot - top) * k;
    s.set(Math.round(x - half * 0.55), j, sh[3]);
    if (bayer(x, j) < 0.5) s.set(Math.round(x - half * 0.55) + 1, j, sh[3]);
  }
  box(s, x - bot - 1, y + hgt, bot * 2 + 2, 3, sh, { band: 1 });
  s.hline(x - bot, y + hgt, bot * 2, sh[3]);
  // the inside of the shade and the bulb, seen just from below
  for (let i = -bot + 2; i <= bot - 2; i++) {
    s.set(x + i, y + hgt + 3, R.lit[Math.abs(i) < bot * 0.4 ? 3 : 2]);
    if (Math.abs(i) < bot - 6) s.set(x + i, y + hgt + 4, R.lit[1]);
  }
  disc(s, x, y + hgt + 3, 4.2, R.lit[3]);
  disc(s, x, y + hgt + 3, 2.2, '#ffffff');
}

export function desk(s: Sprite, L: DeskLayout) {
  const { W, H, wallBottom: B, lipY, apronY } = L,
    D = R.deskwood;
  for (let y = B; y < lipY; y++)
    for (let x = 0; x < W; x++) {
      const depth = (y - B) / (lipY - B);
      const g = Math.sin(x * 0.045 + Math.sin(x * 0.013 + y * 0.6) * 2.2 + y * 1.3);
      let c = D[2];
      if (g > 0.72) c = D[1];
      else if (g < -0.8 && bayer(x, y) < 0.6) c = D[3];
      if ((y - B) % 11 === 10) c = D[0];
      if (depth < 0.25 && bayer(x, y) < (0.25 - depth) * 2.4) c = mix(c, '#0a0608', 0.45);
      s.set(x, y, c);
    }
  s.hline(0, B, W, '#0a0608');
  s.hline(0, B + 1, W, D[0]);
  // scuffs and scratches, short and level
  for (let i = 0; i < Math.round(W / 9); i++) {
    const X = Math.floor(hash(i, 5, 1) * W),
      Y = B + 4 + Math.floor(hash(i, 6, 1) * (lipY - B - 8)),
      len = 2 + Math.floor(hash(i, 7, 1) * 6);
    for (let k = 0; k < len; k++) s.set(X + k, Y, mix(D[3], '#d8b080', 0.25));
  }
  // front edge rounded over, then the apron with its own panel line
  s.hline(0, lipY, W, D[3]);
  s.hline(0, lipY + 1, W, mix(D[3], '#e0b080', 0.2));
  s.hline(0, lipY + 2, W, D[2]);
  s.hline(0, lipY + 3, W, D[1]);
  s.hline(0, lipY + 4, W, D[0]);
  for (let y = apronY; y < H; y++)
    for (let x = 0; x < W; x++) {
      const g = Math.sin(x * 0.03 + Math.sin(x * 0.02 + y * 0.4) * 1.8 + y * 0.9);
      let c = g > 0.7 ? '#1a0c08' : '#24120d';
      if (y > H - 4) c = '#0e0706';
      s.set(x, y, c);
    }
  s.hline(0, apronY, W, '#0c0605');
  s.hline(4, apronY + 3, W - 8, '#331a12');
  s.hline(4, H - 6, W - 8, '#130907');
}

export function coffeeRing(s: Sprite, cx: number, cy: number) {
  for (let a = 0; a < 64; a++) {
    const t = (a / 64) * Math.PI * 2,
      X = Math.round(cx + Math.cos(t) * 9),
      Y = Math.round(cy + Math.sin(t) * 3.4);
    if (a > 50 && a < 58) continue;
    const c = s.get(X, Y);
    if (c) s.set(X, Y, mix(c, '#140806', 0.5));
    if (a % 3 === 0) {
      const c2 = s.get(X + 1, Y);
      if (c2) s.set(X + 1, Y, mix(c2, '#140806', 0.35));
    }
  }
}

export function contactShadow(
  s: Sprite,
  x0: number,
  x1: number,
  y: number,
  depth: number,
  skew = 6,
) {
  for (let j = 0; j < depth; j++)
    for (let x = x0; x < x1 + skew; x++) {
      const k = 1 - j / depth,
        X = x,
        Y = y - depth + j + 1;
      const c = s.get(X, Y);
      if (c && bayer(X, Y) < 0.75 * k) s.set(X, Y, mix(c, '#06030a', 0.5));
    }
}

export function lampLight(s: Sprite, L: DeskLayout) {
  const { x: lx, y: ly } = L.lamp,
    y0 = ly + 24,
    spread = L.mode === 'wide' ? 70 : 78;
  const poolY = L.mode === 'wide' ? (L.wallBottom + L.lipY) / 2 + 6 : L.lipY - 40;
  s.each((X, Y, c) => {
    if (!c) return;
    let I = 0;
    if (Y >= y0) {
      const k = Math.min(1, (Y - y0) / (L.lipY - y0)),
        half = 34 + k * spread,
        e = 1 - Math.abs(X - lx) / half;
      if (e > 0) I = Math.max(I, 0.2 * Math.min(1, e * 1.6) * (1 - k * 0.3));
    }
    const pd = ((X - lx) / (spread + 40)) ** 2 + ((Y - poolY) / 30) ** 2;
    if (Y > L.wallBottom && pd < 1) I = Math.max(I, 0.42 * (1 - pd));
    const nd = Math.hypot(X - lx, (Y - y0) * 0.8) / 120;
    if (nd < 1) I = Math.max(I, 0.3 * (1 - nd) * (1 - nd));
    if (I > 0) s.set(X, Y, qmix(c, '#ffcf7a', I, X, Y));
  });
}

export function nightFall(s: Sprite, L: DeskLayout) {
  const { x } = L.lamp;
  s.each((X, Y, c) => {
    if (!c) return;
    const t = Math.min(0.32, (Math.abs(X - x) / L.W) * 0.5) + (Y < 12 ? (12 - Y) / 40 : 0);
    s.set(X, Y, qmix(c, '#0a0716', t, X, Y, 0.04));
  });
}
