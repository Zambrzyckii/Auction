import { AuthOptions, AuthenticatedResult, LoginResponse } from 'angular-auth-oidc-client';
import { BehaviorSubject, Observable, defer, of, throwError } from 'rxjs';

export interface OidcStub {
  readonly isAuthenticated$: Observable<AuthenticatedResult>;
  checkAuth(): Observable<LoginResponse>;
  getAccessToken(): Observable<string>;
  authorize(configId?: string, options?: AuthOptions): void;
  getEndSessionUrl(): Observable<string | null>;
  logoff(): Observable<unknown>;
  logoffLocal(): void;
  readonly authorized: readonly (AuthOptions | undefined)[];
  readonly loggedOff: readonly ('keycloak' | 'local')[];
  restore(token: string): void;
  renew(token: string): void;
  reset(): void;
  failCheck(): void;
  forgetEndSession(): void;
}

export function oidcStub(): OidcStub {
  const state = new BehaviorSubject<AuthenticatedResult>(result(false));
  let stored = '';
  let failing = false;
  let endSessionUrl: string | null = '/auth/realms/auctionserver/protocol/openid-connect/logout';
  const authorized: (AuthOptions | undefined)[] = [];
  const loggedOff: ('keycloak' | 'local')[] = [];
  return {
    authorized,
    loggedOff,
    authorize: (_configId, options) => {
      authorized.push(options);
    },
    getEndSessionUrl: () => of(endSessionUrl),
    logoff: () =>
      defer(() => {
        loggedOff.push('keycloak');
        stored = '';
        state.next(result(false));
        return of(null);
      }),
    logoffLocal: () => {
      loggedOff.push('local');
      stored = '';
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
    restore: (token) => {
      stored = token;
    },
    renew: (token) => {
      stored = token;
      state.next(result(true));
    },
    reset: () => {
      stored = '';
      state.next(result(false));
    },
    failCheck: () => {
      failing = true;
    },
  };
}

function result(isAuthenticated: boolean): AuthenticatedResult {
  return { isAuthenticated, allConfigsAuthenticated: [] };
}
