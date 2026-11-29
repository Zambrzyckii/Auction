import { boardHit, boardRect } from './city';
import { Sprite } from './pix';

describe('billboard hit area', () => {
  const bill = { s: new Sprite(1, 1), w: 60, h: 80, x: 100, y: 20 };

  it('hits every corner of the board rectangle and nothing just outside it', () => {
    const r = boardRect(bill);

    expect(boardHit(bill, r.x, r.y)).toBe(true);
    expect(boardHit(bill, r.x + r.w - 1, r.y + r.h - 1)).toBe(true);
    expect(boardHit(bill, r.x - 1, r.y)).toBe(false);
    expect(boardHit(bill, r.x + r.w, r.y)).toBe(false);
    expect(boardHit(bill, r.x, r.y - 1)).toBe(false);
    expect(boardHit(bill, r.x, r.y + r.h)).toBe(false);
  });
});
