import { Auction, AuctionBid, MyAuction } from '../../core/api/models';
import { auctionGroups, endsOnUtc, fastBidAmount, fastBidBlock, isBidConfirmed } from './auction-rules';

const MY_ID = 'me-user';

function bid(overrides: Partial<AuctionBid>): AuctionBid {
  return {
    bidderUserId: 'cafebabe-0000-0000-0000-000000000000',
    amount: 200,
    placedOn: new Date().toISOString(),
    ...overrides,
  };
}

function mine(overrides: Partial<MyAuction>): MyAuction {
  return {
    publicAuctionId: 'auction-1',
    sellerUserId: MY_ID,
    currentWinningUserId: null,
    status: 'Active',
    currentPrice: 150,
    endsOn: new Date(Date.now() + 600_000).toISOString(),
    itemName: 'Rusty Sword',
    itemRarity: 'Common',
    itemOfficialPrice: 42,
    cancellationReason: null,
    createdOn: new Date(Date.now() - 60_000).toISOString(),
    ...overrides,
  };
}

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

describe('isBidConfirmed', () => {
  it('confirms when the history holds my id with my amount', () => {
    const history = [bid({ amount: 220 }), bid({ bidderUserId: MY_ID, amount: 200 })];
    expect(isBidConfirmed(history, MY_ID, 200)).toBe(true);
  });

  it('ignores someone else bidding the same amount', () => {
    expect(isBidConfirmed([bid({ amount: 200 })], MY_ID, 200)).toBe(false);
  });

  it('ignores my bids over other amounts', () => {
    expect(isBidConfirmed([bid({ bidderUserId: MY_ID, amount: 180 })], MY_ID, 200)).toBe(false);
  });

  it('never confirms while logged out', () => {
    expect(isBidConfirmed([bid({ bidderUserId: MY_ID, amount: 200 })], null, 200)).toBe(false);
  });
});

describe('endsOnUtc', () => {
  it('treats the input as local time and returns UTC ISO with a Z', () => {
    const inOneHour = new Date(Date.now() + 3_600_000);
    const result = endsOnUtc(toLocalInput(inOneHour));
    expect(result).not.toBeNull();
    expect(result!.endsWith('Z')).toBe(true);
    const roundTrip = new Date(result!).getTime();
    expect(Math.abs(roundTrip - inOneHour.getTime())).toBeLessThan(60_000);
  });

  it('rejects an end sooner than one minute from now', () => {
    expect(endsOnUtc(toLocalInput(new Date(Date.now() + 30_000)))).toBeNull();
    expect(endsOnUtc(toLocalInput(new Date(Date.now() - 3_600_000)))).toBeNull();
  });

  it('rejects an end beyond thirty days', () => {
    expect(endsOnUtc(toLocalInput(new Date(Date.now() + 31 * 24 * 3_600_000)))).toBeNull();
  });

  it('rejects garbage input', () => {
    expect(endsOnUtc('')).toBeNull();
    expect(endsOnUtc('not-a-date')).toBeNull();
  });
});

describe('auctionGroups', () => {
  it('keeps pending and active auctions running, the rest finished, in server order', () => {
    const groups = auctionGroups([
      mine({ publicAuctionId: 'closed-new', status: 'Closed' }),
      mine({ publicAuctionId: 'pending', status: 'Pending' }),
      mine({ publicAuctionId: 'cancelled', status: 'Cancelled' }),
      mine({ publicAuctionId: 'active', status: 'Active' }),
    ]);
    expect(groups.running.map((a) => a.publicAuctionId)).toEqual(['pending', 'active']);
    expect(groups.finished.map((a) => a.publicAuctionId)).toEqual(['closed-new', 'cancelled']);
  });

  it('returns two empty groups for an empty list', () => {
    expect(auctionGroups([])).toEqual({ running: [], finished: [] });
  });
});

describe('fastBidAmount', () => {
  it.each([
    [100, 105],
    [20, 21],
    [1, 2],
    [19.99, 21],
    [0.5, 1],
    [1000, 1050],
  ])('turns %s into %s', (price, expected) => {
    expect(fastBidAmount(price)).toBe(expected);
  });
});

describe('fastBidBlock', () => {
  const auction: Auction = mine({ sellerUserId: 'seller', currentWinningUserId: 'leader' });

  it('asks a logged out visitor to log in', () => {
    expect(fastBidBlock(auction, null)).toBe('Log in to bid.');
  });

  it('refuses the seller', () => {
    expect(fastBidBlock(auction, 'seller')).toBe('You cannot bid on your own auction.');
  });

  it('refuses the current leader', () => {
    expect(fastBidBlock(auction, 'leader')).toBe('You are already the highest bidder.');
  });

  it('lets anyone else bid', () => {
    expect(fastBidBlock(auction, 'other')).toBeNull();
  });
});
