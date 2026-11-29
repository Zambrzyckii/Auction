import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { prefersReducedMotion } from '../casino/room-host';
import { bootStreet } from '../street/street-boot';
import type { CardFace, CardPalette } from './card-art';
import { cardArtDeps, CardArtHandle, readPalette } from './card-boot';
import { cardNumber, isLongName, levelText, SET_CODE, sinceText } from './card-print';
import { type CardTier, hasRingGlint, sweepBandOf, TIER_WORD, tierOf } from './card-tier';
import { PixelPhoto } from './pixel-photo';

export const LVUP_MS = 1200;
export const REPRINT_MS = 1700;
export const SLEEVE_OUT_MS = 420;

const CARD_ART_W = 104;

export function sheenOf(clientX: number, left: number, width: number): number | null {
  if (width <= 0) return null;
  const px = Math.round(((clientX - left) / width) * CARD_ART_W);
  return Math.min(CARD_ART_W, Math.max(0, px));
}

interface Painter {
  readonly handle: CardArtHandle;
  readonly pal: CardPalette;
}

function sameFace(a: CardFace, b: CardFace): boolean {
  return (
    a.tier === b.tier && a.noPhoto === b.noPhoto && a.since === b.since && a.number === b.number
  );
}

function flip(count: number): 'a' | 'b' {
  return count % 2 === 1 ? 'a' : 'b';
}

@Component({
  selector: 'app-player-card',
  imports: [PixelPhoto],
  templateUrl: './player-card.html',
  host: {
    '[attr.data-sealed]': "shown() ? '' : null",
  },
})
export class PlayerCard {
  readonly username = input.required<string>();
  readonly level = input.required<number | null>();
  readonly memberSince = input.required<string | null>();
  readonly userId = input.required<string>();
  readonly avatarUrl = input<string | null>(null);
  readonly sealed = input(false);

  protected readonly tier = computed(() => tierOf(this.level()));
  protected readonly long = computed(() => isLongName(this.username()));
  protected readonly levelPrint = computed(() => levelText(this.level()));
  protected readonly stampWord = computed(() => TIER_WORD[this.tier()]);
  protected readonly sweepBand = computed(() => sweepBandOf(this.tier()));
  protected readonly ringGlint = computed(() => hasRingGlint(this.tier()));
  protected readonly lvup = signal<'a' | 'b' | null>(null);
  protected readonly reprint = signal<'a' | 'b' | null>(null);
  protected readonly sheen = signal<number | null>(null);
  protected readonly shown = signal(false);
  protected readonly sleeveIn = signal(false);
  protected readonly sleeveOut = signal(false);

  private readonly face = computed<CardFace>(
    () => ({
      tier: this.tier(),
      noPhoto: !this.avatarUrl(),
      since: sinceText(this.memberSince()),
      set: SET_CODE,
      number: cardNumber(this.userId()),
    }),
    { equal: sameFace },
  );

  private readonly cardEl = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly baseEl = viewChild.required<ElementRef<HTMLCanvasElement>>('base');
  private readonly topEl = viewChild.required<ElementRef<HTMLCanvasElement>>('top');
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly painter = signal<Painter | null>(null);

  private alive = true;
  private previous: { readonly level: number | null; readonly tier: CardTier } | null = null;
  private previousSealed: boolean | null = null;
  private lvups = 0;
  private reprints = 0;
  private lvupTimer: ReturnType<typeof setTimeout> | undefined;
  private reprintTimer: ReturnType<typeof setTimeout> | undefined;
  private outTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(() => void this.start());
    effect(() => {
      const level = this.level();
      untracked(() => this.onLevel(level));
    });
    effect(() => {
      const sealed = this.sealed();
      untracked(() => this.onSealed(sealed));
    });
    effect(() => {
      const painter = this.painter();
      const face = this.face();
      if (!painter) return;
      painter.handle.art.paintCardBase(this.baseEl().nativeElement, painter.pal, face);
    });
    effect(() => {
      const painter = this.painter();
      const tier = this.tier();
      if (!painter) return;
      painter.handle.art.paintCardTop(this.topEl().nativeElement, painter.pal, { tier });
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected track(event: MouseEvent): void {
    if (prefersReducedMotion()) return;
    const box = this.cardEl().nativeElement.getBoundingClientRect();
    this.sheen.set(sheenOf(event.clientX, box.left, box.width));
  }

  protected release(): void {
    this.sheen.set(null);
  }

  private async start(): Promise<void> {
    const handle = await bootStreet(
      this.baseEl().nativeElement,
      null,
      cardArtDeps(),
      () => this.alive,
    );
    if (!handle) return;
    if (!this.alive) {
      handle.destroy();
      return;
    }
    this.painter.set({ handle, pal: readPalette(handle.art, this.hostEl.nativeElement) });
  }

  private onLevel(level: number | null): void {
    const tier = tierOf(level);
    const from = this.previous;
    this.previous = { level, tier };
    if (!from || level === null || from.level === null || level <= from.level) return;
    if (prefersReducedMotion()) return;
    this.lvup.set(flip(++this.lvups));
    clearTimeout(this.lvupTimer);
    this.lvupTimer = setTimeout(() => this.lvup.set(null), LVUP_MS);
    if (from.tier === tier) return;
    this.reprint.set(flip(++this.reprints));
    clearTimeout(this.reprintTimer);
    this.reprintTimer = setTimeout(() => this.reprint.set(null), REPRINT_MS);
  }

  private onSealed(sealed: boolean): void {
    const before = this.previousSealed;
    this.previousSealed = sealed;
    if (before === null) {
      this.shown.set(sealed);
      return;
    }
    if (sealed === before) return;
    clearTimeout(this.outTimer);
    if (sealed) {
      this.shown.set(true);
      this.sleeveOut.set(false);
      this.sleeveIn.set(!prefersReducedMotion());
      return;
    }
    this.sleeveIn.set(false);
    if (prefersReducedMotion()) {
      this.sleeveOut.set(false);
      this.shown.set(false);
      return;
    }
    this.sleeveOut.set(true);
    this.outTimer = setTimeout(() => {
      this.shown.set(false);
      this.sleeveOut.set(false);
    }, SLEEVE_OUT_MS);
  }

  private stop(): void {
    this.alive = false;
    clearTimeout(this.lvupTimer);
    clearTimeout(this.reprintTimer);
    clearTimeout(this.outTimer);
    this.painter()?.handle.destroy();
    this.painter.set(null);
  }
}
