import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { OidcSession } from '../../core/auth/oidc-session';
import { DoorPage } from '../../pixel/auth/door-page';

export function sanitizeReturnUrl(raw: string | null): string {
  if (raw === null || !raw.startsWith('/') || raw[1] === '/') {
    return '/hub';
  }
  for (const ch of raw) {
    if (ch === '\\' || ch < ' ') {
      return '/hub';
    }
  }
  return raw;
}

@Component({
  selector: 'app-login',
  imports: [RouterLink, DoorPage],
  templateUrl: './login.html',
})
export class Login {
  private readonly oidc = inject(OidcSession);
  private readonly route = inject(ActivatedRoute);

  protected readonly pending = signal(false);

  protected enter(): void {
    this.pending.set(true);
    this.oidc.login(sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')));
  }
}
