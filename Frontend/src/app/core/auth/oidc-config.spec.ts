import { routes } from '../../app.routes';
import {
  OIDC_CALLBACK_PATH,
  OIDC_CLOCK_SKEW_S,
  OIDC_RENEW_LEAD_S,
  oidcConfig,
} from './oidc-config';

const ORIGIN = 'https://game.test';

describe('oidcConfig', () => {
  const config = oidcConfig(ORIGIN);

  it('points the authority at the realm behind the gateway of the same origin', () => {
    expect(config.authority).toBe(`${ORIGIN}/auth/realms/auctionserver`);
  });

  it('uses the code flow of the public client', () => {
    expect(config.clientId).toBe('game-spa');
    expect(config.responseType).toBe('code');
    expect(config.scope).toBe('openid');
  });

  it('returns to a path the gateway does not hand to Keycloak', () => {
    const callback = new URL(config.redirectUrl ?? '');
    expect(callback.origin).toBe(ORIGIN);
    expect(callback.pathname.startsWith('/auth/')).toBe(false);
  });

  it('returns to a path the router knows', () => {
    const paths = routes.map((route) => `/${route.path}`);
    expect(paths).toContain(OIDC_CALLBACK_PATH);
  });

  it('lands on the welcome page after a logout', () => {
    expect(config.postLogoutRedirectUri).toBe(`${ORIGIN}/welcome`);
  });

  it('renews with a refresh token under the lock shared by the tabs', () => {
    expect(config.silentRenew).toBe(true);
    expect(config.useRefreshToken).toBe(true);
    expect(config.useRefreshTokenLock).toBe(true);
    expect(config.renewTimeBeforeTokenExpiresInSeconds).toBe(OIDC_RENEW_LEAD_S);
  });

  it('accepts a login from a device whose clock is five minutes off', () => {
    expect(OIDC_CLOCK_SKEW_S).toBe(300);
    expect(config.maxIdTokenIatOffsetAllowedInSeconds).toBe(OIDC_CLOCK_SKEW_S);
  });

  it('leaves the navigation after a login to the router', () => {
    expect(config.triggerAuthorizationResultEvent).toBe(true);
  });
});
