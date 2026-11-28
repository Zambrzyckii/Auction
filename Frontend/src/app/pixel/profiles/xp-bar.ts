import { Component, computed, input } from '@angular/core';

export const XP_SEGMENTS = 23;

const COUNT = new Intl.NumberFormat('en-US');

export function xpLabel(turnover: number, nextAt: number): string {
  return `${COUNT.format(turnover)} / ${COUNT.format(nextAt)}`;
}

@Component({
  selector: 'app-xp-bar',
  templateUrl: './xp-bar.html',
})
export class XpBar {
  readonly share = input.required<number>();
  readonly turnover = input.required<number>();
  readonly nextAt = input.required<number>();

  protected readonly segments = computed(() => Math.round(this.share() * XP_SEGMENTS));
  protected readonly percent = computed(() => Math.round(this.share() * 100));
  protected readonly label = computed(() => xpLabel(this.turnover(), this.nextAt()));
}
