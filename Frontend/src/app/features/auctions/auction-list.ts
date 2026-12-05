import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, WritableSignal, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { tap } from 'rxjs';
import { toApiError } from '../../core/api/api-error';
import { Auction } from '../../core/api/models';
import { Session } from '../../core/auth/session';
import { timeLeft } from '../../core/format/time-left';
import { startPolling } from '../../core/polling/poll';
import { ProfileDirectory } from '../../core/profiles/profile-directory';
import { AUCTION_SETTLE_MS } from '../../core/push/push-topics';
import { refreshOn } from '../../core/push/refresh-on';
import { FastBid } from '../../pixel/auctions/fast-bid';
import { HallNav } from '../../pixel/auctions/hall-nav';
import { PriceBump } from '../../pixel/auctions/price-bump';
import { acquireClock } from '../../pixel/items/clock';
import { Countdown } from '../../pixel/items/countdown';
import { ItemTile } from '../../pixel/items/item-tile';
import {
  FAST_CONFIRM_MS,
  FastBidOutcome,
  HIT_MS,
  NOTE_MS,
  PendingFastBid,
  RowNote,
  WON_MS,
  fastBidAmount,
  fastBidBlock,
  fastBidNote,
  leaderIds,
  outbidActive,
  outbidBetween,
  settleFastBid,
} from './auction-rules';

const POLL_MS = 10_000;

type Side = 'a' | 'b';
type RowMap<T> = WritableSignal<ReadonlyMap<string, T>>;

@Component({
  selector: 'app-auction-list',
  imports: [DecimalPipe, RouterLink, ItemTile, Countdown, HallNav, PriceBump, FastBid],
  templateUrl: './auction-list.html',
})
export class AuctionList {
  private readonly http = inject(HttpClient);
  private readonly directory = inject(ProfileDirectory);
  private readonly destroyRef = inject(DestroyRef);
  private readonly clock = acquireClock();
  readonly session = inject(Session);

  private readonly pendingFast = signal<ReadonlyMap<string, PendingFastBid>>(new Map());
  private readonly notes = signal<ReadonlyMap<string, RowNote>>(new Map());
  private readonly hits = signal<ReadonlyMap<string, Side>>(new Map());
  private readonly wins = signal<ReadonlyMap<string, Side>>(new Map());
  private readonly outbidAt = signal<ReadonlyMap<string, number>>(new Map());
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private previous: readonly Auction[] | null = null;

  readonly poller = startPolling(
    () => this.http.get<Auction[]>('/api/auctions?limit=50').pipe(tap((rows) => this.onPoll(rows))),
    POLL_MS,
  );

  readonly timeLeft = timeLeft;

  constructor() {
    refreshOn(this.poller, 'AuctionListChanged', undefined, AUCTION_SETTLE_MS);
    refreshOn(this.poller, 'AuctionChanged', undefined, AUCTION_SETTLE_MS);
    this.destroyRef.onDestroy(() => {
      this.timers.forEach((timer) => clearTimeout(timer));
      this.clock.release();
    });
  }

  leaderOf(auction: Auction): string {
    const leader = auction.currentWinningUserId;
    if (leader === null) {
      return 'No bids yet';
    }
    if (leader === this.session.userId()) {
      return 'You';
    }
    return this.directory.label(leader);
  }

  fastBid(auction: Auction): void {
    const id = auction.publicAuctionId;
    if (this.pendingFast().has(id) || fastBidBlock(auction, this.session.userId()) !== null) {
      return;
    }
    const amount = fastBidAmount(auction.currentPrice);
    this.remove(this.notes, id);
    this.pendingFast.update((map) => new Map(map).set(id, { amount, placedAt: Date.now() }));
    this.later(`confirm:${id}`, FAST_CONFIRM_MS, () => this.settlePending(this.poller.value()));
    this.http
      .post(`/api/auctions/${encodeURIComponent(id)}/bid`, { amount })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (err: unknown) => {
          this.clearPending(id);
          this.put(this.notes, 'note', id, { text: toApiError(err).message, tone: 'bad' }, NOTE_MS);
        },
      });
  }

  protected rowLead(auction: Auction): 'me' | null {
    return this.isMine(auction) ? 'me' : null;
  }

  protected rowOwn(auction: Auction): 'true' | null {
    return auction.sellerUserId === this.session.userId() ? 'true' : null;
  }

  protected rowOutbid(auction: Auction): 'true' | null {
    return this.isOutbid(auction) ? 'true' : null;
  }

  protected rowHit(auction: Auction): Side | null {
    return this.hits().get(auction.publicAuctionId) ?? null;
  }

  protected rowWon(auction: Auction): Side | null {
    return this.wins().get(auction.publicAuctionId) ?? null;
  }

  protected rowNote(auction: Auction): RowNote | null {
    return this.notes().get(auction.publicAuctionId) ?? null;
  }

  protected fastAmount(auction: Auction): number {
    return fastBidAmount(auction.currentPrice);
  }

  protected fastReason(auction: Auction): string | null {
    return fastBidBlock(auction, this.session.userId());
  }

  protected fastPending(auction: Auction): boolean {
    return this.pendingFast().has(auction.publicAuctionId);
  }

  protected fastLabel(auction: Auction): string {
    return this.isOutbid(auction) ? 'Bid back' : 'Hold to bid';
  }

  private isMine(auction: Auction): boolean {
    const leader = auction.currentWinningUserId;
    return leader !== null && leader === this.session.userId();
  }

  private isOutbid(auction: Auction): boolean {
    return outbidActive(this.outbidAt().get(auction.publicAuctionId), this.clock.now());
  }

  private onPoll(rows: readonly Auction[]): void {
    const userId = this.session.userId();
    this.directory.ensure(leaderIds(rows, userId));
    const before = this.previous;
    this.previous = rows;
    if (before !== null) {
      for (const id of outbidBetween(before, rows, userId)) {
        this.markOutbid(id);
      }
    }
    this.settlePending(rows);
  }

  private markOutbid(id: string): void {
    this.put(this.hits, 'hit', id, this.flip(this.hits().get(id)), HIT_MS);
    this.outbidAt.update((map) => new Map(map).set(id, Date.now()));
  }

  private settlePending(rows: readonly Auction[] | null): void {
    const userId = this.session.userId();
    for (const [id, pending] of this.pendingFast()) {
      const auction = rows?.find((row) => row.publicAuctionId === id);
      const outcome = settleFastBid(pending, auction, userId, Date.now());
      if (outcome.kind !== 'waiting') {
        this.finishFast(id, pending, outcome);
      }
    }
  }

  private finishFast(id: string, pending: PendingFastBid, outcome: FastBidOutcome): void {
    this.clearPending(id);
    const note = fastBidNote(outcome, pending);
    if (note !== null) {
      this.put(this.notes, 'note', id, note, NOTE_MS);
    }
    if (outcome.kind === 'confirmed') {
      this.put(this.wins, 'won', id, this.flip(this.wins().get(id)), WON_MS);
      this.remove(this.outbidAt, id);
    }
  }

  private clearPending(id: string): void {
    this.remove(this.pendingFast, id);
    clearTimeout(this.timers.get(`confirm:${id}`));
    this.timers.delete(`confirm:${id}`);
  }

  private flip(side: Side | undefined): Side {
    return side === 'a' ? 'b' : 'a';
  }

  private put<T>(map: RowMap<T>, name: string, id: string, value: T, ms: number): void {
    map.update((rows) => new Map(rows).set(id, value));
    this.later(`${name}:${id}`, ms, () => this.remove(map, id));
  }

  private remove<T>(map: RowMap<T>, id: string): void {
    map.update((rows) => {
      const next = new Map(rows);
      next.delete(id);
      return next;
    });
  }

  private later(key: string, ms: number, run: () => void): void {
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        run();
      }, ms),
    );
  }
}
