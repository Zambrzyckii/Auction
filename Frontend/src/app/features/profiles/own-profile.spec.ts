import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { installStorageStub } from '../../../testing/storage-stub';
import { tokenWithClaims } from '../../../testing/token-fixture';
import { OwnProfile as OwnProfileDto, Wallet } from '../../core/api/models';
import { TokenStorage } from '../../core/auth/token-storage';
import { ProfileDirectory } from '../../core/profiles/profile-directory';
import { HudData } from '../hub/hud-data';
import { OwnProfile } from './own-profile';

const USER_ID = '26a451d4-dd74-4a58-859f-636aca258443';
const ME_URL = '/api/profiles/me';

function ownProfile(overrides: Partial<OwnProfileDto>): OwnProfileDto {
  return {
    userId: USER_ID,
    username: 'probe1',
    isPrivate: false,
    level: 2,
    memberSince: '2026-11-01T00:00:00Z',
    avatarUrl: null,
    friends: [],
    incomingFriendRequests: [],
    outgoingFriendRequests: [],
    socialLinks: [],
    ...overrides,
  };
}

describe('OwnProfile', () => {
  let fixture: ComponentFixture<OwnProfile>;
  let http: HttpTestingController;
  let remember: ReturnType<typeof vi.fn>;
  let hud: { wallet: ReturnType<typeof signal<Wallet | null>> };

  beforeEach(async () => {
    vi.useFakeTimers();
    installStorageStub();
    new TokenStorage().set(
      tokenWithClaims({ nameid: USER_ID, exp: Math.floor(Date.now() / 1000) + 600 }),
    );
    remember = vi.fn();
    hud = { wallet: signal<Wallet | null>(null) };
    await TestBed.configureTestingModule({
      imports: [OwnProfile],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProfileDirectory, useValue: { remember } },
        { provide: HudData, useValue: hud },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OwnProfile);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    vi.useRealTimers();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the username, level and the player id', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    const text = el().textContent ?? '';
    expect(text).toContain('probe1');
    expect(text).toContain('2');
    expect(text).toContain(USER_ID);
    expect(text).toContain('Public');
  });

  it('puts the player card right after the heading', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    const card = el().querySelector('h2')?.nextElementSibling;
    expect(card?.tagName).toBe('APP-PLAYER-CARD');
    expect(card?.querySelector('.pc-name')?.getAttribute('data-text')).toBe('probe1');
    expect(card?.querySelector('.pc-lv > b')?.getAttribute('data-text')).toBe('2');
  });

  it('links to the wallet after the XP bar', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    const link = el().querySelector('app-profile-xp')?.nextElementSibling;
    expect(link?.tagName).toBe('A');
    expect(link?.classList.contains('wallet-link')).toBe(true);
    expect(link?.getAttribute('href')).toBe('/wallet');
    expect(link?.textContent).toBe('Wallet');
  });

  it('seals the player card while the profile is private', () => {
    http.expectOne(ME_URL).flush(ownProfile({ isPrivate: true }));
    fixture.detectChanges();
    expect(el().querySelector('app-player-card[data-sealed]')).not.toBeNull();
  });

  it('leaves the player card open while the profile is public', () => {
    http.expectOne(ME_URL).flush(ownProfile({ isPrivate: false }));
    fixture.detectChanges();
    expect(el().querySelector('app-player-card')).not.toBeNull();
    expect(el().querySelector('app-player-card[data-sealed]')).toBeNull();
  });

  it('shows a provisioning note and retries after an early 404', () => {
    http
      .expectOne(ME_URL)
      .flush({ error: 'Player not found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(el().textContent).toContain('Setting up your profile');

    vi.advanceTimersByTime(1500);
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    expect(el().textContent).toContain('probe1');
  });

  it('remembers friends in the profile directory', () => {
    http.expectOne(ME_URL).flush(
      ownProfile({
        friends: [{ userId: 'friend-1', username: 'alice' }],
      }),
    );
    expect(remember).toHaveBeenCalledWith('friend-1', 'alice');
  });

  it('lists friends and pending requests', () => {
    http.expectOne(ME_URL).flush(
      ownProfile({
        friends: [{ userId: 'friend-1', username: 'alice' }],
        incomingFriendRequests: [{ publicFriendshipId: 'fr-1', userId: 'u-2', username: 'bob' }],
        outgoingFriendRequests: [{ publicFriendshipId: 'fr-2', userId: 'u-3', username: 'carol' }],
      }),
    );
    fixture.detectChanges();
    const text = el().textContent ?? '';
    expect(text).toContain('alice');
    expect(text).toContain('bob');
    expect(text).toContain('carol');
    const sendLink = el().querySelector('ul.friends a');
    expect(sendLink?.getAttribute('href')).toBe('/transfers?to=friend-1');
  });

  it('gives each friend pocket a monogram and a tone', () => {
    http.expectOne(ME_URL).flush(
      ownProfile({
        friends: [
          { userId: 'friend-1', username: 'alice' },
          { userId: 'u-2', username: 'kid_nickel_x' },
        ],
      }),
    );
    fixture.detectChanges();
    const [short, long] = Array.from(el().querySelectorAll('ul.friends > li'));
    expect(short.getAttribute('data-mono')).toBe('a');
    expect(short.getAttribute('data-tone')).toBe('3');
    expect(short.hasAttribute('data-long')).toBe(false);
    expect(long.hasAttribute('data-long')).toBe(true);
  });

  it('puts the request pager right after the Friend requests heading', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    const heading = Array.from(el().querySelectorAll('h3')).find(
      (h) => h.textContent === 'Friend requests',
    );
    expect(heading?.nextElementSibling?.tagName).toBe('APP-REQUEST-PAGER');
  });

  it('buzzes the pager when a poll brings a new incoming request', () => {
    const request = (id: string, name: string) => ({
      publicFriendshipId: id,
      userId: `u-${id}`,
      username: name,
    });
    http.expectOne(ME_URL).flush(ownProfile({ incomingFriendRequests: [request('fr-1', 'bob')] }));
    fixture.detectChanges();
    const pager = el().querySelector('app-request-pager') as HTMLElement;
    expect(pager.hasAttribute('data-buzz')).toBe(false);

    vi.advanceTimersByTime(5000);
    http
      .expectOne(ME_URL)
      .flush(
        ownProfile({ incomingFriendRequests: [request('fr-1', 'bob'), request('fr-2', 'eve')] }),
      );
    fixture.detectChanges();
    expect(pager.hasAttribute('data-buzz')).toBe(true);
  });

  it('keeps polling every 5 seconds', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    vi.advanceTimersByTime(5000);
    http.expectOne(ME_URL).flush(ownProfile({ level: 7 }));
    fixture.detectChanges();
    expect(el().textContent).toContain('7');
  });

  it('sends the inverted privacy flag and refreshes', () => {
    http.expectOne(ME_URL).flush(ownProfile({ isPrivate: false }));
    fixture.detectChanges();
    (el().querySelector('button.privacy') as HTMLButtonElement).click();

    const put = http.expectOne('/api/profiles/me/privacy');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ isPrivate: true });
    put.flush(null, { status: 204, statusText: 'No Content' });

    http.expectOne(ME_URL).flush(ownProfile({ isPrivate: true }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Private');
  });

  it('shows the server error when the privacy toggle fails', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    (el().querySelector('button.privacy') as HTMLButtonElement).click();

    http
      .expectOne('/api/profiles/me/privacy')
      .flush({ error: 'Too many requests.' }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(el().querySelector('.notice')?.textContent).toContain('Too many requests.');
    expect((el().querySelector('button.privacy') as HTMLButtonElement).disabled).toBe(false);
  });

  function childTags(): string[] {
    return Array.from(el().children).map((child) => child.tagName.toLowerCase());
  }

  it('lays the page out as heading, card, wallet link, back and the three sections', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    expect(childTags()).toEqual([
      'h2',
      'app-player-card',
      'app-profile-xp',
      'a',
      'table',
      'app-avatar-section',
      'app-friends-section',
      'app-social-links-section',
    ]);
  });

  it('puts the privacy notice right after the card back', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    (el().querySelector('button.privacy') as HTMLButtonElement).click();
    http
      .expectOne('/api/profiles/me/privacy')
      .flush({ error: 'Too many requests.' }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(childTags()).toEqual([
      'h2',
      'app-player-card',
      'app-profile-xp',
      'a',
      'table',
      'p',
      'app-avatar-section',
      'app-friends-section',
      'app-social-links-section',
    ]);
    expect(el().querySelector('table')?.nextElementSibling?.matches('p.notice')).toBe(true);
  });

  it('puts the XP bar right after the player card', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    hud.wallet.set({ availableFunds: 0, lockedFunds: 0, lifetimeTurnover: 6500 });
    fixture.detectChanges();
    const xp = el().querySelector('app-player-card')?.nextElementSibling;
    expect(xp?.tagName).toBe('APP-PROFILE-XP');
    expect(xp?.querySelector('.xp-v')?.textContent).toBe('6,500 / 9,000');
    const lit = (xp?.querySelector('.xp-bar > i') as HTMLElement).style.getPropertyValue('--seg');
    expect(lit).toBe('12');
  });

  it('renders no XP bar while the wallet is unknown', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    expect(el().querySelector('app-xp-bar')).toBeNull();
  });

  it('labels the card back rows in order', () => {
    http.expectOne(ME_URL).flush(ownProfile({}));
    fixture.detectChanges();
    const labels = Array.from(el().querySelectorAll(':scope > table th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(labels).toEqual(['Username', 'Level', 'Member since', 'Your player id', 'Visibility']);
  });

  describe('social links editor', () => {
    const GITHUB_LINK = { platform: 'GitHub' as const, url: 'https://github.com/probe' };

    function fillLink(platform: string, url: string): void {
      const select = el().querySelector('.link-form select') as HTMLSelectElement;
      select.value = platform;
      select.dispatchEvent(new Event('change'));
      select.dispatchEvent(new Event('input'));
      const input = el().querySelector('.link-form input') as HTMLInputElement;
      input.value = url;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    it('adds a link locally and keeps the edit across polls', () => {
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      fillLink('GitHub', GITHUB_LINK.url);
      (el().querySelector('button.add-link') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el().textContent).toContain(GITHUB_LINK.url);

      vi.advanceTimersByTime(5000);
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      expect(el().textContent).toContain(GITHUB_LINK.url);
    });

    it('marks each link with its platform for the sticker glyph', () => {
      http.expectOne(ME_URL).flush(ownProfile({ socialLinks: [GITHUB_LINK] }));
      fixture.detectChanges();
      const item = el().querySelector('ul.social-links > li');
      expect(item?.getAttribute('data-platform')).toBe('GitHub');
      expect(item?.textContent).toContain(GITHUB_LINK.url);
    });

    it('blocks a duplicate platform with a reason', () => {
      http.expectOne(ME_URL).flush(ownProfile({ socialLinks: [GITHUB_LINK] }));
      fixture.detectChanges();
      fillLink('GitHub', 'https://github.com/other');
      expect((el().querySelector('button.add-link') as HTMLButtonElement).disabled).toBe(true);
      expect(el().textContent).toContain('already have a GitHub link');
    });

    it('blocks the seventh link', () => {
      http.expectOne(ME_URL).flush(
        ownProfile({
          socialLinks: [
            { platform: 'Twitch', url: 'https://twitch.tv/probe' },
            { platform: 'YouTube', url: 'https://youtube.com/@probe' },
            { platform: 'X', url: 'https://x.com/probe' },
            { platform: 'Instagram', url: 'https://instagram.com/probe' },
            { platform: 'GitHub', url: 'https://github.com/probe' },
            { platform: 'Steam', url: 'https://steamcommunity.com/id/probe' },
          ],
        }),
      );
      fixture.detectChanges();
      fillLink('Website', 'https://example.org/me');
      expect((el().querySelector('button.add-link') as HTMLButtonElement).disabled).toBe(true);
      expect(el().textContent).toContain('at most 6');
    });

    it('removes a link from the working list', () => {
      http.expectOne(ME_URL).flush(ownProfile({ socialLinks: [GITHUB_LINK] }));
      fixture.detectChanges();
      (el().querySelector('button.remove-link') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el().textContent).not.toContain(GITHUB_LINK.url);
    });

    it('saves the whole working list and refreshes', () => {
      http.expectOne(ME_URL).flush(ownProfile({ socialLinks: [GITHUB_LINK] }));
      fixture.detectChanges();
      (el().querySelector('button.save-links') as HTMLButtonElement).click();

      const put = http.expectOne('/api/profiles/me/socials');
      expect(put.request.method).toBe('PUT');
      expect(put.request.body).toEqual({ links: [GITHUB_LINK] });
      put.flush(null, { status: 204, statusText: 'No Content' });

      http.expectOne(ME_URL).flush(ownProfile({ socialLinks: [GITHUB_LINK] }));
    });

    it('shows the save error inside the social section', () => {
      http.expectOne(ME_URL).flush(ownProfile({ socialLinks: [GITHUB_LINK] }));
      fixture.detectChanges();
      (el().querySelector('button.save-links') as HTMLButtonElement).click();

      http
        .expectOne('/api/profiles/me/socials')
        .flush({ error: 'Too many requests.' }, { status: 429, statusText: 'Too Many Requests' });
      fixture.detectChanges();
      expect(el().querySelector('.social-notice')?.textContent).toContain('Too many requests.');
      expect(el().querySelector('.notice')).toBeNull();
    });
  });

  describe('friend actions', () => {
    const FRIEND_ID = 'deadbeef-1111-2222-3333-444444444444';

    function fillFriendId(userId: string): void {
      const input = el().querySelector('.friend-form input') as HTMLInputElement;
      input.value = userId;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    it('accepts an incoming request and refreshes', () => {
      http.expectOne(ME_URL).flush(
        ownProfile({
          incomingFriendRequests: [{ publicFriendshipId: 'fr-1', userId: 'u-2', username: 'bob' }],
        }),
      );
      fixture.detectChanges();
      (el().querySelector('button.accept') as HTMLButtonElement).click();

      const post = http.expectOne('/api/profiles/friends/requests/fr-1/accept');
      expect(post.request.method).toBe('POST');
      post.flush(null);

      http.expectOne(ME_URL).flush(ownProfile({ friends: [{ userId: 'u-2', username: 'bob' }] }));
      fixture.detectChanges();
      expect(el().textContent).toContain('bob');
    });

    it('declines an incoming request', () => {
      http.expectOne(ME_URL).flush(
        ownProfile({
          incomingFriendRequests: [{ publicFriendshipId: 'fr-1', userId: 'u-2', username: 'bob' }],
        }),
      );
      fixture.detectChanges();
      (el().querySelector('button.decline') as HTMLButtonElement).click();

      http.expectOne('/api/profiles/friends/requests/fr-1/decline').flush(null);
      http.expectOne(ME_URL).flush(ownProfile({}));
    });

    it('removes a friend with the delete endpoint', () => {
      http
        .expectOne(ME_URL)
        .flush(ownProfile({ friends: [{ userId: FRIEND_ID, username: 'alice' }] }));
      fixture.detectChanges();
      (el().querySelector('button.remove-friend') as HTMLButtonElement).click();

      const del = http.expectOne(`/api/profiles/friends/${FRIEND_ID}`);
      expect(del.request.method).toBe('DELETE');
      del.flush(null, { status: 204, statusText: 'No Content' });
      http.expectOne(ME_URL).flush(ownProfile({}));
    });

    it('cancels an outgoing request with the same delete endpoint', () => {
      http.expectOne(ME_URL).flush(
        ownProfile({
          outgoingFriendRequests: [
            { publicFriendshipId: 'fr-2', userId: 'u-3', username: 'carol' },
          ],
        }),
      );
      fixture.detectChanges();
      (el().querySelector('button.cancel-request') as HTMLButtonElement).click();

      const del = http.expectOne('/api/profiles/friends/u-3');
      expect(del.request.method).toBe('DELETE');
      del.flush(null, { status: 204, statusText: 'No Content' });
      http.expectOne(ME_URL).flush(ownProfile({}));
    });

    it('sends a request by id and reports the auto-accept branch', () => {
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      fillFriendId(FRIEND_ID);
      (el().querySelector('button.add-friend') as HTMLButtonElement).click();

      const post = http.expectOne('/api/profiles/friends/requests');
      expect(post.request.body).toEqual({ userId: FRIEND_ID });
      post.flush(
        { publicFriendshipId: 'fr-9', status: 'Accepted' },
        { status: 201, statusText: 'Created' },
      );
      fixture.detectChanges();
      expect(el().textContent).toContain('You are now friends.');
      http
        .expectOne(ME_URL)
        .flush(ownProfile({ friends: [{ userId: FRIEND_ID, username: 'alice' }] }));
    });

    it('suggests players from the username search in the add-friend form', () => {
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      const input = el().querySelector('.friend-form input') as HTMLInputElement;
      input.value = 'al';
      input.dispatchEvent(new Event('input'));
      vi.advanceTimersByTime(300);
      http
        .expectOne('/api/profiles/search?q=al')
        .flush([{ userId: FRIEND_ID, username: 'alice', avatarUrl: null }]);
      fixture.detectChanges();
      const option = el().querySelector(`.friend-form option[value="${FRIEND_ID}"]`);
      expect(option?.textContent).toContain('alice');
    });

    it('blocks my own id with the server text', () => {
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      fillFriendId(USER_ID);
      expect((el().querySelector('button.add-friend') as HTMLButtonElement).disabled).toBe(true);
      expect(el().textContent).toContain('You cannot befriend yourself');
    });
  });

  describe('avatar', () => {
    const AVATAR_PATH = `/api/profiles/${USER_ID}/avatar?v=cafebabe1234`;

    function chooseFile(file: File): void {
      const input = el().querySelector('input[type="file"]') as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    }

    it('uploads the file as multipart without a content type and refreshes', () => {
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      const file = new File([new Uint8Array(16)], 'a.png', { type: 'image/png' });
      chooseFile(file);
      (el().querySelector('button.upload-avatar') as HTMLButtonElement).click();

      const put = http.expectOne('/api/profiles/me/avatar');
      expect(put.request.method).toBe('PUT');
      expect((put.request.body as FormData).get('file')).toBe(file);
      expect(put.request.headers.get('Content-Type')).toBeNull();
      put.flush(null);

      http.expectOne(ME_URL).flush(ownProfile({}));
    });

    it('blocks an oversized file with the server text and sends nothing', () => {
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      chooseFile(new File([new Uint8Array(2_097_153)], 'big.png', { type: 'image/png' }));

      expect((el().querySelector('button.upload-avatar') as HTMLButtonElement).disabled).toBe(true);
      expect(el().textContent).toContain('exceeds the limit');
      http.expectNone('/api/profiles/me/avatar');
    });

    it('shows the upload error inside the avatar section', () => {
      http.expectOne(ME_URL).flush(ownProfile({}));
      fixture.detectChanges();
      chooseFile(new File([new Uint8Array(16)], 'a.png', { type: 'image/png' }));
      (el().querySelector('button.upload-avatar') as HTMLButtonElement).click();

      http
        .expectOne('/api/profiles/me/avatar')
        .flush({ error: 'Too many requests.' }, { status: 429, statusText: 'Too Many Requests' });
      fixture.detectChanges();
      expect(el().querySelector('.avatar-notice')?.textContent).toContain('Too many requests.');
      expect(el().querySelector('.notice')).toBeNull();
    });

    it('shows the avatar inside the card photo', () => {
      http.expectOne(ME_URL).flush(ownProfile({ avatarUrl: AVATAR_PATH }));
      fixture.detectChanges();
      const img = el().querySelector('app-player-card .pc-photo app-profile-avatar img.avatar');
      expect(img?.getAttribute('src')).toBe(AVATAR_PATH);
    });

    it('deletes the avatar and refreshes', () => {
      http.expectOne(ME_URL).flush(ownProfile({ avatarUrl: AVATAR_PATH }));
      fixture.detectChanges();
      expect(el().querySelector('img.avatar')?.getAttribute('src')).toBe(AVATAR_PATH);

      (el().querySelector('button.delete-avatar') as HTMLButtonElement).click();
      const del = http.expectOne('/api/profiles/me/avatar');
      expect(del.request.method).toBe('DELETE');
      del.flush(null, { status: 204, statusText: 'No Content' });

      http.expectOne(ME_URL).flush(ownProfile({ avatarUrl: null }));
      fixture.detectChanges();
      expect(el().querySelector('button.delete-avatar')).toBeNull();
    });
  });
});
