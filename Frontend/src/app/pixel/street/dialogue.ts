export type Exchange = [[string, string], [string, string]];

export const CHAT: Exchange[] = [
  [
    ['Unit 7 said 9,000.', 'Got a mattress.'],
    ['Bid late and the', 'clock adds 30 s.'],
  ],
  [
    ['The window lent', 'me 200 bucks.'],
    ['Wants 220 back', 'in one minute.'],
  ],
  [
    ['That pawnshop is', 'boarded for good?'],
    ['Move a million', 'and buy the keys.'],
  ],
  [
    ['Estimate said', '500 to 900.'],
    ['It sold for 40.', 'Estimates lie.'],
  ],
  [
    ['Crack a storage', 'unit tonight?'],
    ['Last one ate', 'my whole $300.'],
  ],
  [
    ['I owe the window', '220 by noon.'],
    ['Pay it back or', 'the guys visit.'],
  ],
  [
    ['Card room is', 'packed tonight.'],
    ['Chips go fast', 'in there.'],
  ],
  [
    ['Level up paid me', 'a nice bonus.'],
    ['Keep climbing,', 'it keeps paying.'],
  ],
  [
    ['Found a lamp in', 'a junk box.'],
    ['Sold it for', 'three grand.'],
  ],
  [
    ['My old radio sold', 'for 800 bucks.'],
    ['And I threw out', 'a whole box.'],
  ],
  [
    ['Is the pawnshop', 'open for you?'],
    ['Not till I move', 'a million.'],
  ],
  [
    ['Never bid on a', 'sealed box.'],
    ['That sealed box', 'paid my rent.'],
  ],
  [
    ['The fast bid', 'button scares me.'],
    ['Hold it down', 'and pray.'],
  ],
  [
    ['They cash any', 'check here.'],
    ['Even the ones', 'that bounce?'],
  ],
  [
    ['Sniped it with', '2 s to go!'],
    ['Then the clock', 'added 30 more.'],
  ],
  [
    ['I hate roulette.', 'Red again!'],
    ['Stick to bidding.', 'Less luck needed.'],
  ],
  [
    ['Loan is due in', 'a minute!'],
    ['Go to the window,', 'not the casino.'],
  ],
  [
    ['Rare means rare,', 'right?'],
    ['Only if someone', 'else bids on it.'],
  ],
];

export const MAX_LINE_W = 61;

export const ADVANCE: Record<string, number> = {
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
  D: 5,
  J: 4,
  Q: 5,
  V: 6,
  X: 6,
  Y: 6,
  Z: 5,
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
  q: 4,
  r: 3,
  s: 4,
  t: 3,
  u: 4,
  v: 4,
  w: 6,
  x: 4,
  y: 4,
};

export const lineWidth = (line: string): number =>
  [...line].reduce((sum, ch) => sum + (ADVANCE[ch] ?? Infinity), 0);

export function nextExchange(prev: number, count: number, roll: number): number {
  const pick = Math.min(count - 2, Math.floor(roll * (count - 1)));
  return pick >= prev ? pick + 1 : pick;
}
