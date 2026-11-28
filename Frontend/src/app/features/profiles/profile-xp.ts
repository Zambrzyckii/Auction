import { Component, computed, inject, input } from '@angular/core';
import { XpBar } from '../../pixel/profiles/xp-bar';
import { playerXp } from '../hub/hub-rules';
import { HudData } from '../hub/hud-data';

@Component({
  selector: 'app-profile-xp',
  imports: [XpBar],
  template: `
    @if (xp(); as bar) {
      <app-xp-bar [share]="bar.share" [turnover]="bar.turnover" [nextAt]="bar.nextAt" />
    }
  `,
})
export class ProfileXp {
  readonly level = input.required<number>();

  private readonly wallet = inject(HudData).wallet;

  protected readonly xp = computed(() => {
    const wallet = this.wallet();
    if (wallet === null) return null;
    const turnover = wallet.lifetimeTurnover;
    return { ...playerXp(this.level(), turnover), turnover };
  });
}
