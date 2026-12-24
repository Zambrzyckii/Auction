import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { firstValueFrom } from 'rxjs';
import { OidcStub, oidcStub } from '../../../testing/oidc-stub';
import { installStorageStub } from '../../../testing/storage-stub';
import { tokenWithClaims } from '../../../testing/token-fixture';
import { ProfileDirectory } from '../profiles/profile-directory';
import { authGuard } from './auth.guard';
import { authInterceptor } from './auth.interceptor';
import { OidcSession } from './oidc-session';
import { Session } from './session';
import { TokenStorage } from './token-storage';

describe('authInterceptor', () => {
  const fresh = tokenWithClaims({
    nameid: 'fresh-user',
    unique_name: 'fresh@test.local',
    role: 'User',
    exp: Math.floor(Date.now() / 1000) + 600,
  });
  const expiring = tokenWithClaims({
    nameid: 'fresh-user',
    unique_name: 'fresh@test.local',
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
          { path: 'login', children: [] },
          { path: 'wallet', children: [] },
          { path: 'inventory', canActivate: [authGuard], children: [] },
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: OidcSecurityService, useValue: oidc },
      ],
    });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function request(url: string): { status: number } {
    const seen = { status: -1 };
    TestBed.inject(HttpClient)
      .get(url)
      .subscribe({ error: (e: { status: number }) => (seen.status = e.status) });
    return seen;
  }

  function http(): HttpTestingController {
    return TestBed.inject(HttpTestingController);
  }

  async function signIn(token: string): Promise<void> {
    oidc.restore(token);
    await firstValueFrom(TestBed.inject(OidcSession).start());
  }

  it('adds the bearer header to /api/ requests when a token exists', () => {
    new TokenStorage().set(fresh);
    request('/api/wallets/x');
    const req = TestBed.inject(HttpTestingController).expectOne('/api/wallets/x');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
    req.flush({});
  });

  it('sends /api/ requests anonymously without a token', () => {
    request('/api/auctions?limit=5');
    const req = TestBed.inject(HttpTestingController).expectOne('/api/auctions?limit=5');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush([]);
  });

  it('leaves non-api requests untouched', () => {
    new TokenStorage().set('tok');
    request('/assets/data.json');
    const req = TestBed.inject(HttpTestingController).expectOne('/assets/data.json');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('clears the token and redirects to login with a returnUrl on a 401', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/wallet');
    new TokenStorage().set(fresh);

    request('/api/wallets/x');
    TestBed.inject(HttpTestingController)
      .expectOne('/api/wallets/x')
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    await vi.waitFor(() => expect(router.url).toContain('/login'));
    expect(router.url).toContain('returnUrl=%2Fwallet');
    expect(new TokenStorage().get()).toBeNull();
    expect(oidc.loggedOff).toEqual(['local']);
  });

  it('clears the profile directory on a 401', async () => {
    const userId = 'aaaaaaaa-1111-2222-3333-444444444444';
    new TokenStorage().set(fresh);
    const directory = TestBed.inject(ProfileDirectory);
    directory.remember(userId, 'alice');
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/wallet');

    request('/api/wallets/x');
    TestBed.inject(HttpTestingController)
      .expectOne('/api/wallets/x')
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(directory.label(userId)).toBe('aaaaaaaa');
    await vi.waitFor(() => expect(router.url).toContain('/login'));
  });

  it('does not redirect again when already on the login page', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/login');

    request('/api/wallets/x');
    TestBed.inject(HttpTestingController)
      .expectOne('/api/wallets/x')
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(router.url).toBe('/login');
  });

  it('keeps every error flowing to the caller', () => {
    const seen = request('/api/auctions/nope');
    TestBed.inject(HttpTestingController)
      .expectOne('/api/auctions/nope')
      .flush({ error: 'Auction not found.' }, { status: 404, statusText: 'Not Found' });
    expect(seen.status).toBe(404);
  });

  it('renews an expiring token before sending and attaches the new one', async () => {
    await signIn(expiring);

    request('/api/wallets/x');
    http().expectNone('/api/wallets/x');
    oidc.answerRenewal(fresh);

    const req = await vi.waitFor(() => http().expectOne('/api/wallets/x'));
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
    req.flush({});
    expect(new TokenStorage().get()).toBe(fresh);
  });

  it('sends the registration without a bearer and without renewing', async () => {
    await signIn(expiring);

    TestBed.inject(HttpClient)
      .post('/api/users/register', {})
      .subscribe({ error: () => undefined });

    const req = http().expectOne('/api/users/register');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
    expect(oidc.renewals).toEqual([]);
  });

  it('resets the session signal on a 401', async () => {
    new TokenStorage().set(fresh);
    const session = TestBed.inject(Session);
    expect(session.token()).toBe(fresh);
    await TestBed.inject(Router).navigateByUrl('/wallet');

    request('/api/wallets/x');
    http().expectOne('/api/wallets/x').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(session.token()).toBeNull();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toContain('/login'));
  });

  it('sends the request anonymously after a refused renewal', async () => {
    await signIn(expiring);
    await TestBed.inject(Router).navigateByUrl('/wallet');

    request('/api/auctions?limit=5');
    oidc.refuseRenewal();

    const req = await vi.waitFor(() => http().expectOne('/api/auctions?limit=5'));
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush([]);
    expect(new TokenStorage().get()).toBeNull();
    expect(TestBed.inject(Session).isLoggedIn()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/wallet');
  });

  it('sends the old token when the renewal cannot reach Keycloak', async () => {
    await signIn(expiring);

    request('/api/wallets/x');
    oidc.cutRenewal();

    const req = await vi.waitFor(() => http().expectOne('/api/wallets/x'));
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${expiring}`);
    req.flush({});
  });

  it('keeps the session when the api rejects a token that could not be renewed', async () => {
    await signIn(expiring);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/inventory');

    const seen = request('/api/wallets/x');
    oidc.cutRenewal();
    const req = await vi.waitFor(() => http().expectOne('/api/wallets/x'));
    req.flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(seen.status).toBe(401);
    expect(new TokenStorage().get()).toBe(expiring);
    expect(oidc.loggedOff).toEqual([]);
    expect(router.url).toBe('/inventory');
  });

  it('unsubscribing a waiting request does not cancel the shared renewal', async () => {
    await signIn(expiring);
    const client = TestBed.inject(HttpClient);

    client.get('/api/a').subscribe().unsubscribe();
    client.get('/api/b').subscribe();
    oidc.answerRenewal(fresh);

    const b = await vi.waitFor(() => http().expectOne('/api/b'));
    expect(b.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
    b.flush({});
    http().expectNone('/api/a');
    expect(oidc.renewals).toEqual(['forced']);
  });

  it('a refused renewal on a guarded route lands on login once with the session cleared', async () => {
    await signIn(expiring);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/inventory');

    request('/api/wallets/x');
    request('/api/wallets/y');
    oidc.refuseRenewal();

    for (const url of ['/api/wallets/x', '/api/wallets/y']) {
      const req = await vi.waitFor(() => http().expectOne(url));
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush(null, { status: 401, statusText: 'Unauthorized' });
    }

    await vi.waitFor(() => expect(router.url).toBe('/login?returnUrl=%2Finventory'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(router.url).toBe('/login?returnUrl=%2Finventory');
    expect(new TokenStorage().get()).toBeNull();
    expect(TestBed.inject(Session).isLoggedIn()).toBe(false);
  });
});
