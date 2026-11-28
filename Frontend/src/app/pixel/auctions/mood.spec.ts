import { coherent, infoOf, moodOf } from './mood';
import type { BackdropAuction, BackdropBid } from './mood';

const ME = 'me';
const OTHER = 'other';
const SELLER = 'seller';

const auction = (over: Partial<BackdropAuction> = {}): BackdropAuction => ({
  publicAuctionId: 'a1',
  sellerUserId: SELLER,
  currentWinningUserId: null,
  status: 'Active',
  currentPrice: 100,
  endsOn: '2026-11-28T12:01:00.000Z',
  itemName: 'Brass Key',
  itemRarity: 'Rare',
  ...over,
});

const bid = (bidderUserId: string, amount: number): BackdropBid => ({
  bidderUserId,
  amount,
  placedOn: '2026-11-28T12:00:00.000Z',
});

describe('moodOf', () => {
  it('is idle without an auction', () => {
    expect(moodOf(null, [], ME)).toBe('idle');
  });

  it('is ended for a cancelled auction whoever you are', () => {
    const a = auction({ status: 'Cancelled', currentWinningUserId: ME });
    expect(moodOf(a, [bid(ME, 100)], ME)).toBe('ended');
  });

  it('is won when you are the winner of a closed auction', () => {
    const a = auction({ status: 'Closed', currentWinningUserId: ME });
    expect(moodOf(a, [bid(ME, 100)], ME)).toBe('won');
  });

  it('is lost when you bid on a closed auction someone else won', () => {
    const a = auction({ status: 'Closed', currentWinningUserId: OTHER });
    expect(moodOf(a, [bid(OTHER, 100), bid(ME, 90)], ME)).toBe('lost');
  });

  it('is ended when you never bid on a closed auction', () => {
    const a = auction({ status: 'Closed', currentWinningUserId: OTHER });
    expect(moodOf(a, [bid(OTHER, 100)], ME)).toBe('ended');
  });

  it('is ended on a closed auction when me is null', () => {
    const a = auction({ status: 'Closed', currentWinningUserId: OTHER });
    expect(moodOf(a, [bid(OTHER, 100)], null)).toBe('ended');
  });

  it('is idle for a pending auction', () => {
    const a = auction({ status: 'Pending', currentWinningUserId: ME });
    expect(moodOf(a, [bid(ME, 100)], ME)).toBe('idle');
  });

  it('is idle for the seller even when the seller is the winner', () => {
    const a = auction({ sellerUserId: ME, currentWinningUserId: ME });
    expect(moodOf(a, [bid(ME, 100)], ME)).toBe('idle');
  });

  it('is lead when you are the winner of an active auction', () => {
    const a = auction({ currentWinningUserId: ME });
    expect(moodOf(a, [bid(ME, 100)], ME)).toBe('lead');
  });

  it('is outbid when you bid and someone else leads', () => {
    const a = auction({ currentWinningUserId: OTHER });
    expect(moodOf(a, [bid(OTHER, 100), bid(ME, 90)], ME)).toBe('outbid');
  });

  it('is idle when you never bid on an active auction', () => {
    const a = auction({ currentWinningUserId: OTHER });
    expect(moodOf(a, [bid(OTHER, 100)], ME)).toBe('idle');
  });

  it('is idle when me is null and nobody leads', () => {
    expect(moodOf(auction(), [], null)).toBe('idle');
  });

  it('never matches a null me against a null winner', () => {
    const a = auction({ status: 'Closed', currentWinningUserId: null });
    expect(moodOf(a, [], null)).toBe('ended');
  });

  it('treats null bids as no bids', () => {
    const a = auction({ currentWinningUserId: OTHER });
    expect(moodOf(a, null, ME)).toBe('idle');
  });
});

describe('infoOf', () => {
  const now = Date.parse('2026-11-28T12:00:00.000Z');
  const label = (b: BackdropBid) => `label-${b.bidderUserId}`;

  it('gives the seconds left for an active auction', () => {
    const a = auction({ endsOn: new Date(now + 47500).toISOString() });
    expect(infoOf(a, [], ME, label, now).left).toBe(47.5);
  });

  it('floors the time left at 0 once the end has passed', () => {
    const a = auction({ endsOn: new Date(now - 5000).toISOString() });
    expect(infoOf(a, [], ME, label, now).left).toBe(0);
  });

  it.each(['Closed', 'Pending', 'Cancelled'] as const)('gives a null left when %s', (status) => {
    const a = auction({ status, endsOn: new Date(now + 47500).toISOString() });
    expect(infoOf(a, [], ME, label, now).left).toBeNull();
  });

  it('carries the price and the number of bids', () => {
    const bids = Array.from({ length: 11 }, (_, i) => bid(OTHER, 100 - i));
    const info = infoOf(auction({ currentPrice: 123 }), bids, ME, label, now);
    expect(info.price).toBe(123);
    expect(info.bids).toBe(11);
  });

  it('lists the first 8 bids in input order', () => {
    const bids = Array.from({ length: 11 }, (_, i) => bid(`u${i}`, 200 - i));
    const list = infoOf(auction(), bids, ME, label, now).list;
    expect(list.map((r) => r.amount)).toEqual([200, 199, 198, 197, 196, 195, 194, 193]);
  });

  it('takes who from labelOf', () => {
    const list = infoOf(auction(), [bid(OTHER, 100)], ME, label, now).list;
    expect(list[0].who).toBe('label-other');
  });

  it('marks me only on the bidder equal to me', () => {
    const list = infoOf(auction(), [bid(OTHER, 100), bid(ME, 90)], ME, label, now).list;
    expect(list.map((r) => r.me)).toEqual([false, true]);
  });

  it('marks no row as me when me is null', () => {
    const list = infoOf(auction(), [bid(OTHER, 100), bid(ME, 90)], null, label, now).list;
    expect(list.every((r) => !r.me)).toBe(true);
  });

  it('marks lead only when the bidder and the amount both match', () => {
    const a = auction({ currentWinningUserId: OTHER, currentPrice: 100 });
    const bids = [bid(OTHER, 100), bid(OTHER, 90), bid(ME, 100)];
    const list = infoOf(a, bids, ME, label, now).list;
    expect(list.map((r) => r.lead)).toEqual([true, false, false]);
  });

  it('gives the item with its rarity', () => {
    const item = infoOf(auction(), [], ME, label, now).item;
    expect(item).toEqual({ name: 'Brass Key', rarity: 'Rare' });
  });

  it('gives a null item for a null or empty name', () => {
    expect(infoOf(auction({ itemName: null }), [], ME, label, now).item).toBeNull();
    expect(infoOf(auction({ itemName: '' }), [], ME, label, now).item).toBeNull();
  });
});

describe('coherent', () => {
  it('holds for no bids and no winner', () => {
    expect(coherent(auction(), [])).toBe(true);
  });

  it('fails for no bids and a winner', () => {
    expect(coherent(auction({ currentWinningUserId: OTHER }), [])).toBe(false);
  });

  it('holds when the newest bid matches the price and the winner', () => {
    const a = auction({ currentWinningUserId: OTHER, currentPrice: 100 });
    expect(coherent(a, [bid(OTHER, 100), bid(ME, 90)])).toBe(true);
  });

  it('fails when the newest bid has another amount', () => {
    const a = auction({ currentWinningUserId: OTHER, currentPrice: 110 });
    expect(coherent(a, [bid(OTHER, 100)])).toBe(false);
  });

  it('fails when the right amount comes from another bidder', () => {
    const a = auction({ currentWinningUserId: OTHER, currentPrice: 100 });
    expect(coherent(a, [bid(ME, 100)])).toBe(false);
  });
});
