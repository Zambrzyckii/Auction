import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { firstValueFrom } from 'rxjs';
import { OidcStub, oidcStub } from '../../../testing/oidc-stub';
import { installStorageStub } from '../../../testing/storage-stub';
import { REAL_TOKEN, REAL_TOKEN_USER_ID, tokenWithClaims } from '../../../testing/token-fixture';
import { authGuard } from './auth.guard';
import { OIDC_RENEW_LEAD_S } from './oidc-config';
import { OidcSession, needsRenewal } from './oidc-session';
import { Session } from './session';
import { TokenStorage } from './token-storage';

describe('OidcSession', () => {
  const renewed = tokenWithClaims({
    nameid: REAL_TOKEN_USER_ID,
    unique_name: 'probe1@test.local',
    role: 'User',
    exp: Math.floor(Date.now() / 1000) + 900,
  });

  const expiring = tokenWithClaims({
    nameid: REAL_TOKEN_USER_ID,
    unique_name: 'probe1@test.local',
    role: 'User',
    exp: Math.floor(Date.now() / 1000) + 30,
  });

  let oidc: OidcStub;

  beforeEach(() => {
    installStorageStub();
    oidc = oidcStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'wallet', canActivate: [authGuard], children: [] },
          { path: 'auctions', children: [] },
          { path: 'welcome', children: [] },
          { path: 'login', children: [] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OidcSecurityService, useValue: oidc },
      ],
    });
  });

  function start(): Promise<void> {
    return firstValueFrom(TestBed.inject(OidcSession).start());
  }

  it('hands the token of a restored Keycloak session to the session at start', async () => {
    oidc.restore(REAL_TOKEN);

    await start();

    expect(TestBed.inject(Session).token()).toBe(REAL_TOKEN);
    expect(TestBed.inject(Session).userId()).toBe(REAL_TOKEN_USER_ID);
    expect(new TokenStorage().get()).toBe(REAL_TOKEN);
  });

  it('clears a stored token when Keycloak reports no session', async () => {
    new TokenStorage().set(REAL_TOKEN);

    await start();

    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
  });

  it('hands over every token renewed after the start', async () => {
    oidc.restore(REAL_TOKEN);
    await start();

    oidc.renew(renewed);

    expect(TestBed.inject(Session).token()).toBe(renewed);
    expect(new TokenStorage().get()).toBe(renewed);
  });

  it('ends the session when Keycloak ends its own', async () => {
    oidc.restore(REAL_TOKEN);
    await start();
    await TestBed.inject(Router).navigateByUrl('/auctions');

    oidc.reset();

    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/auctions');
  });

  it('sends the player from a guarded page to the login door when Keycloak ends the session', async () => {
    oidc.restore(renewed);
    await start();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/wallet');

    oidc.reset();

    await vi.waitFor(() => expect(router.url).toBe('/login?returnUrl=%2Fwallet'));
  });

  it('does not follow Keycloak before the start', () => {
    TestBed.inject(OidcSession);

    oidc.renew(renewed);

    expect(TestBed.inject(Session).token()).toBeNull();
  });

  it('lets the application start when the check fails', async () => {
    new TokenStorage().set(REAL_TOKEN);
    oidc.failCheck();

    await expect(start()).resolves.toBeUndefined();

    expect(TestBed.inject(Session).token()).toBe(REAL_TOKEN);
  });

  it('starts the Keycloak login without a hint', () => {
    TestBed.inject(OidcSession).login('/wallet').subscribe();

    expect(oidc.authorized).toEqual([undefined]);
  });

  it('passes the email to Keycloak as the login hint', () => {
    TestBed.inject(OidcSession).login('/hub', 'probe1@test.local').subscribe();

    expect(oidc.authorized).toEqual([{ customParams: { login_hint: 'probe1@test.local' } }]);
  });

  it('reports a failed login and stores no return address', async () => {
    oidc.failDiscovery();
    const session = TestBed.inject(OidcSession);

    await expect(firstValueFrom(session.login('/wallet'))).rejects.toThrow();

    expect(oidc.authorized).toEqual([]);
    oidc.restore(REAL_TOKEN);
    await start();
    expect(session.takeReturnUrl()).toBeNull();
  });

  it('gives the remembered return address once to a logged-in player', async () => {
    oidc.restore(REAL_TOKEN);
    await start();
    const session = TestBed.inject(OidcSession);
    session.login('/wallet').subscribe();

    expect(session.takeReturnUrl()).toBe('/wallet');
    expect(session.takeReturnUrl()).toBeNull();
  });

  it('gives no return address to a visitor and forgets it', async () => {
    const session = TestBed.inject(OidcSession);
    session.login('/wallet').subscribe();

    expect(session.takeReturnUrl()).toBeNull();

    oidc.restore(REAL_TOKEN);
    await start();
    expect(session.takeReturnUrl()).toBeNull();
  });

  it('logs out through Keycloak and clears the session', async () => {
    oidc.restore(renewed);
    await start();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/wallet');
    const navigate = vi.spyOn(router, 'navigate');

    TestBed.inject(OidcSession).logout();

    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
    expect(oidc.loggedOff).toEqual(['keycloak']);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('logs out locally and lands on the welcome page without a logout address', async () => {
    oidc.restore(renewed);
    await start();
    oidc.forgetEndSession();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/wallet');

    TestBed.inject(OidcSession).logout();

    await vi.waitFor(() => expect(router.url).toBe('/welcome'));
    expect(TestBed.inject(Session).token()).toBeNull();
    expect(oidc.loggedOff).toEqual(['local']);
  });

  it('needs a renewal within the lead, for an expired token and for a garbage token', () => {
    const now = 1_800_000_000_000;
    const expiringIn = (seconds: number): string => tokenWithClaims({ exp: now / 1000 + seconds });

    expect(needsRenewal(expiringIn(OIDC_RENEW_LEAD_S), now)).toBe(true);
    expect(needsRenewal(expiringIn(OIDC_RENEW_LEAD_S + 1), now)).toBe(false);
    expect(needsRenewal(expiringIn(-1), now)).toBe(true);
    expect(needsRenewal('x.y', now)).toBe(true);
  });

  it('follows Keycloak after a failed check at start', async () => {
    new TokenStorage().set(REAL_TOKEN);
    oidc.failCheck();
    await start();

    oidc.reset();

    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
  });

  it('keeps an expired token at start and renews it in the background', async () => {
    new TokenStorage().set(REAL_TOKEN);
    oidc.expire();

    await start();

    expect(TestBed.inject(Session).token()).toBe(REAL_TOKEN);
    expect(oidc.renewals).toEqual(['start']);

    oidc.answerRenewal(renewed);

    expect(TestBed.inject(Session).token()).toBe(renewed);
    expect(new TokenStorage().get()).toBe(renewed);
  });

  it('ends the session when the renewal at start is refused', async () => {
    new TokenStorage().set(REAL_TOKEN);
    oidc.expire();
    await start();

    oidc.refuseRenewal();

    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
  });

  it('keeps the token when the renewal at start cannot reach Keycloak', async () => {
    new TokenStorage().set(REAL_TOKEN);
    oidc.expire();
    await start();

    oidc.cutRenewal();

    expect(TestBed.inject(Session).token()).toBe(REAL_TOKEN);
  });

  it('gives the token without asking Keycloak while it outlives the lead', async () => {
    oidc.restore(renewed);
    await start();

    expect(await TestBed.inject(OidcSession).fresh()).toBe(renewed);
    expect(oidc.renewals).toEqual([]);
  });

  it('gives nothing to a visitor without asking Keycloak', async () => {
    await start();

    expect(await TestBed.inject(OidcSession).fresh()).toBeNull();
    expect(oidc.renewals).toEqual([]);
  });

  it('renews an expiring token once for concurrent callers', async () => {
    oidc.restore(expiring);
    await start();
    const session = TestBed.inject(OidcSession);

    const first = session.fresh();
    const second = session.fresh();
    oidc.answerRenewal(renewed);

    expect(await first).toBe(renewed);
    expect(await second).toBe(renewed);
    expect(oidc.renewals).toEqual(['forced']);
    expect(new TokenStorage().get()).toBe(renewed);
  });

  it('renews again once the previous renewal has finished', async () => {
    oidc.restore(expiring);
    await start();
    const session = TestBed.inject(OidcSession);
    const first = session.fresh();
    oidc.cutRenewal();
    await first;

    const second = session.fresh();
    oidc.answerRenewal(renewed);

    expect(await second).toBe(renewed);
    expect(oidc.renewals).toEqual(['forced', 'forced']);
  });

  it('gives nothing after a refused renewal', async () => {
    oidc.restore(expiring);
    await start();

    const pending = TestBed.inject(OidcSession).fresh();
    oidc.refuseRenewal();

    expect(await pending).toBeNull();
    expect(TestBed.inject(Session).token()).toBeNull();
  });

  it('gives the old token when the renewal cannot reach Keycloak', async () => {
    oidc.restore(expiring);
    await start();

    const pending = TestBed.inject(OidcSession).fresh();
    oidc.cutRenewal();

    expect(await pending).toBe(expiring);
    expect(TestBed.inject(Session).token()).toBe(expiring);
  });

  it('forgets the session here and in the Keycloak client', async () => {
    oidc.restore(renewed);
    await start();

    TestBed.inject(OidcSession).forget();

    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
    expect(oidc.loggedOff).toEqual(['local']);
  });

  it('drops a renewal that lands after the session was forgotten', async () => {
    oidc.restore(expiring);
    await start();
    const oidcSession = TestBed.inject(OidcSession);
    const pending = oidcSession.fresh();

    oidcSession.forget();
    oidc.answerRenewal(renewed);

    await expect(pending).resolves.toBeNull();
    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
    expect(oidc.loggedOff).toEqual(['local', 'local']);
  });

  it('drops a renewal that lands after another tab logged out', async () => {
    oidc.restore(renewed);
    await start();
    new TokenStorage().clear();
    TestBed.inject(Session).syncFromStorage();

    oidc.renew(expiring);

    expect(TestBed.inject(Session).token()).toBeNull();
    expect(new TokenStorage().get()).toBeNull();
    expect(oidc.loggedOff).toEqual(['local']);
  });
});
