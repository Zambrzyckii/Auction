import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoginResponse, OidcSecurityService } from 'angular-auth-oidc-client';
import { Observable, catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { Session } from './session';

@Injectable({ providedIn: 'root' })
export class OidcSession {
  private readonly oidc = inject(OidcSecurityService);
  private readonly session = inject(Session);
  private readonly destroyRef = inject(DestroyRef);

  start(): Observable<void> {
    return this.oidc.checkAuth().pipe(
      tap((response) => this.adopt(response)),
      map(() => undefined),
      catchError(() => of(undefined)),
    );
  }

  private adopt(response: LoginResponse): void {
    if (response.isAuthenticated) {
      this.session.applyTokens(response.accessToken, null);
    }
    this.followRenewals();
  }

  private followRenewals(): void {
    this.oidc.isAuthenticated$
      .pipe(
        filter((state) => state.isAuthenticated),
        switchMap(() => this.oidc.getAccessToken()),
        filter((token) => token !== ''),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((token) => this.session.applyTokens(token, null));
  }
}
