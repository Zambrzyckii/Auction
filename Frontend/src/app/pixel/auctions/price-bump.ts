import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { prefersReducedMotion } from '../casino/room-host';

export const TAG_MS = 2000;
export const POP_MS = 750;

const SPARKS = 8;
const amountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

const OFFSETS: readonly (readonly [number, number])[] = Array.from({ length: SPARKS }, (_, i) => {
  const angle = (i / SPARKS) * Math.PI * 2 + 0.3;
  const radius = 34 + (i % 3) * 10;
  return [
    Math.round(Math.cos(angle) * radius),
    Math.round(Math.sin(angle) * radius * 0.7 - 10),
  ] as const;
});

export function deltaText(from: number, to: number): string {
  const sign = to >= from ? '+' : '-';
  return `${sign}${amountFormat.format(Math.abs(to - from))}`;
}

export function sparkOffsets(): readonly (readonly [number, number])[] {
  return OFFSETS;
}

interface Tag {
  readonly id: number;
  readonly text: string;
}

interface Spark {
  readonly key: string;
  readonly dx: string;
  readonly dy: string;
}

@Component({
  selector: 'app-price-bump',
  host: {
    'aria-hidden': 'true',
    '[attr.data-lead]': 'lead()',
    '[attr.data-bump]': 'pop()',
  },
  template: `
    @for (tag of tags(); track tag.id) {
      <span class="tag" [attr.data-text]="tag.text"></span>
    }
    @for (spark of sparks(); track spark.key) {
      <span class="spark" [style.--dx]="spark.dx" [style.--dy]="spark.dy"></span>
    }
  `,
})
export class PriceBump {
  readonly price = input.required<number>();
  readonly mine = input(false);

  protected readonly tags = signal<readonly Tag[]>([]);
  protected readonly sparks = signal<readonly Spark[]>([]);
  protected readonly lead = signal<'me' | 'other' | null>(null);
  protected readonly pop = signal<'a' | 'b' | null>(null);

  private previous: number | null = null;
  private bumps = 0;
  private tagTimer: ReturnType<typeof setTimeout> | undefined;
  private popTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const price = this.price();
      const from = this.previous;
      this.previous = price;
      if (from === null || from === price) return;
      untracked(() => this.bump(from, price));
    });
    inject(DestroyRef).onDestroy(() => this.clearTimers());
  }

  private bump(from: number, to: number): void {
    this.clearTimers();
    const id = ++this.bumps;
    this.tags.set([{ id, text: deltaText(from, to) }]);
    this.lead.set(this.mine() ? 'me' : 'other');
    this.tagTimer = setTimeout(() => this.endTag(), TAG_MS);
    if (prefersReducedMotion()) return;
    this.pop.set(id % 2 === 1 ? 'a' : 'b');
    this.sparks.set(
      sparkOffsets().map(([dx, dy], i) => ({ key: `${id}-${i}`, dx: `${dx}px`, dy: `${dy}px` })),
    );
    this.popTimer = setTimeout(() => this.endPop(), POP_MS);
  }

  private endTag(): void {
    this.tags.set([]);
    this.lead.set(null);
  }

  private endPop(): void {
    this.sparks.set([]);
    this.pop.set(null);
  }

  private clearTimers(): void {
    clearTimeout(this.tagTimer);
    clearTimeout(this.popTimer);
    this.endPop();
  }
}
