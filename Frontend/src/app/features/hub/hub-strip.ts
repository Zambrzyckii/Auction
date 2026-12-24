import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { OidcSession } from '../../core/auth/oidc-session';
import { Session } from '../../core/auth/session';
import { NavStrip } from '../../pixel/hub/nav-strip';
import { stripWhere } from './hub-rules';
import { HudData } from './hud-data';

@Component({
  selector: 'app-hub-strip',
  imports: [NavStrip],
  template: `
    @if (where(); as door) {
      <app-nav-strip
        [where]="door"
        [back]="session.isLoggedIn() ? '/hub' : '/welcome'"
        [signedIn]="session.isLoggedIn()"
        [cash]="cash()"
        [level]="level()"
        (loggedOut)="logout()"
      />
    }
  `,
})
export class HubStrip {
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  private readonly oidc = inject(OidcSession);
  protected readonly data = inject(HudData);

  private readonly url = signal(this.router.url);

  protected readonly where = computed(() => stripWhere(this.url()));

  protected readonly cash = computed(() =>
    this.session.isLoggedIn() ? (this.data.wallet()?.availableFunds ?? null) : null,
  );

  protected readonly level = computed(() => (this.session.isLoggedIn() ? this.data.level() : null));

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => this.url.set(event.urlAfterRedirects));
  }

  protected logout(): void {
    this.oidc.logout();
  }
}
