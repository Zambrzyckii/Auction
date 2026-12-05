import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { pushStub, PushStub } from '../../../testing/push-stub';
import { installStorageStub } from '../../../testing/storage-stub';
import { tokenWithClaims } from '../../../testing/token-fixture';
import { Auction } from '../../core/api/models';
import { Session } from '../../core/auth/session';
import { TokenStorage } from '../../core/auth/token-storage';
import { PushClient } from '../../core/push/push-client';
import { FastBid } from '../../pixel/auctions/fast-bid';
import { AuctionList } from './auction-list';
import { fastBidAmount } from './auction-rules';

function auction(overrides: Partial<Auction>): Auction {
  return {
    publicAuctionId: 'auction-1',
    sellerUserId: 'seller-1',
    currentWinningUserId: null,
    status: 'Active',
    currentPrice: 150,
    endsOn: new Date(Date.now() + 600_000).toISOString(),
    itemName: 'Rusty Sword',
    itemRarity: 'Common',
    itemOfficialPrice: 42,
    cancellationReason: null,
    ...overrides,
  };
}

describe('AuctionList', () => {
  let fixture: ComponentFixture<AuctionList>;
  let http: HttpTestingController;
  let push: PushStub;

  beforeEach(async () => {
    vi.useFakeTimers();
    push = pushStub();
    installStorageStub();
    await TestBed.configureTestingModule({
      imports: [AuctionList],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PushClient, useValue: push },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuctionList);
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

  it('renders the hall navigation', () => {
    http.expectOne('/api/auctions?limit=50').flush([]);
    expect(el().querySelector('app-hall-nav nav.hall-nav')).not.toBeNull();
  });

  it('always requests the list with an explicit limit', () => {
    http.expectOne('/api/auctions?limit=50').flush([]);
  });

  it('refreshes the list on AuctionListChanged and once more after 2 s', () => {
    http.expectOne('/api/auctions?limit=50').flush([]);
    push.emit('AuctionListChanged');
    http.expectOne('/api/auctions?limit=50').flush([]);
    vi.advanceTimersByTime(2000);
    http.expectOne('/api/auctions?limit=50').flush([]);
  });

  it('lists active auctions with a countdown and a detail link', () => {
    http.expectOne('/api/auctions?limit=50').flush([auction({ publicAuctionId: 'abc' })]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Rusty Sword');
    expect(el().textContent).toMatch(/min.*s/);
    expect(el().querySelector('a[href="/auctions/abc"]')).not.toBeNull();
  });

  it('colours the countdown of a row that ends within a minute', () => {
    http
      .expectOne('/api/auctions?limit=50')
      .flush([auction({ endsOn: new Date(Date.now() + 45_000).toISOString() })]);
    fixture.detectChanges();
    expect(el().querySelector('tr app-countdown[data-left="amber"]')).not.toBeNull();
  });

  it('marks the tile of a Legendary row', () => {
    http.expectOne('/api/auctions?limit=50').flush([auction({ itemRarity: 'Legendary' })]);
    fixture.detectChanges();
    expect(el().querySelector('td.lot app-item-tile[data-rarity="Legendary"]')).not.toBeNull();
  });

  it('shows an empty-state message', () => {
    http.expectOne('/api/auctions?limit=50').flush([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('No active auctions');
  });

  it('links to my auctions only once logged in', () => {
    http.expectOne('/api/auctions?limit=50').flush([]);
    fixture.detectChanges();
    expect(el().querySelector('a[href="/auctions/mine"]')).toBeNull();
    new TokenStorage().set(
      tokenWithClaims({ nameid: 'me-user', exp: Math.floor(Date.now() / 1000) + 600 }),
    );
    TestBed.inject(Session).syncFromStorage();
    fixture.detectChanges();
    expect(el().querySelector('a[href="/auctions/mine"]')).not.toBeNull();
  });

  it('shows the normalized error on a gateway failure', () => {
    http
      .expectOne('/api/auctions?limit=50')
      .flush('<html>502</html>', { status: 502, statusText: 'Bad Gateway' });
    fixture.detectChanges();
    const error = el().querySelector('.error')?.textContent ?? '';
    expect(error.length).toBeGreaterThan(0);
    expect(error).not.toContain('<');
  });

  describe('live lots', () => {
    const LIST = '/api/auctions?limit=50';
    const ME = 'me-user';

    function logIn(): void {
      new TokenStorage().set(
        tokenWithClaims({ nameid: ME, exp: Math.floor(Date.now() / 1000) + 600 }),
      );
      TestBed.inject(Session).syncFromStorage();
    }

    function flushList(rows: Auction[], names: Record<string, string> = {}): void {
      http.expectOne(LIST).flush(rows);
      vi.advanceTimersByTime(0);
      const ids = Object.keys(names);
      if (ids.length > 0) {
        http
          .expectOne((r) => r.url === '/api/profiles')
          .flush(ids.map((userId) => ({ userId, username: names[userId], avatarUrl: null })));
      }
      fixture.detectChanges();
    }

    function repoll(rows: Auction[]): void {
      push.emit('AuctionListChanged');
      flushList(rows);
    }

    function row(): HTMLElement {
      return el().querySelector<HTMLElement>('tr[data-lead], tr:has(> td)')!;
    }

    function fire(): void {
      fixture.debugElement.query(By.directive(FastBid)).triggerEventHandler('fire');
      fixture.detectChanges();
    }

    it('shows the leader as a name, You or No bids yet', () => {
      logIn();
      flushList(
        [
          auction({ publicAuctionId: 'a', currentWinningUserId: 'bo-id' }),
          auction({ publicAuctionId: 'b', currentWinningUserId: ME }),
          auction({ publicAuctionId: 'c', currentWinningUserId: null }),
        ],
        { 'bo-id': 'Bo' },
      );
      const leaders = Array.from(el().querySelectorAll('td.leader')).map((td) =>
        td.textContent?.trim(),
      );
      expect(leaders).toEqual(['Bo', 'You', 'No bids yet']);
      expect(el().querySelectorAll('td.leader span.you').length).toBe(1);
    });

    it('marks the lots the user leads and the lots the user owns', () => {
      logIn();
      flushList([
        auction({ publicAuctionId: 'a', currentWinningUserId: ME }),
        auction({ publicAuctionId: 'b', sellerUserId: ME }),
      ]);
      const rows = el().querySelectorAll('tr[data-lead]');
      expect(rows.length).toBe(1);
      expect(rows[0].getAttribute('data-lead')).toBe('me');
      expect(el().querySelectorAll('tr[data-own="true"]').length).toBe(1);
    });

    it('refreshes on AuctionChanged and once more after 2 s', () => {
      http.expectOne(LIST).flush([]);
      push.emit('AuctionChanged', '{"auctionId":"auction-1"}');
      http.expectOne(LIST).flush([]);
      vi.advanceTimersByTime(2000);
      http.expectOne(LIST).flush([]);
    });

    it('posts the fast bid amount to the lot when a hold completes', () => {
      logIn();
      flushList([auction({ publicAuctionId: 'a/b', currentPrice: 150 })]);
      fire();
      const request = http.expectOne('/api/auctions/a%2Fb/bid');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ amount: fastBidAmount(150) });
      request.flush({});
      fixture.detectChanges();
      expect(el().querySelector('app-fast-bid button')?.getAttribute('aria-disabled')).toBe('true');
    });

    it('shows the placed note and the won moment once a poll confirms the bid', () => {
      logIn();
      flushList([auction({ currentPrice: 150 })]);
      fire();
      http.expectOne('/api/auctions/auction-1/bid').flush({});
      repoll([auction({ currentPrice: 158, currentWinningUserId: ME })]);
      expect(el().querySelector('.fast-note')?.textContent).toBe('Bid placed. $158 locked.');
      expect(row().getAttribute('data-won')).toBe('a');
      vi.advanceTimersByTime(900);
      fixture.detectChanges();
      expect(row().getAttribute('data-won')).toBeNull();
      vi.advanceTimersByTime(1100);
      http.expectOne(LIST).flush([auction({ currentPrice: 158, currentWinningUserId: ME })]);
      vi.advanceTimersByTime(2000);
      fixture.detectChanges();
      expect(el().querySelector('.fast-note')?.textContent).toBe(
        'You are already the highest bidder.',
      );
    });

    it('says so when another bidder moved past the fast bid', () => {
      logIn();
      flushList([auction({ currentPrice: 150 })]);
      fire();
      http.expectOne('/api/auctions/auction-1/bid').flush({});
      repoll([auction({ currentPrice: 200, currentWinningUserId: 'bo-id' })]);
      http.expectOne((r) => r.url === '/api/profiles').flush([]);
      expect(el().querySelector('.fast-note')?.textContent).toBe(
        'Outbid before your bid landed. Fast bid is now $210.',
      );
    });

    it('gives up on an unconfirmed bid after 20 s', () => {
      logIn();
      flushList([auction({ currentPrice: 150 })]);
      fire();
      http.expectOne('/api/auctions/auction-1/bid').flush({});
      vi.advanceTimersByTime(10_000);
      http.expectOne(LIST).flush([auction({ currentPrice: 150 })]);
      vi.advanceTimersByTime(10_000);
      http.expectOne(LIST).flush([auction({ currentPrice: 150 })]);
      fixture.detectChanges();
      expect(el().querySelector('.fast-note')?.textContent).toBe(
        'Bid not confirmed. It may have been rejected.',
      );
    });

    it('gives up at 20 s from its own timer when no poll lands', () => {
      logIn();
      flushList([auction({ currentPrice: 150 })]);
      fire();
      http.expectOne('/api/auctions/auction-1/bid').flush({});
      vi.advanceTimersByTime(10_000);
      http.expectOne(LIST).flush('down', { status: 500, statusText: 'Server Error' });
      vi.advanceTimersByTime(10_000);
      fixture.detectChanges();
      expect(el().querySelector('.fast-note')?.textContent).toBe(
        'Bid not confirmed. It may have been rejected.',
      );
      expect(el().querySelector('app-fast-bid button')?.getAttribute('aria-disabled')).toBeNull();
    });

    it('keeps a newer pending bid when an older request fails late', () => {
      logIn();
      flushList([auction({ currentPrice: 150 })]);
      fire();
      const first = http.expectOne('/api/auctions/auction-1/bid');
      repoll([auction({ currentPrice: 200, currentWinningUserId: 'bo-id' })]);
      http.expectOne((r) => r.url === '/api/profiles').flush([]);
      vi.advanceTimersByTime(1);
      fire();
      const second = http.expectOne('/api/auctions/auction-1/bid');
      first.flush({ error: 'Late.' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(el().querySelector('app-fast-bid button')?.getAttribute('aria-disabled')).toBe('true');
      second.flush({});
    });

    it('shows the API message when the bid is refused', () => {
      logIn();
      flushList([auction({ currentPrice: 150 })]);
      fire();
      http
        .expectOne('/api/auctions/auction-1/bid')
        .flush({ error: 'Not enough funds.' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(el().querySelector('.fast-note')?.textContent).toBe('Not enough funds.');
      expect(el().querySelector('app-fast-bid button')?.getAttribute('aria-disabled')).toBeNull();
    });

    it('plays the outbid hit and offers Bid back when a poll takes the lead away', () => {
      logIn();
      flushList([auction({ currentWinningUserId: ME })]);
      expect(row().getAttribute('data-hit')).toBeNull();
      expect(row().getAttribute('data-outbid')).toBeNull();
      repoll([auction({ currentWinningUserId: 'bo-id', currentPrice: 200 })]);
      http.expectOne((r) => r.url === '/api/profiles').flush([]);
      fixture.detectChanges();
      expect(row().getAttribute('data-hit')).not.toBeNull();
      expect(row().getAttribute('data-outbid')).toBe('true');
      expect(el().querySelector('.fb-label')?.textContent).toBe('Bid back');
      vi.advanceTimersByTime(1400);
      fixture.detectChanges();
      expect(row().getAttribute('data-hit')).toBeNull();
      expect(row().getAttribute('data-outbid')).toBe('true');
    });

    it('drops the outbid mark when the user leads the lot again', () => {
      logIn();
      flushList([auction({ currentWinningUserId: ME })]);
      repoll([auction({ currentWinningUserId: 'bo-id', currentPrice: 200 })]);
      http.expectOne((r) => r.url === '/api/profiles').flush([]);
      repoll([auction({ currentWinningUserId: ME, currentPrice: 300 })]);
      expect(row().getAttribute('data-outbid')).toBeNull();
      expect(el().querySelector('.fb-label')?.textContent).toBe('Hold to bid');
    });

    it('expires the outbid mark after 90 s', () => {
      logIn();
      const rows = [auction({ currentWinningUserId: 'bo-id', currentPrice: 200 })];
      flushList([auction({ currentWinningUserId: ME })]);
      repoll(rows);
      http.expectOne((r) => r.url === '/api/profiles').flush([]);
      expect(row().getAttribute('data-outbid')).toBe('true');
      for (let step = 0; step < 9; step++) {
        vi.advanceTimersByTime(10_000);
        http.match(LIST).forEach((request) => request.flush(rows));
        vi.advanceTimersByTime(0);
        http.match((r) => r.url === '/api/profiles').forEach((request) => request.flush([]));
      }
      fixture.detectChanges();
      expect(row().getAttribute('data-outbid')).toBeNull();
    });

    it('treats the first poll as a baseline', () => {
      logIn();
      flushList([
        auction({ publicAuctionId: 'a', currentWinningUserId: 'bo-id' }),
        auction({ publicAuctionId: 'b', currentWinningUserId: ME }),
        auction({ publicAuctionId: 'c', currentWinningUserId: null }),
      ]);
      http.expectOne((r) => r.url === '/api/profiles').flush([]);
      fixture.detectChanges();
      expect(el().querySelectorAll('tr:has(> td)').length).toBe(3);
      expect(el().querySelectorAll('tr[data-hit], tr[data-outbid], tr[data-won]').length).toBe(0);
      expect(
        Array.from(el().querySelectorAll('.fb-label')).map((label) => label.textContent),
      ).toEqual(['Hold to bid', 'Hold to bid', 'Hold to bid']);
    });
  });
});
