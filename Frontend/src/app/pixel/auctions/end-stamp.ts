import { Component, computed, effect, input, signal, untracked } from '@angular/core';

type EndStatus = 'Pending' | 'Active' | 'Closed' | 'Cancelled';

export interface Stamp {
  readonly kind: 'sold' | 'nosale' | 'withdrawn';
  readonly text: string;
}

export function endStampOf(
  status: EndStatus,
  winner: string | null,
): Stamp | { readonly kind: 'dots' } | null {
  if (status === 'Closed') {
    return winner ? { kind: 'sold', text: 'SOLD' } : { kind: 'nosale', text: 'NO SALE' };
  }
  if (status === 'Cancelled') return { kind: 'withdrawn', text: 'WITHDRAWN' };
  if (status === 'Pending') return { kind: 'dots' };
  return null;
}

function hasEnded(status: EndStatus): boolean {
  return status === 'Closed' || status === 'Cancelled';
}

@Component({
  selector: 'app-end-stamp',
  host: { 'aria-hidden': 'true' },
  template: `
    @if (stamp(); as mark) {
      <span
        class="stamp"
        [class.in]="slammed()"
        [attr.data-end]="mark.kind"
        [attr.data-text]="mark.text"
      ></span>
    }
    @if (dots()) {
      <span class="dots"><i></i><i></i><i></i></span>
    }
  `,
})
export class EndStamp {
  readonly status = input.required<EndStatus>();
  readonly winner = input<string | null>(null);

  private readonly result = computed(() => endStampOf(this.status(), this.winner()));

  protected readonly stamp = computed(() => {
    const result = this.result();
    return result && result.kind !== 'dots' ? result : null;
  });
  protected readonly dots = computed(() => this.result()?.kind === 'dots');
  protected readonly slammed = signal(false);

  private previous: EndStatus | null = null;

  constructor() {
    effect(() => {
      const status = this.status();
      const from = this.previous;
      this.previous = status;
      untracked(() => this.slammed.set(this.slamsFor(from, status)));
    });
  }

  private slamsFor(from: EndStatus | null, to: EndStatus): boolean {
    if (!hasEnded(to)) return false;
    if (from === null) return false;
    return !hasEnded(from) || this.slammed();
  }
}
