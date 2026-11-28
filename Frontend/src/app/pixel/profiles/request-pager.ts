import {
  afterNextRender,
  Component,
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
import type { CardPalette } from './card-art';
import { cardArtDeps, CardArtHandle, readPalette } from './card-boot';

export const BUZZ_MS = 820;

interface Painter {
  readonly handle: CardArtHandle;
  readonly pal: CardPalette;
}

function flip(count: number): 'a' | 'b' {
  return count % 2 === 1 ? 'a' : 'b';
}

@Component({
  selector: 'app-request-pager',
  templateUrl: './request-pager.html',
  host: {
    'aria-hidden': 'true',
    '[attr.data-buzz]': 'buzz()',
  },
})
export class RequestPager {
  readonly count = input.required<number>();

  protected readonly buzz = signal<'a' | 'b' | null>(null);
  private readonly lit = signal(false);
  private readonly painter = signal<Painter | null>(null);

  private readonly pagerEl = viewChild.required<ElementRef<HTMLCanvasElement>>('pager');
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  private alive = true;
  private last: number | null = null;
  private buzzes = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(() => void this.start());
    effect(() => {
      const count = this.count();
      untracked(() => this.onCount(count));
    });
    effect(() => {
      const painter = this.painter();
      const count = this.count();
      const lit = this.lit();
      if (!painter) return;
      painter.handle.art.paintPager(this.pagerEl().nativeElement, painter.pal, count, lit);
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private async start(): Promise<void> {
    const handle = await bootStreet(
      this.pagerEl().nativeElement,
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

  private onCount(count: number): void {
    const before = this.last;
    this.last = count;
    if (before === null || count <= before) return;
    this.lit.set(true);
    if (prefersReducedMotion()) this.buzz.set(null);
    else this.buzz.set(flip(++this.buzzes));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.lit.set(false);
      this.buzz.set(null);
    }, BUZZ_MS);
  }

  private stop(): void {
    this.alive = false;
    clearTimeout(this.timer);
    this.painter()?.handle.destroy();
    this.painter.set(null);
  }
}
