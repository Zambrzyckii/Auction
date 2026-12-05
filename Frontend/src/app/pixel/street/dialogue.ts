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

export function nextExchange(prev: number, count: number, roll: number): number {
  const pick = Math.min(count - 2, Math.floor(roll * (count - 1)));
  return pick >= prev ? pick + 1 : pick;
}
