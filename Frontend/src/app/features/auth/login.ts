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

  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);

  protected enter(): void {
    this.error.set(null);
    this.pending.set(true);
    const returnUrl = sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
    this.oidc.login(returnUrl).subscribe({
      error: () => {
        this.pending.set(false);
        this.error.set('Login is unavailable right now. Try again in a moment.');
      },
    });
  }
}
