export type Mood = 'idle' | 'lead' | 'outbid' | 'won' | 'lost' | 'ended';

export interface BackdropAuction {
  readonly publicAuctionId: string;
  readonly sellerUserId: string;
  readonly currentWinningUserId: string | null;
  readonly status: 'Pending' | 'Active' | 'Closed' | 'Cancelled';
  readonly currentPrice: number;
  readonly endsOn: string;
  readonly itemName: string | null;
  readonly itemRarity: string | null;
}

export interface BackdropBid {
  readonly bidderUserId: string;
  readonly amount: number;
  readonly placedOn: string;
}

export interface BoardRow {
  readonly who: string;
  readonly amount: number;
  readonly me: boolean;
  readonly lead: boolean;
}

export interface BackdropInfo {
  readonly left: number | null;
  readonly price: number | null;
  readonly bids: number;
  readonly item: { readonly name: string; readonly rarity: string | null } | null;
  readonly list: readonly BoardRow[];
}

export const BOARD_ROWS = 8;

export function moodOf(
  auction: BackdropAuction | null,
  bids: readonly BackdropBid[] | null,
  me: string | null,
): Mood {
  if (!auction) return 'idle';
  const mine = me !== null && (bids ?? []).some((b) => b.bidderUserId === me);
  if (auction.status === 'Cancelled') return 'ended';
  if (auction.status === 'Closed') {
    if (me !== null && auction.currentWinningUserId === me) return 'won';
    return mine ? 'lost' : 'ended';
  }
  if (auction.status === 'Pending' || auction.sellerUserId === me) return 'idle';
  if (me !== null && auction.currentWinningUserId === me) return 'lead';
  return mine ? 'outbid' : 'idle';
}

export function infoOf(
  auction: BackdropAuction,
  bids: readonly BackdropBid[],
  me: string | null,
  labelOf: (bid: BackdropBid) => string,
  nowMs: number,
): BackdropInfo {
  const left =
    auction.status === 'Active' ? Math.max(0, (Date.parse(auction.endsOn) - nowMs) / 1000) : null;
  const list = bids.slice(0, BOARD_ROWS).map((b) => ({
    who: labelOf(b),
    amount: b.amount,
    me: me !== null && b.bidderUserId === me,
    lead: b.bidderUserId === auction.currentWinningUserId && b.amount === auction.currentPrice,
  }));
  const item = auction.itemName ? { name: auction.itemName, rarity: auction.itemRarity } : null;
  return { left, price: auction.currentPrice, bids: bids.length, item, list };
}

export function coherent(auction: BackdropAuction, bids: readonly BackdropBid[]): boolean {
  if (bids.length === 0) return auction.currentWinningUserId === null;
  const newest = bids[0];
  return (
    newest.amount === auction.currentPrice && newest.bidderUserId === auction.currentWinningUserId
  );
}
