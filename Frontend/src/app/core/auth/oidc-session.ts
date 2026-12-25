import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { LoginResponse, OidcSecurityService } from 'angular-auth-oidc-client';
import {
  Observable,
  catchError,
  finalize,
  firstValueFrom,
  map,
  of,
  skip,
  switchMap,
} from 'rxjs';
import { ProfileDirectory } from '../profiles/profile-directory';
import { decodeJwtClaims } from './jwt';
import { OIDC_LOGGED_OUT_PATH, OIDC_RENEW_LEAD_S } from './oidc-config';
import { Session } from './session';
import { isOnGuardedRoute } from './unauthorized';

const RETURN_URL_KEY = 'auction.returnUrl';

export function needsRenewal(token: string, now: number): boolean {
  const claims = decodeJwtClaims(token);
  return claims === null || claims.exp * 1000 - now <= OIDC_RENEW_LEAD_S * 1000;
}

@Injectable({ providedIn: 'root' })
export class OidcSession {
  private readonly oidc = inject(OidcSecurityService);
  private readonly session = inject(Session);
  private readonly directory = inject(ProfileDirectory);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private renewal: Promise<string | null> | null = null;

  start(): Observable<void> {
    return this.oidc.checkAuth().pipe(
      switchMap((response) =>
        this.oidc
          .getRefreshToken()
          .pipe(map((refreshToken) => this.adopt(response, refreshToken !== ''))),
      ),
      catchError(() => of(undefined)),
      finalize(() => this.followKeycloak()),
    );
  }

  fresh(): Promise<string | null> {
    const token = this.session.token();
    if (token === null || !needsRenewal(token, Date.now())) return Promise.resolve(token);
    this.renewal ??= this.renew().finally(() => (this.renewal = null));
    return this.renewal;
  }

  login(returnUrl: string, email?: string): Observable<void> {
    const options = email === undefined ? undefined : { customParams: { login_hint: email } };
    return this.oidc.preloadAuthWellKnownDocument().pipe(
      map(() => {
        window.sessionStorage.setItem(RETURN_URL_KEY, returnUrl);
        this.oidc.authorize(undefined, options);
      }),
    );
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
        this.forget();
        void this.router.navigateByUrl(OIDC_LOGGED_OUT_PATH);
        return;
      }
      this.oidc.logoff().subscribe();
    });
  }

  forget(): void {
    this.session.clear();
    this.oidc.logoffLocal();
  }

  private adopt(response: LoginResponse, resumable: boolean): void {
    if (response.isAuthenticated) {
      this.session.applyToken(response.accessToken);
    } else if (resumable) {
      this.oidc.checkAuthIncludingServer().subscribe({ error: () => undefined });
    } else {
      this.session.clear();
    }
  }

  private followKeycloak(): void {
    this.oidc.isAuthenticated$
      .pipe(
        skip(1),
        switchMap((state) => (state.isAuthenticated ? this.oidc.getAccessToken() : of(''))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((token) => (token === '' ? this.end() : this.accept(token)));
  }

  private renew(): Promise<string | null> {
    const renewed = this.oidc
      .forceRefreshSession()
      .pipe(switchMap(() => this.oidc.getAccessToken()));
    return firstValueFrom(renewed).then(
      (token) => {
        if (token !== '') this.accept(token);
        return this.session.token();
      },
      () => this.session.token(),
    );
  }

  private accept(token: string): void {
    if (this.session.token() === null) {
      this.oidc.logoffLocal();
      return;
    }
    this.session.applyToken(token);
  }

  private end(): void {
    if (!this.session.isLoggedIn()) return;
    const guarded = isOnGuardedRoute(this.router);
    const returnUrl = this.router.url;
    this.session.clear();
    this.directory.clear();
    if (guarded) void this.router.navigate(['/login'], { queryParams: { returnUrl } });
  }
}
