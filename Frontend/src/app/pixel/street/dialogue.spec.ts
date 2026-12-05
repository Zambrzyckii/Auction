import { CHAT, MAX_LINE_W, lineWidth, nextExchange } from './dialogue';

describe('street dialogue', () => {
  it('holds at least 16 exchanges of two lines per speaker', () => {
    expect(CHAT.length).toBeGreaterThanOrEqual(16);
    for (const exchange of CHAT) {
      expect(exchange).toHaveLength(2);
      for (const speech of exchange) expect(speech).toHaveLength(2);
    }
  });

  it('keeps every line within the bubble width limit', () => {
    for (const line of CHAT.flat(2)) {
      expect(lineWidth(line), line).toBeLessThanOrEqual(MAX_LINE_W);
    }
  });

  it('repeats no exchange', () => {
    const keys = CHAT.map((exchange) => exchange.flat().join('|'));

    expect(new Set(keys).size).toBe(keys.length);
  });

  describe('nextExchange', () => {
    it('never returns the previous exchange and always stays in range', () => {
      for (let prev = 0; prev < CHAT.length; prev++) {
        for (const roll of [0, 0.25, 0.5, 0.75, 0.999999]) {
          const next = nextExchange(prev, CHAT.length, roll);

          expect(next).not.toBe(prev);
          expect(next).toBeGreaterThanOrEqual(0);
          expect(next).toBeLessThan(CHAT.length);
        }
      }
    });

    it('can reach every other exchange', () => {
      const reached = new Set<number>();
      for (let k = 0; k < 100; k++) reached.add(nextExchange(3, CHAT.length, k / 100));

      expect(reached.size).toBe(CHAT.length - 1);
    });
  });
});
