export const PAD_TOP = 44;
export const TILE_ZONE = 40;
export const PLANK = 4;
export const FLOOR = 36;
export const SIDE = 6;
export const BOARD_PX = 260;
export const SLOT_MIN_PX = 248;
export const NARROW_ART = 170;
export const NARROW_EXTRA = 22;

export interface RoomLayout {
  readonly scale: number;
  readonly perRow: number;
  readonly rows: number;
  readonly slotArt: number;
  readonly sideArt: number;
  readonly rowArt: number;
  readonly padTop: number;
  readonly widthArt: number;
  readonly heightArt: number;
}

export function rowArtHeight(scale: number): number {
  return TILE_ZONE + PLANK + Math.ceil(BOARD_PX / scale);
}

export function roomLayout(
  widthPx: number,
  itemCount: number,
  fillPx: number,
  scale: number,
): RoomLayout {
  const inner = Math.max(0, widthPx - 2 * SIDE * scale);
  const minArt = Math.ceil(SLOT_MIN_PX / scale);
  const perRow = Math.max(1, Math.floor(inner / (minArt * scale)));
  const slotArt = Math.max(minArt, Math.floor(inner / perRow / scale));
  const widthArt = Math.ceil(widthPx / scale);
  const sideArt = Math.max(0, Math.floor((widthArt - perRow * slotArt) / 2));
  const rowArt = rowArtHeight(scale);
  const padTop = widthArt < NARROW_ART ? PAD_TOP + NARROW_EXTRA : PAD_TOP;
  const itemRows = Math.ceil(itemCount / perRow);
  const fillRows = Math.ceil((fillPx / scale - padTop - FLOOR) / rowArt);
  const rows = Math.max(1, itemRows, fillRows);
  return {
    scale,
    perRow,
    rows,
    slotArt,
    sideArt,
    rowArt,
    padTop,
    widthArt,
    heightArt: padTop + rows * rowArt + FLOOR,
  };
}
