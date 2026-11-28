import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { prefersReducedMotion } from '../casino/room-host';
import { acquireClock } from '../items/clock';
import { fontsReady } from '../street/fonts';
import { bootStreet, canRunScene, StreetBootDeps } from '../street/street-boot';
import type { BackdropEngine } from './backdrop-engine';
import { BackdropAuction, BackdropBid, BackdropInfo, coherent, infoOf, Mood, moodOf } from './mood';
import type { BoardState } from './scenes/board-live';

export const HOLD_MS = 3000;

export interface BackdropOpts {
  readonly host: HTMLElement;
  readonly mood: Mood;
  readonly reduced: boolean;
}

export interface BackdropFeed {
  readonly id: string;
  readonly mood: Mood;
  readonly info: BackdropInfo;
}

interface ReadPair {
  readonly auction: BackdropAuction;
  readonly bids: readonly BackdropBid[];
}

export function backdropDeps(): StreetBootDeps<BackdropOpts, BackdropEngine<BoardState>> {
  return {
    canRun: (canvas) => typeof ResizeObserver === 'function' && canRunScene(window, canvas),
    fontsReady: () => fontsReady(document.fonts),
    loadScene: () =>
      Promise.all([import('./backdrop-engine'), import('./scenes/board')]).then(
        ([engine, board]) =>
          (_canvas, opts) =>
            new engine.BackdropEngine(opts.host, board.BOARD, {
              mood: opts.mood,
              reduced: opts.reduced,
            }),
      ),
  };
}

@Component({
  selector: 'app-auction-backdrop',
  template:
    '<div class="bd-pane" data-side="left"><canvas></canvas></div><div class="bd-pane" data-side="right"><canvas></canvas></div>',
  host: {
    'aria-hidden': 'true',
    '[attr.data-mood]': 'feed()?.mood ?? null',
  },
})
export class AuctionBackdrop {
  readonly auction = input.required<BackdropAuction>();
  readonly bids = input<readonly BackdropBid[] | null>(null);
  readonly me = input<string | null>(null);
  readonly labelOf = input.required<(bid: BackdropBid) => string>();

  private readonly clock = acquireClock();
  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly pair = computed<ReadPair | null>(() => {
    const bids = this.bids();
    return bids === null ? null : { auction: this.auction(), bids };
  });
  private readonly disagrees = computed(() => {
    const pair = this.pair();
    return pair !== null && !coherent(pair.auction, pair.bids);
  });
  private readonly expired = signal(false);
  private readonly held = linkedSignal<
    { pair: ReadPair | null; disagrees: boolean; expired: boolean },
    ReadPair | null
  >({
    source: () => ({ pair: this.pair(), disagrees: this.disagrees(), expired: this.expired() }),
    computation: (source, previous) => {
      if (source.pair === null) return null;
      if (source.expired || !source.disagrees) return source.pair;
      return previous?.value ?? null;
    },
  });

  readonly feed = computed<BackdropFeed | null>(() => {
    const held = this.held();
    if (held === null) return null;
    const me = this.me();
    return {
      id: held.auction.publicAuctionId,
      mood: moodOf(held.auction, held.bids, me),
      info: infoOf(held.auction, held.bids, me, this.labelOf(), this.clock.now()),
    };
  });

  private readonly rendered = signal(false);
  private engine: BackdropEngine<BoardState> | null = null;
  private fedId: string | null = null;
  private booted = false;
  private alive = true;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(() => this.rendered.set(true));
    effect(() => {
      const disagrees = this.disagrees();
      untracked(() => {
        if (disagrees) this.hold();
        else this.settle();
      });
    });
    effect(() => {
      const feed = this.feed();
      if (feed === null || !this.rendered()) return;
      untracked(() => this.deliver(feed));
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private hold(): void {
    if (this.holdTimer !== undefined || this.expired()) return;
    this.holdTimer = setTimeout(() => {
      this.holdTimer = undefined;
      this.expired.set(true);
    }, HOLD_MS);
  }

  private settle(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
    this.expired.set(false);
  }

  private deliver(feed: BackdropFeed): void {
    if (this.engine) this.push(this.engine, feed);
    else void this.start(feed);
  }

  private push(engine: BackdropEngine<BoardState>, feed: BackdropFeed): void {
    const first = feed.id !== this.fedId;
    this.fedId = feed.id;
    engine.setMood(feed.mood, first);
    engine.setInfo(feed.info, first);
  }

  private async start(feed: BackdropFeed): Promise<void> {
    const canvas = this.host.querySelector('canvas');
    if (this.booted || canvas === null) return;
    this.booted = true;
    const opts: BackdropOpts = {
      host: this.host,
      mood: feed.mood,
      reduced: prefersReducedMotion(),
    };
    const engine = await bootStreet(canvas, opts, backdropDeps(), () => this.alive);
    if (!engine) return;
    if (!this.alive) {
      engine.destroy();
      return;
    }
    const latest = this.feed();
    if (latest) this.push(engine, latest);
    this.engine = engine;
  }

  private stop(): void {
    this.alive = false;
    clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
    this.engine?.destroy();
    this.engine = null;
    this.clock.release();
  }
}
