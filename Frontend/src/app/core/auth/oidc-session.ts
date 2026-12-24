import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { LoginResponse, OidcSecurityService } from 'angular-auth-oidc-client';
import { Observable, catchError, filter, map, of, switchMap, tap } from 'rxjs';
import { OIDC_LOGGED_OUT_PATH } from './oidc-config';
import { Session } from './session';

const RETURN_URL_KEY = 'auction.returnUrl';

@Injectable({ providedIn: 'root' })
export class OidcSession {
  private readonly oidc = inject(OidcSecurityService);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  start(): Observable<void> {
    return this.oidc.checkAuth().pipe(
      tap((response) => this.adopt(response)),
      map(() => undefined),
      catchError(() => of(undefined)),
    );
  }

  login(returnUrl: string, email?: string): void {
    window.sessionStorage.setItem(RETURN_URL_KEY, returnUrl);
    const options = email === undefined ? undefined : { customParams: { login_hint: email } };
    this.oidc.authorize(undefined, options);
  }

  takeReturnUrl(): string | null {
    const returnUrl = window.sessionStorage.getItem(RETURN_URL_KEY);
    window.sessionStorage.removeItem(RETURN_URL_KEY);
    return this.session.isLoggedIn() ? returnUrl : null;
  }

  logout(): void {
    this.session.clear();
    this.oidc.getEndSessionUrl().subscribe((endSessionUrl) => {
      if (endSessionUrl === null) {
        this.oidc.logoffLocal();
        void this.router.navigateByUrl(OIDC_LOGGED_OUT_PATH);
        return;
      }
      this.oidc.logoff().subscribe();
    });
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
