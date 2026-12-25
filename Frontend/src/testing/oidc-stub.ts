import { AuthOptions, AuthenticatedResult, LoginResponse } from 'angular-auth-oidc-client';
import { BehaviorSubject, Observable, Subject, defer, of, switchMap, take, throwError } from 'rxjs';

export interface OidcStub {
  readonly isAuthenticated$: Observable<AuthenticatedResult>;
  checkAuth(): Observable<LoginResponse>;
  getAccessToken(): Observable<string>;
  getRefreshToken(): Observable<string>;
  checkAuthIncludingServer(): Observable<LoginResponse>;
  forceRefreshSession(): Observable<LoginResponse>;
  readonly renewals: readonly string[];
  preloadAuthWellKnownDocument(): Observable<unknown>;
  authorize(configId?: string, options?: AuthOptions): void;
  getEndSessionUrl(): Observable<string | null>;
  logoff(): Observable<unknown>;
  logoffLocal(): void;
  readonly authorized: readonly (AuthOptions | undefined)[];
  readonly loggedOff: readonly ('keycloak' | 'local')[];
  restore(token: string): void;
  expire(): void;
  answerRenewal(token: string): void;
  refuseRenewal(): void;
  cutRenewal(): void;
  renew(token: string): void;
  reset(): void;
  failCheck(): void;
  failDiscovery(): void;
  forgetEndSession(): void;
}

export function oidcStub(): OidcStub {
  const state = new BehaviorSubject<AuthenticatedResult>(result(false));
  const renewalOutcome = new Subject<string | 'refused' | 'offline'>();
  const renewals: string[] = [];
  let stored = '';
  let refreshToken = '';
  let failing = false;
  let undiscovered = false;
  let endSessionUrl: string | null = '/auth/realms/auctionserver/protocol/openid-connect/logout';
  const authorized: (AuthOptions | undefined)[] = [];
  const loggedOff: ('keycloak' | 'local')[] = [];
  return {
    authorized,
    loggedOff,
    preloadAuthWellKnownDocument: () =>
      defer(() =>
        undiscovered ? throwError(() => new Error('Keycloak is unreachable')) : of({}),
      ),
    authorize: (_configId, options) => {
      authorized.push(options);
    },
    getEndSessionUrl: () => of(endSessionUrl),
    logoff: () =>
      defer(() => {
        loggedOff.push('keycloak');
        stored = '';
        refreshToken = '';
        state.next(result(false));
        return of(null);
      }),
    logoffLocal: () => {
      loggedOff.push('local');
      stored = '';
      refreshToken = '';
      state.next(result(false));
    },
    forgetEndSession: () => {
      endSessionUrl = null;
    },
    isAuthenticated$: state.asObservable(),
    checkAuth: () =>
      defer(() => {
        if (failing) return throwError(() => new Error('Keycloak is unreachable'));
        state.next(result(stored !== ''));
        return of({
          isAuthenticated: stored !== '',
          userData: null,
          accessToken: stored,
          idToken: '',
        });
      }),
    getAccessToken: () => of(stored),
    getRefreshToken: () => of(refreshToken),
    checkAuthIncludingServer: () => renewal('start'),
    forceRefreshSession: () => renewal('forced'),
    renewals,
    restore: (token) => {
      stored = token;
      refreshToken = 'refresh';
    },
    expire: () => {
      stored = '';
      refreshToken = 'refresh';
    },
    answerRenewal: (token) => renewalOutcome.next(token),
    refuseRenewal: () => renewalOutcome.next('refused'),
    cutRenewal: () => renewalOutcome.next('offline'),
    renew: (token) => {
      stored = token;
      state.next(result(true));
    },
    reset: () => {
      stored = '';
      refreshToken = '';
      state.next(result(false));
    },
    failCheck: () => {
      failing = true;
    },
    failDiscovery: () => {
      undiscovered = true;
    },
  };

  function renewal(caller: string): Observable<LoginResponse> {
    return defer(() => {
      renewals.push(caller);
      if (refreshToken === '') return throwError(() => new Error('no refresh token'));
      return renewalOutcome.pipe(
        take(1),
        switchMap((outcome) => {
          if (outcome === 'offline') return throwError(() => new Error('offline'));
          if (outcome === 'refused') {
            stored = '';
            refreshToken = '';
            state.next(result(false));
            return throwError(() => new Error('invalid_grant'));
          }
          stored = outcome;
          state.next(result(true));
          return of({ isAuthenticated: true, userData: null, accessToken: outcome, idToken: '' });
        }),
      );
    });
  }
}

function result(isAuthenticated: boolean): AuthenticatedResult {
  return { isAuthenticated, allConfigsAuthenticated: [] };
}
