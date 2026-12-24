import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { decodeJwtClaims } from './jwt';
import { TokenStorage } from './token-storage';

export const authGuard: CanActivateFn = (route, state) => {
  const token = inject(TokenStorage).get();
  if (token !== null && decodeJwtClaims(token) !== null) {
    return true;
  }
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
