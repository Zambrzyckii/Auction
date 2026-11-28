import { FADE, inShaft, layout, shafts } from './board-layout';

describe('board layout', () => {
  it('fades the last 14 px of the pane', () => {
    expect(FADE).toBe(14);
  });

  describe('left pane', () => {
    it('lays out 193x301', () => {
      const L = layout(0, 193, 301);
      expect(L.U).toBe(179);
      expect(L.board).toMatchObject({ x: 2, y: 60, w: 173, N: 27, h: 89 });
      expect(L.odo).toMatchObject({ w: 66, D: 6 });
      expect(L.marq).toMatchObject({ y: 153 });
      expect(L.low).toEqual({ y: 169, h: 103 });
    });

    it('drops the lower machinery on a short pane and keeps the marquee', () => {
      const L = layout(0, 40, 216);
      expect(L.low).toBeNull();
      expect(L.marq).not.toBeNull();
    });
  });

  describe('right pane', () => {
    it('lays out 193x301', () => {
      const L = layout(1, 193, 301);
      expect(L.info).toMatchObject({ x: 16, y: 64, N: 12, w: 83, h: 80 });
      expect(L.rack).toMatchObject({ x: 16, y: 152, w: 78, h: 119 });
      expect(L.boiler).toMatchObject({ x: 142, w: 26, y: 140, h: 98 });
      expect(L.gauge).toEqual({ cx: 142, cy: 45, r: 20 });
      expect(L.ticker).toEqual({ cx: 134, y: 102 });
    });

    it('keeps the lot board and a 36 px boiler at 164x239', () => {
      const L = layout(1, 164, 239);
      expect(L.info).toBeDefined();
      expect(L.boiler?.h).toBe(36);
    });

    it('drops the lot board and the rack at 163x239', () => {
      const L = layout(1, 163, 239);
      expect(L.info).toBeUndefined();
      expect(L.rack).toBeUndefined();
    });

    it('drops the boiler at 164x238 and on a 40 px wide pane', () => {
      expect(layout(1, 164, 238).boiler).toBeNull();
      expect(layout(1, 40, 216).boiler).toBeNull();
    });
  });

  describe('light shafts', () => {
    it('places the left pair', () => {
      expect(shafts(0, 193)).toEqual([
        { x: 6, w: 12, len: 236 },
        { x: 40, w: 7, len: 112 },
      ]);
    });

    it('places the right pair', () => {
      expect(shafts(1, 193)).toEqual([
        { x: 89, w: 12, len: 150 },
        { x: 129, w: 7, len: 112 },
      ]);
    });

    it('tests a point against the slanted band', () => {
      const sh = shafts(0, 193);
      expect(inShaft(sh, 6, 56)).toBe(true);
      expect(inShaft(sh, 17, 56)).toBe(true);
      expect(inShaft(sh, 18, 56)).toBe(false);
      expect(inShaft(sh, 5, 56)).toBe(false);
      expect(inShaft(sh, 6, 55)).toBe(false);
      expect(inShaft(sh, 6 + Math.floor(100 * 0.45), 156)).toBe(true);
      expect(inShaft(sh, 6, 293)).toBe(false);
    });
  });
});
