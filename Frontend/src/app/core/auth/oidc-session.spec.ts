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
import { OidcSession } from './oidc-session';
import { Session } from './session';
import { TokenStorage } from './token-storage';

describe('OidcSession', () => {
  const renewed = tokenWithClaims({
    nameid: REAL_TOKEN_USER_ID,
    unique_name: 'probe1@test.local',
    role: 'User',
    exp: Math.floor(Date.now() / 1000) + 900,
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

  it('drops a refresh token of the old login when a Keycloak token arrives', async () => {
    new TokenStorage().setRefresh('legacy');
    oidc.restore(REAL_TOKEN);

    await start();

    expect(new TokenStorage().getRefresh()).toBeNull();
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
    TestBed.inject(OidcSession).login('/wallet');

    expect(oidc.authorized).toEqual([undefined]);
  });

  it('passes the email to Keycloak as the login hint', () => {
    TestBed.inject(OidcSession).login('/hub', 'probe1@test.local');

    expect(oidc.authorized).toEqual([{ customParams: { login_hint: 'probe1@test.local' } }]);
  });

  it('gives the remembered return address once to a logged-in player', async () => {
    oidc.restore(REAL_TOKEN);
    await start();
    const session = TestBed.inject(OidcSession);
    session.login('/wallet');

    expect(session.takeReturnUrl()).toBe('/wallet');
    expect(session.takeReturnUrl()).toBeNull();
  });

  it('gives no return address to a visitor and forgets it', async () => {
    const session = TestBed.inject(OidcSession);
    session.login('/wallet');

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
});
