import { HttpErrorResponse, HttpEvent, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, from, switchMap, throwError } from 'rxjs';
import { ProfileDirectory } from '../profiles/profile-directory';
import { OidcSession, needsRenewal } from './oidc-session';
import { Session } from './session';
import { handleUnauthorized } from './unauthorized';

export const AUTH_ROUTES = new Set(['/api/users/register']);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/') || AUTH_ROUTES.has(req.url)) return next(req);
  const oidc = inject(OidcSession);
  const session = inject(Session);
  const router = inject(Router);
  const directory = inject(ProfileDirectory);

  const send = (token: string | null): Observable<HttpEvent<unknown>> => {
    const request =
      token === null ? req : req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
    return next(request).pipe(
      catchError((err: unknown) => {
        const rejected = err instanceof HttpErrorResponse && err.status === 401;
        if (rejected && (token === null || !needsRenewal(token, Date.now()))) {
          handleUnauthorized(router, oidc, directory);
        }
        return throwError(() => err);
      }),
    );
  };

  const token = session.token();
  return token !== null && needsRenewal(token, Date.now())
    ? from(oidc.fresh()).pipe(switchMap(send))
    : send(token);
};
