import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { OidcStub, oidcStub } from '../testing/oidc-stub';
import { installStorageStub } from '../testing/storage-stub';
import {
  REAL_TOKEN,
  REAL_TOKEN_EMAIL,
  REAL_TOKEN_USER_ID,
  tokenWithClaims,
} from '../testing/token-fixture';
import { App } from './app';
import { routes } from './app.routes';
import { Session } from './core/auth/session';
import { TokenStorage } from './core/auth/token-storage';
import { PushClient } from './core/push/push-client';

describe('App', () => {
  let pushRequests: RequestInit[];
  let oidc: OidcStub;

  beforeEach(async () => {
    installStorageStub();
    oidc = oidcStub();
    pushRequests = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        pushRequests.push(init ?? {});
        return new Promise<Response>(() => undefined);
      }),
    );
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OidcSecurityService, useValue: oidc },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.inject(PushClient).disconnect();
    vi.unstubAllGlobals();
  });

  it('renders the navigation with login links for an anonymous user', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const texts = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a')).map(
      (a) => a.textContent?.trim(),
    );
    expect(texts).toContain('Auctions');
    expect(texts).toContain('Wallet');
    expect(texts).toContain('Transfers');
    expect(texts).toContain('Bank');
    expect(texts).toContain('Casino');
    expect(texts).toContain('Pawnshop');
    expect(texts).toContain('Warehouses');
    expect(texts).toContain('Profile');
    expect(texts).toContain('Log in');
  });

  it('shows the email and a logout button for a signed-in user', async () => {
    new TokenStorage().set(REAL_TOKEN);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.session span')?.textContent).toContain(REAL_TOKEN_EMAIL);
    expect(el.querySelector('.session button')?.textContent).toContain('Log out');
  });

  it('logs out through Keycloak', async () => {
    new TokenStorage().set(
      tokenWithClaims({ nameid: REAL_TOKEN_USER_ID, exp: Math.floor(Date.now() / 1000) + 600 }),
    );
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    (
      (fixture.nativeElement as HTMLElement).querySelector('.session button') as HTMLElement
    ).click();

    expect(oidc.loggedOff).toEqual(['keycloak']);
    expect(TestBed.inject(Session).isLoggedIn()).toBe(false);
  });

  it('opens no push stream for an anonymous user', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(pushRequests).toEqual([]);
  });

  it('opens one push stream with the bearer token for a signed-in user and closes it on logout', async () => {
    const token = tokenWithClaims({
      nameid: REAL_TOKEN_USER_ID,
      unique_name: REAL_TOKEN_EMAIL,
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    new TokenStorage().set(token);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect(pushRequests.length).toBe(1);
    expect(new Headers(pushRequests[0].headers).get('Authorization')).toBe(`Bearer ${token}`);

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.session button')!
      .click();
    await fixture.whenStable();

    expect(pushRequests[0].signal?.aborted).toBe(true);
    expect(pushRequests.length).toBe(1);
  });

  it('keeps the push stream open when the token rotates', async () => {
    const token = tokenWithClaims({
      nameid: REAL_TOKEN_USER_ID,
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    new TokenStorage().set(token);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(pushRequests.length).toBe(1);

    const rotated = tokenWithClaims({
      nameid: REAL_TOKEN_USER_ID,
      exp: Math.floor(Date.now() / 1000) + 1200,
    });
    TestBed.inject(Session).applyTokens(rotated, 'r2');
    await fixture.whenStable();

    expect(pushRequests.length).toBe(1);
    expect(pushRequests[0].signal?.aborted).toBe(false);
  });

  it('refreshes an expired session at startup and opens the stream with the new token', async () => {
    const storage = new TokenStorage();
    storage.set(REAL_TOKEN);
    storage.setRefresh('r1');
    const fresh = tokenWithClaims({
      nameid: REAL_TOKEN_USER_ID,
      unique_name: REAL_TOKEN_EMAIL,
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(pushRequests).toEqual([]);

    const refresh = await vi.waitFor(() =>
      TestBed.inject(HttpTestingController).expectOne('/api/users/refresh'),
    );
    refresh.flush({ token: fresh, refreshToken: 'r2' });
    await vi.waitFor(() => expect(TestBed.inject(Session).token()).toBe(fresh));
    await fixture.whenStable();

    expect(pushRequests.length).toBe(1);
    expect(new Headers(pushRequests[0].headers).get('Authorization')).toBe(`Bearer ${fresh}`);
    expect(storage.getRefresh()).toBe('r2');
  });
});
