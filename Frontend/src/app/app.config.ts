import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import {
  AbstractSecurityStorage,
  DefaultLocalStorageService,
  provideAuth,
} from 'angular-auth-oidc-client';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { oidcConfig } from './core/auth/oidc-config';
import { OidcSession } from './core/auth/oidc-session';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    provideAuth({ config: oidcConfig(location.origin) }),
    { provide: AbstractSecurityStorage, useClass: DefaultLocalStorageService },
    provideAppInitializer(() => inject(OidcSession).start()),
  ],
};
