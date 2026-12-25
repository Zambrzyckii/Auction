import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { OidcSession } from '../../core/auth/oidc-session';
import { Login, sanitizeReturnUrl } from './login';

describe('sanitizeReturnUrl', () => {
  it('accepts an internal path', () => {
    expect(sanitizeReturnUrl('/wallet')).toBe('/wallet');
  });

  it('falls back to the hub for a missing value', () => {
    expect(sanitizeReturnUrl(null)).toBe('/hub');
  });

  it('rejects an absolute url', () => {
    expect(sanitizeReturnUrl('https://evil.example/phish')).toBe('/hub');
  });

  it('rejects a protocol-relative url', () => {
    expect(sanitizeReturnUrl('//evil.example')).toBe('/hub');
  });

  it('rejects a backslash that browsers treat as a slash', () => {
    expect(sanitizeReturnUrl('/\\evil.example')).toBe('/hub');
  });

  it('rejects control characters', () => {
    expect(sanitizeReturnUrl('/wal\tlet')).toBe('/hub');
    expect(sanitizeReturnUrl('/wallet\u0000')).toBe('/hub');
  });
});

describe('Login', () => {
  const login = vi.fn();

  let harness: RouterTestingHarness;

  async function openDoor(url: string): Promise<HTMLElement> {
    login.mockReset();
    login.mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', component: Login }]),
        { provide: OidcSession, useValue: { login } },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, Login);
    return harness.routeNativeElement as HTMLElement;
  }

  function enter(door: HTMLElement): void {
    door.querySelector('form')!.dispatchEvent(new Event('submit'));
  }

  it('asks for no credentials of its own', async () => {
    const door = await openDoor('/login');

    expect(door.querySelectorAll('input').length).toBe(0);
    expect(login).not.toHaveBeenCalled();
  });

  it('starts the Keycloak login with the hub as the return address', async () => {
    const door = await openDoor('/login');

    enter(door);

    expect(login).toHaveBeenCalledExactlyOnceWith('/hub');
  });

  it('passes the page the player came from as the return address', async () => {
    const door = await openDoor('/login?returnUrl=%2Fwallet');

    enter(door);

    expect(login).toHaveBeenCalledExactlyOnceWith('/wallet');
  });

  it('falls back to the hub for a return address outside the game', async () => {
    const door = await openDoor('/login?returnUrl=https:%2F%2Fevil.test');

    enter(door);

    expect(login).toHaveBeenCalledExactlyOnceWith('/hub');
  });

  it('disables the button once the login has started', async () => {
    const door = await openDoor('/login');

    enter(door);
    await harness.fixture.whenStable();

    const button = door.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(button?.disabled).toBe(true);
  });

  it('frees the button and says so when Keycloak is unreachable', async () => {
    const door = await openDoor('/login');
    login.mockReturnValue(throwError(() => new Error('Keycloak is unreachable')));

    enter(door);
    await harness.fixture.whenStable();

    const button = door.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(button?.disabled).toBe(false);
    expect(door.querySelector('.error')?.textContent).toContain('Login is unavailable');
  });
});
