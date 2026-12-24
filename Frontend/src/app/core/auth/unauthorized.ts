import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { ProfileDirectory } from '../profiles/profile-directory';
import { authGuard } from './auth.guard';
import { OidcSession } from './oidc-session';

export function handleUnauthorized(
  router: Router,
  oidc: OidcSession,
  directory: ProfileDirectory,
): void {
  if (router.url.startsWith('/login')) {
    return;
  }
  oidc.forget();
  directory.clear();
  router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
}

export function isOnGuardedRoute(router: Router): boolean {
  let route: ActivatedRouteSnapshot | null = router.routerState.snapshot.root;
  while (route !== null) {
    if (route.routeConfig?.canActivate?.includes(authGuard)) return true;
    route = route.firstChild;
  }
  return false;
}
