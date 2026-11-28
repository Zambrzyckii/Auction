import { Component, computed, DestroyRef, inject, input } from '@angular/core';
import { acquireClock } from './clock';

export function leftBand(ms: number): 'amber' | 'red' | null {
  if (ms < 10_000) return 'red';
  if (ms < 60_000) return 'amber';
  return null;
}

@Component({
  selector: 'app-countdown',
  host: { '[attr.data-left]': 'band()' },
  template: '{{ format()(endsOn(), now()) }}',
  styles: [':host { display: inline; font-variant-numeric: tabular-nums; }'],
})
export class Countdown {
  readonly endsOn = input.required<string>();
  readonly format = input.required<(endsOn: string, now: number) => string>();

  private readonly clock = acquireClock();
  protected readonly now = this.clock.now;
  protected readonly band = computed(() => leftBand(Date.parse(this.endsOn()) - this.now()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clock.release());
  }
}
