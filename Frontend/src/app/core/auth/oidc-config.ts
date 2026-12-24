import { OpenIdConfiguration } from 'angular-auth-oidc-client';

export const OIDC_REALM_PATH = '/auth/realms/auctionserver';
export const OIDC_CLIENT_ID = 'game-spa';
export const OIDC_CALLBACK_PATH = '/login/callback';
export const OIDC_LOGGED_OUT_PATH = '/welcome';
export const OIDC_RENEW_LEAD_S = 60;
export const OIDC_CLOCK_SKEW_S = 300;

export function oidcConfig(origin: string): OpenIdConfiguration {
  return {
    authority: `${origin}${OIDC_REALM_PATH}`,
    redirectUrl: `${origin}${OIDC_CALLBACK_PATH}`,
    postLogoutRedirectUri: `${origin}${OIDC_LOGGED_OUT_PATH}`,
    clientId: OIDC_CLIENT_ID,
    scope: 'openid',
    responseType: 'code',
    silentRenew: true,
    useRefreshToken: true,
    useRefreshTokenLock: true,
    disableRefreshTokenOfflineAccessScopeWarning: true,
    renewTimeBeforeTokenExpiresInSeconds: OIDC_RENEW_LEAD_S,
    maxIdTokenIatOffsetAllowedInSeconds: OIDC_CLOCK_SKEW_S,
    triggerAuthorizationResultEvent: true,
    autoUserInfo: false,
  };
}
