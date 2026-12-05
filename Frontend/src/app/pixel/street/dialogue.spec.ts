import { CHAT, MAX_LINE_W, nextExchange } from './dialogue';

const ADVANCE: Record<string, number> = {
  ' ': 2,
  '!': 2,
  $: 4,
  ',': 2,
  '.': 2,
  '?': 4,
  '0': 4,
  '2': 4,
  '3': 4,
  '4': 4,
  '5': 4,
  '7': 4,
  '8': 4,
  '9': 4,
  A: 5,
  B: 5,
  C: 5,
  E: 5,
  F: 5,
  G: 5,
  H: 5,
  I: 2,
  K: 5,
  L: 5,
  M: 6,
  N: 5,
  O: 5,
  P: 5,
  R: 5,
  S: 5,
  T: 4,
  U: 5,
  W: 6,
  a: 4,
  b: 4,
  c: 4,
  d: 4,
  e: 4,
  f: 3,
  g: 4,
  h: 4,
  i: 2,
  j: 3,
  k: 4,
  l: 2,
  m: 6,
  n: 4,
  o: 4,
  p: 4,
  r: 3,
  s: 4,
  t: 3,
  u: 4,
  v: 4,
  w: 6,
  x: 4,
  y: 4,
};

const lineWidth = (line: string): number =>
  [...line].reduce((sum, ch) => sum + (ADVANCE[ch] ?? Infinity), 0);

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
