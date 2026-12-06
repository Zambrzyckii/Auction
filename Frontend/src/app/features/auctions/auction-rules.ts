import { Auction, AuctionBid, AuctionStatus, MyAuction } from '../../core/api/models';

export interface AuctionGroups {
  readonly running: readonly MyAuction[];
  readonly finished: readonly MyAuction[];
}

const RUNNING_STATUSES: ReadonlySet<AuctionStatus> = new Set(['Pending', 'Active']);

export function auctionGroups(auctions: readonly MyAuction[]): AuctionGroups {
  return {
    running: auctions.filter((a) => RUNNING_STATUSES.has(a.status)),
    finished: auctions.filter((a) => !RUNNING_STATUSES.has(a.status)),
  };
}

export function isBidConfirmed(
  bids: readonly AuctionBid[],
  userId: string | null,
  amount: number,
): boolean {
  if (!bids.some((b) => b.bidderUserId === userId && amount === b.amount)) return false;

  return true;
}

export const MIN_LEAD_MS = 60_000;
export const MAX_LEAD_MS = 30 * 24 * 60 * 60 * 1000;

export function endsOnUtc(local: string): string | null {
  const date = new Date(local);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const lead = date.getTime() - Date.now();
  if (lead < MIN_LEAD_MS || lead > MAX_LEAD_MS) {
    return null;
  }
  return date.toISOString();
}

export interface QuickListPreset {
  readonly id: string;
  readonly label: string;
  readonly factor: number;
  readonly minutes: number;
}

export const QUICK_LIST: readonly QuickListPreset[] = [
  { id: 'shop-price', label: 'Shop price · 1 h', factor: 1, minutes: 60 },
  { id: 'quick-flip', label: 'Quick flip · 15 min', factor: 0.8, minutes: 15 },
  { id: 'long-haul', label: 'Long haul · 24 h', factor: 1.2, minutes: 1440 },
];

export function quickPrice(preset: QuickListPreset, officialPrice: number): number {
  return Math.max(1, Math.round(officialPrice * preset.factor));
}

export function quickListing(
  preset: QuickListPreset,
  officialPrice: number,
  now: Date,
): { readonly startingPrice: number; readonly endsOn: string } {
  return {
    startingPrice: quickPrice(preset, officialPrice),
    endsOn: new Date(now.getTime() + preset.minutes * 60_000).toISOString(),
  };
}

export function fastBidAmount(price: number): number {
  return Math.max(Math.ceil((Math.round(price * 100) * 105) / 10000), Math.floor(price) + 1);
}

export function fastBidBlock(auction: Auction, userId: string | null): string | null {
  if (userId === null) {
    return 'Log in to bid.';
  }
  if (userId === auction.sellerUserId) {
    return 'You cannot bid on your own auction.';
  }
  if (userId === auction.currentWinningUserId) {
    return 'You are already the highest bidder.';
  }
  return null;
}

export const FAST_CONFIRM_MS = 20_000;
export const NOTE_MS = 4000;
export const HIT_MS = 1400;
export const WON_MS = 900;
export const OUTBID_MS = 90_000;

const money = new Intl.NumberFormat('en-US');

export interface PendingFastBid {
  readonly amount: number;
  readonly placedAt: number;
}

export type FastBidOutcome =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'confirmed' }
  | { readonly kind: 'moved'; readonly price: number }
  | { readonly kind: 'timeout' };

export interface RowNote {
  readonly text: string;
  readonly tone: 'ok' | 'warn' | 'bad';
}

export function settleFastBid(
  pending: PendingFastBid,
  auction: Auction | undefined,
  userId: string | null,
  now: number,
): FastBidOutcome {
  if (auction !== undefined && auction.currentWinningUserId !== null) {
    const leader = auction.currentWinningUserId;
    if (leader === userId && auction.currentPrice === pending.amount) {
      return { kind: 'confirmed' };
    }
    if (leader !== userId && auction.currentPrice >= pending.amount) {
      return { kind: 'moved', price: auction.currentPrice };
    }
  }
  if (now - pending.placedAt >= FAST_CONFIRM_MS) {
    return { kind: 'timeout' };
  }
  return { kind: 'waiting' };
}

export function fastBidNote(outcome: FastBidOutcome, pending: PendingFastBid): RowNote | null {
  switch (outcome.kind) {
    case 'confirmed':
      return { text: `Bid placed. $${money.format(pending.amount)} locked.`, tone: 'ok' };
    case 'moved':
      return {
        text: `Outbid before your bid landed. Fast bid is now $${money.format(fastBidAmount(outcome.price))}.`,
        tone: 'warn',
      };
    case 'timeout':
      return { text: 'Bid not confirmed. It may have been rejected.', tone: 'bad' };
    case 'waiting':
      return null;
  }
}

export function outbidBetween(
  previous: readonly Auction[],
  next: readonly Auction[],
  userId: string | null,
): string[] {
  if (userId === null) {
    return [];
  }
  const led = new Set(
    previous.filter((a) => a.currentWinningUserId === userId).map((a) => a.publicAuctionId),
  );
  return next
    .filter(
      (a) =>
        led.has(a.publicAuctionId) &&
        a.currentWinningUserId !== null &&
        a.currentWinningUserId !== userId,
    )
    .map((a) => a.publicAuctionId);
}

export function leaderIds(auctions: readonly Auction[], userId: string | null): string[] {
  const ids = new Set<string>();
  for (const auction of auctions) {
    const leader = auction.currentWinningUserId;
    if (leader !== null && leader !== userId) {
      ids.add(leader);
    }
  }
  return [...ids];
}
