import { AuthenticatedResult, LoginResponse } from 'angular-auth-oidc-client';
import { BehaviorSubject, Observable, defer, of, throwError } from 'rxjs';

export interface OidcStub {
  readonly isAuthenticated$: Observable<AuthenticatedResult>;
  checkAuth(): Observable<LoginResponse>;
  getAccessToken(): Observable<string>;
  restore(token: string): void;
  renew(token: string): void;
  reset(): void;
  failCheck(): void;
}

export function oidcStub(): OidcStub {
  const state = new BehaviorSubject<AuthenticatedResult>(result(false));
  let stored = '';
  let failing = false;
  return {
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
