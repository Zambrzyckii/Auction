import type { BackdropScene, ScenePane } from '../backdrop-engine';
import {
  P,
  basketParts,
  canvas,
  disc,
  ensureArt,
  paintLeft,
  paintRail,
  paintRight,
  rect,
  rng,
} from './board-art';
import { layout } from './board-layout';
import type { LeftLayout, RightLayout } from './board-layout';
import { drawLeft, drawRight, update } from './board-live';
import type { BoardState } from './board-live';

type Late = 'W' | 'H' | 'L' | 'bg' | 'goldArc' | 'kc' | 'last30' | 'power';

function init(p: ScenePane): BoardState {
  ensureArt(p);
  const s = {
    side: p.side,
    ready: false,
    rnd: rng(7 + p.side * 31),
    mood: null,
    bidT: -1e9,
    extT: -1e9,
    leftRaw: null,
    leftT: 0,
    needle: { v: 0.1, vel: 0 },
    stopT: [-9, -9, -9, -9],
    gear: [0, 0, 0, 0],
    gw: [0, 0, 0, 0],
    fanA: 0,
    steam: [],
    conf: [],
    landed: [],
    caps: [],
    recvT: -9,
    regT: -9,
    odo: { from: 0, to: 0, t0: -9 },
    tape: null,
    tapeLast: 0,
    slideT: -9,
    slideI: 0,
    fileT: -9,
    snapT: null,
    bellT: -9,
    pulseT: -9,
    sold: -9,
    twitch: 0,
    bidTimes: [],
  } as Omit<BoardState, Late> as BoardState;
  fit(s, p);
  return s;
}

function fit(s: BoardState, p: ScenePane): void {
  s.W = p.W;
  s.H = p.H;
  s.L = layout(p.side, p.W, p.H);
  const [cv, c] = canvas(p.W, p.H);
  const [pv, pc] = canvas(p.W, p.H),
    [sv, sc] = canvas(p.W, p.H);
  if (p.side === 0) paintLeft(c, pc, p.W, p.H, s.L as LeftLayout);
  else paintRight(c, pc, p.W, p.H, s.L as RightLayout);
  sc.fillStyle = P.ink;
  if (p.side === 0) {
    const L = s.L as LeftLayout;
    disc(sc, L.clock.cx, L.clock.cy, L.clock.r + 4, P.ink);
    rect(sc, L.board.x, L.board.y, L.board.w, L.board.h, P.ink);
    rect(sc, L.lamp.x - 5, L.lamp.len - 4, 11, 5, P.ink);
  } else {
    const L = s.L as RightLayout;
    for (const g of L.gears) disc(sc, g.x, g.y, g.r, P.ink);
    rect(sc, L.bell.x - 5, L.bell.y + 1, 11, 9, P.ink);
  }
  sc.drawImage(pv, 0, 0);
  sc.globalCompositeOperation = 'source-in';
  sc.fillStyle = P.ink;
  sc.fillRect(0, 0, p.W, p.H);
  sc.globalCompositeOperation = 'source-over';
  c.globalAlpha = 0.6;
  c.drawImage(sv, 2, 2);
  c.globalAlpha = 1;
  c.drawImage(pv, 0, 0);
  s.bg = cv;
  s.goldArc = null;
  s.kc = null;
  if (p.side === 1) {
    const [rv, rc] = canvas(p.W, p.H);
    paintRail(rc, p.W, s.L, 1);
    s.rail = rv;
    s.basket = basketParts(s.L as RightLayout);
  }
  if (p.side === 0) {
    const N = (s.L as LeftLayout).board.N;
    if (!s.cells || s.cells.N !== N) {
      s.cells = {
        N,
        c: Array.from({ length: 8 * N }, () => ({ cur: ' ', tgt: ' ', start: -9, flips: 0 })),
      };
      s.ready = false;
    }
  }
}

export const BOARD: BackdropScene<BoardState> = {
  fps: 30,
  init,
  fit,
  draw(c, p, s, t, e, dt) {
    if (s.W !== p.W || s.H !== p.H) fit(s, p);
    update(s, t, e, dt);
    const beat = e.beat;
    let sx = 0,
      sy = 0;
    if (beat && beat.kind === 'hit') sx = Math.round(2 * (1 - beat.k) ** 2);
    if (beat && beat.kind === 'cheer' && s.side === 1) sy = beat.k < 0.12 ? 1 : 0;
    if (sx || sy) {
      rect(c, 0, 0, p.W, p.H, P.ink);
      c.setTransform(1, 0, 0, 1, sx, sy);
    }
    if (p.side === 0) drawLeft(c, s, t, e, dt);
    else drawRight(c, s, t, e, dt);
    if (sx || sy) c.setTransform(1, 0, 0, 1, 0, 0);
  },
};
