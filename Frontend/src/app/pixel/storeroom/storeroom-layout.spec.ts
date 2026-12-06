import {
  FLOOR,
  NARROW_EXTRA,
  PAD_TOP,
  SLOT_MIN_PX,
  roomLayout,
  rowArtHeight,
} from './storeroom-layout';

describe('roomLayout', () => {
  it('puts as many slots in a row as fit the width', () => {
    expect(roomLayout(1870, 3, 0, 3).perRow).toBe(7);
    expect(roomLayout(368, 3, 0, 3).perRow).toBe(1);
    expect(roomLayout(0, 3, 0, 3).perRow).toBe(1);
  });

  it('keeps every slot at least the minimum width', () => {
    for (const width of [248, 284, 368, 534, 580, 700, 1200, 1870]) {
      const layout = roomLayout(width, 5, 0, 3);
      expect(layout.slotArt * layout.scale).toBeGreaterThanOrEqual(SLOT_MIN_PX);
      expect(layout.sideArt * 2 + layout.perRow * layout.slotArt).toBeLessThanOrEqual(
        layout.widthArt,
      );
    }
  });

  it('never lets rounding shrink a slot under the minimum', () => {
    for (let width = 248; width <= 1900; width++) {
      const layout = roomLayout(width, 3, 0, 3);
      expect(layout.slotArt * layout.scale).toBeGreaterThanOrEqual(SLOT_MIN_PX);
    }
  });

  it('adds a row for each full row of items', () => {
    expect(roomLayout(1870, 7, 0, 3).rows).toBe(1);
    expect(roomLayout(1870, 8, 0, 3).rows).toBe(2);
    expect(roomLayout(1870, 14, 0, 3).rows).toBe(2);
    expect(roomLayout(1870, 15, 0, 3).rows).toBe(3);
  });

  it('adds empty rows until the room reaches the fill height', () => {
    const layout = roomLayout(1870, 0, 900, 3);
    expect(layout.rows).toBe(2);
    expect(layout.heightArt * layout.scale).toBeGreaterThanOrEqual(900);
    expect(roomLayout(1870, 0, 0, 3).rows).toBe(1);
  });

  it('adds up the height from the band, the rows and the floor', () => {
    const layout = roomLayout(1870, 3, 0, 3);
    expect(layout.heightArt).toBe(PAD_TOP + layout.rowArt + FLOOR);
    expect(layout.rowArt).toBe(rowArtHeight(3));
  });

  it('makes the top band taller on a narrow room', () => {
    expect(roomLayout(1870, 3, 0, 3).padTop).toBe(PAD_TOP);
    expect(roomLayout(368, 3, 0, 3).padTop).toBe(PAD_TOP + NARROW_EXTRA);
  });
});
