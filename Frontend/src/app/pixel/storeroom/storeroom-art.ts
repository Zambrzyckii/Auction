// The back room of the auction hall, painted with the street's pixel toolkit at art resolution.
// The page scales the canvases by whole numbers. Shelf rows follow RoomLayout, so the DOM slots
// of the room land on the planks painted here.
import { INK, R, Sprite, bayer, box, cylV, disc, measure, mix, srand, text } from '../street/pix';
import { FLOOR, PAD_TOP, PLANK, RoomLayout, TILE_ZONE } from './storeroom-layout';

const SIGN_CHAIN = 7;
const NARROW_CHAIN = 39;

export const LAMP_W = 36;
export const LAMP_H = 30;
const BEAM = 4;
const POOL = mix(R.brick[2], INK, 0.25);

function brickWall(s: Sprite): void {
  const pick = [0, 1, 1, 1, 2];
  const tones = new Map<number, number>();
  for (let y = 0; y < s.h; y++) {
    const course = Math.floor(y / 4);
    const shift = course % 2 === 0 ? 0 : 5;
    for (let x = 0; x < s.w; x++) {
      if (y % 4 === 3) {
        s.set(x, y, R.brick[0]);
        continue;
      }
      const key = course * 4096 + Math.floor((x + shift) / 10);
      if (!tones.has(key)) tones.set(key, pick[(Math.imul(key + 1, 2654435761) >>> 16) % 5]);
      const edge = (x + shift) % 10 === 0;
      s.set(x, y, edge ? R.brick[0] : R.brick[tones.get(key)!]);
    }
  }
  s.tint(0, 0, s.w, s.h, '#17121c', 0.38);
}

function lampPool(s: Sprite, cx: number): void {
  for (let y = BEAM; y < PAD_TOP + 30; y++)
    for (let x = Math.max(0, cx - 70); x < Math.min(s.w, cx + 70); x++) {
      const d = Math.hypot((x - cx) / 1.6, y - BEAM - 12) / 46;
      if (d < 1 && bayer(x, y) < (1 - d) * 0.55) s.set(x, y, POOL);
    }
}

function ceilingBeam(s: Sprite): void {
  s.rect(0, 0, s.w, BEAM - 1, R.gunmetal[2]);
  s.hline(0, 0, s.w, R.gunmetal[3]);
  s.hline(0, 2, s.w, R.gunmetal[1]);
  s.hline(0, BEAM - 1, s.w, INK);
  for (let x = 6; x < s.w; x += 24) s.set(x, 1, R.gunmetal[3]);
}

function shelfRow(s: Sprite, layout: RoomLayout, row: number): void {
  const top = layout.padTop + row * layout.rowArt;
  const plankY = top + TILE_ZONE;
  const x0 = layout.sideArt - 2;
  const w = layout.perRow * layout.slotArt + 4;
  const boardTop = plankY + PLANK;
  const boardH = layout.rowArt - TILE_ZONE - PLANK - 2;
  s.dither(x0, plankY + PLANK, w, 3, R.hide[1], R.hide[0], 0.5);
  s.rect(x0, boardTop, w, boardH, R.hide[1]);
  for (let y = boardTop + 2; y < boardTop + boardH - 1; y += 4)
    for (let x = x0 + 1; x < x0 + w - 1; x += 4) s.set(x, y, R.hide[0]);
  s.hline(x0, boardTop, w, R.hide[2]);
  s.hline(x0, boardTop + boardH, w, R.steel[1]);
  s.hline(x0, boardTop + boardH + 1, w, INK);
  s.hline(x0, plankY, w, R.steel[3]);
  s.rect(x0, plankY + 1, w, 2, R.steel[2]);
  s.hline(x0, plankY + 3, w, R.steel[0]);
  for (let k = 0; k <= layout.perRow; k++) {
    const bx = layout.sideArt + k * layout.slotArt;
    s.rect(bx - 2, plankY + 4, 4, 2, R.steel[0]);
  }
}

function post(s: Sprite, x: number, y0: number, y1: number): void {
  cylV(s, x - 1, y0, 3, y1 - y0, R.steel);
  for (let y = y0 + 4; y < y1 - 3; y += 8) s.set(x, y, R.steel[0]);
  box(s, x - 3, y1 - 2, 7, 2, R.gunmetal);
}

function floorSlab(s: Sprite): void {
  const y0 = s.h - FLOOR;
  s.rect(0, y0, s.w, FLOOR, R.concrete[1]);
  s.hline(0, y0, s.w, R.concrete[3]);
  s.rect(0, y0 + 1, s.w, 2, R.concrete[2]);
  s.hline(0, y0 + 3, s.w, INK);
  s.dither(0, y0 + 4, s.w, 5, R.concrete[1], R.concrete[0], 0.4);
  s.hline(0, y0 + 16, s.w, R.concrete[0]);
  s.hline(0, y0 + 27, s.w, R.concrete[0]);
  srand(11);
  for (let x = 3; x < s.w; x += 17) {
    s.set(x, y0 + 8 + ((x * 7) % 5), R.concrete[2]);
    s.set(x + 6, y0 + 20 + ((x * 3) % 5), R.concrete[0]);
  }
}

function crate(w: number, h: number): Sprite {
  const s = new Sprite(w + 2, h + 2);
  s.rect(1, 1, w, h, R.wood[2]);
  s.hline(1, 1, w, R.wood[3]);
  s.rect(1, h, w, 1, R.wood[1]);
  s.vline(1, 1, h, R.wood[3]);
  s.vline(w, 1, h, R.wood[1]);
  for (let y = 5; y < h; y += 4) s.hline(2, y, w - 2, R.wood[1]);
  s.line(2, 2, w - 1, h - 1, R.wood[0]);
  for (const [nx, ny] of [
    [2, 2],
    [w - 1, 2],
    [2, h - 1],
    [w - 1, h - 1],
  ])
    s.set(nx, ny, R.steel[3]);
  return s.outline();
}

function handTruck(): Sprite {
  const s = new Sprite(18, 32);
  s.vline(3, 0, 26, R.gunmetal[2]);
  s.vline(9, 0, 26, R.gunmetal[2]);
  s.vline(4, 0, 26, R.gunmetal[3]);
  s.vline(10, 0, 26, R.gunmetal[3]);
  s.hline(3, 0, 8, R.red[2]);
  s.hline(3, 1, 8, R.red[1]);
  for (const y of [8, 15]) s.hline(3, y, 8, R.gunmetal[1]);
  s.rect(0, 26, 13, 2, R.steel[2]);
  s.hline(0, 26, 13, R.steel[3]);
  disc(s, 12, 27, 4, R.black[1]);
  disc(s, 12, 27, 2, R.grey[2]);
  s.set(12, 27, R.grey[3]);
  return s.outline();
}

function tagGun(): Sprite {
  const s = new Sprite(18, 20);
  s.vline(8, 0, 4, R.steel[2]);
  s.hline(7, 0, 3, R.steel[3]);
  s.rect(3, 4, 11, 5, R.gunmetal[2]);
  s.hline(3, 4, 11, R.gunmetal[3]);
  s.rect(14, 5, 3, 2, R.grey[2]);
  s.rect(15, 7, 3, 2, R.paper[3]);
  s.rect(4, 9, 3, 7, R.red[2]);
  s.vline(4, 9, 7, R.red[3]);
  s.hline(4, 15, 3, R.red[0]);
  s.rect(9, 6, 3, 2, R.paper[2]);
  return s.outline();
}

function sign(label: string, chain: number): Sprite {
  const w = measure(label, 'tiny') + 9;
  const s = new Sprite(w + 2, chain + 13);
  s.vline(3, 0, chain, R.grey[2]);
  s.vline(w - 2, 0, chain, R.grey[2]);
  s.rect(1, chain, w, 12, R.taxi[2]);
  s.hline(1, chain, w, R.taxi[3]);
  s.hline(1, chain + 11, w, R.taxi[1]);
  s.hline(2, chain + 2, w - 2, R.taxi[1]);
  s.set(2, chain + 1, R.steel[3]);
  s.set(w - 1, chain + 1, R.steel[3]);
  text(s, label, 5, chain + 3, INK, 'tiny', { alignTop: true });
  return s.outline();
}

export function paintRoom(canvas: HTMLCanvasElement, layout: RoomLayout, hasItems: boolean): void {
  const s = new Sprite(layout.widthArt, layout.heightArt);
  const floorTop = s.h - FLOOR;
  brickWall(s);
  lampPool(s, Math.floor(s.w / 2));
  for (let r = 0; r < layout.rows; r++) shelfRow(s, layout, r);
  for (let k = 0; k <= layout.perRow; k++)
    post(s, layout.sideArt + k * layout.slotArt, BEAM, floorTop);
  ceilingBeam(s);
  floorSlab(s);
  const gun = tagGun();
  s.stamp(gun, Math.max(4, layout.sideArt + 10), BEAM + 6);
  const narrow = layout.padTop > PAD_TOP;
  const plate = sign(
    hasItems ? 'STOREROOM' : 'NOTHING TO SELL',
    narrow ? NARROW_CHAIN : SIGN_CHAIN,
  );
  const plateX = narrow
    ? Math.floor((s.w - plate.w) / 2)
    : s.w - plate.w - Math.max(4, layout.sideArt) - 6;
  s.stamp(plate, plateX, BEAM);
  const big = crate(20, 18);
  const small = crate(14, 12);
  s.stamp(big, 3, floorTop + 8);
  s.stamp(small, 26, floorTop + 14);
  s.stamp(big, 8, floorTop - 6);
  s.stamp(handTruck(), s.w - 28, floorTop + 2);
  canvas.width = s.w;
  canvas.height = s.h;
  canvas.getContext('2d')!.drawImage(s.canvas(), 0, 0);
}

export function paintLamp(canvas: HTMLCanvasElement): void {
  const s = new Sprite(LAMP_W, LAMP_H);
  const cx = LAMP_W / 2;
  s.vline(cx, 0, 8, R.black[3]);
  box(s, cx - 2, 7, 4, 3, R.gunmetal);
  for (let y = 10; y < 21; y++) {
    const half = 4 + Math.floor((y - 10) * 0.9);
    for (let x = cx - half; x < cx + half; x++) {
      const t = x < cx - half + 2 ? 3 : x > cx + half - 3 ? 0 : 2;
      s.set(x, y, R.enamel[Math.min(3, Math.max(1, t))]);
    }
  }
  s.hline(cx - 14, 20, 28, R.enamel[3]);
  s.hline(cx - 14, 21, 28, R.enamel[0]);
  disc(s, cx, 24, 3, R.lit[2]);
  s.set(cx - 1, 23, R.lit[3]);
  s.set(cx, 23, R.lit[3]);
  for (let y = 21; y < LAMP_H; y++)
    for (let x = 0; x < LAMP_W; x++) {
      const d = Math.hypot(x + 0.5 - cx, (y - 24) * 1.2) / 15;
      if (d > 0.35 && d < 1 && !s.get(x, y) && bayer(x, y) < (1 - d) * 0.45) s.set(x, y, R.lit[1]);
    }
  s.outline({ skip: new Set([R.lit[1]]) });
  canvas.width = LAMP_W;
  canvas.height = LAMP_H;
  canvas.getContext('2d')!.drawImage(s.canvas(), 0, 0);
}

export function paintMote(canvas: HTMLCanvasElement): void {
  const s = new Sprite(3, 3);
  s.set(1, 1, R.lit[3]);
  s.set(0, 1, R.lit[1]);
  s.set(2, 1, R.lit[1]);
  s.set(1, 0, R.lit[1]);
  s.set(1, 2, R.lit[1]);
  canvas.width = 3;
  canvas.height = 3;
  canvas.getContext('2d')!.drawImage(s.canvas(), 0, 0);
}
