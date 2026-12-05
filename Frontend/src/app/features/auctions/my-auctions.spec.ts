import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { pushStub, PushStub } from '../../../testing/push-stub';
import { MyAuction } from '../../core/api/models';
import { PushClient } from '../../core/push/push-client';
import { MyAuctions } from './my-auctions';

const URL = '/api/auctions/mine';

function auction(overrides: Partial<MyAuction>): MyAuction {
  return {
    publicAuctionId: 'auction-1',
    sellerUserId: 'me-user',
    currentWinningUserId: null,
    status: 'Active',
    currentPrice: 150,
    endsOn: new Date(Date.now() + 600_000).toISOString(),
    itemName: 'Rusty Sword',
    itemRarity: 'Common',
    itemOfficialPrice: 42,
    cancellationReason: null,
    createdOn: new Date(Date.now() - 60_000).toISOString(),
    ...overrides,
  };
}

describe('MyAuctions', () => {
  let fixture: ComponentFixture<MyAuctions>;
  let http: HttpTestingController;
  let push: PushStub;

  beforeEach(async () => {
    vi.useFakeTimers();
    push = pushStub();
    await TestBed.configureTestingModule({
      imports: [MyAuctions],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PushClient, useValue: push },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MyAuctions);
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

  function rows(table: string): string[] {
    return Array.from(el().querySelectorAll(`table.${table} tr`))
      .slice(1)
      .map((row) => row.textContent ?? '');
  }

  it('renders the hall navigation', () => {
    http.expectOne(URL).flush([]);
    expect(el().querySelector('app-hall-nav')).not.toBeNull();
  });

  it('requests the own list without a limit parameter', () => {
    http.expectOne(URL).flush([]);
  });

  it('refreshes the own list only on AuctionChanged for one of its auctions', () => {
    http.expectOne(URL).flush([auction({ publicAuctionId: 'a-1' })]);
    push.emit('AuctionChanged', '{"auctionId":"a-1"}');
    http.expectOne(URL).flush([auction({ publicAuctionId: 'a-1' })]);
    fixture.detectChanges();
    expect(el().textContent).not.toContain('No auctions');

    push.emit('AuctionChanged', '{"auctionId":"zzz"}');
    push.emit('AuctionListChanged');
    http.expectNone(URL);
  });

  it('splits running and finished auctions into two tables', () => {
    http.expectOne(URL).flush([
      auction({ publicAuctionId: 'p', status: 'Pending', itemName: null }),
      auction({ publicAuctionId: 'a', status: 'Active' }),
      auction({ publicAuctionId: 'c', status: 'Closed', itemName: 'Old Helmet' }),
      auction({
        publicAuctionId: 'x',
        status: 'Cancelled',
        itemName: null,
        cancellationReason: 'Activation timed out',
      }),
    ]);
    fixture.detectChanges();
    expect(rows('running')).toHaveLength(2);
    expect(rows('running').join(' ')).toContain('Rusty Sword');
    expect(rows('finished')).toHaveLength(2);
    expect(rows('finished').join(' ')).toContain('Old Helmet');
    expect(rows('finished').join(' ')).toContain('Activation timed out');
  });

  it('links every row to the auction detail', () => {
    http
      .expectOne(URL)
      .flush([
        auction({ publicAuctionId: 'abc' }),
        auction({ publicAuctionId: 'def', status: 'Closed' }),
      ]);
    fixture.detectChanges();
    expect(el().querySelector('a[href="/auctions/abc"]')).not.toBeNull();
    expect(el().querySelector('a[href="/auctions/def"]')).not.toBeNull();
  });

  it('polls again after ten seconds', () => {
    http.expectOne(URL).flush([]);
    fixture.detectChanges();
    vi.advanceTimersByTime(10_000);
    http.expectOne(URL).flush([auction({})]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Rusty Sword');
  });

  it('shows an empty-state message', () => {
    http.expectOne(URL).flush([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('You have not listed anything yet');
  });

  it('shows the normalized error and leaves a 401 to the interceptor', () => {
    http
      .expectOne(URL)
      .flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(el().querySelector('.error')).not.toBeNull();
  });

  it('colours the countdown of a running auction that ends within a minute', () => {
    http.expectOne(URL).flush([auction({ endsOn: new Date(Date.now() + 45_000).toISOString() })]);
    fixture.detectChanges();
    expect(el().querySelector('table.running app-countdown[data-left="amber"]')).not.toBeNull();
  });

  describe('status chips and end stamps', () => {
    function load(): void {
      http.expectOne(URL).flush([
        auction({ publicAuctionId: 'a', status: 'Active' }),
        auction({
          publicAuctionId: 'c',
          status: 'Closed',
          itemName: 'Old Helmet',
          currentWinningUserId: 'buyer-1',
        }),
      ]);
      fixture.detectChanges();
    }

    it('wraps the status of both tables in a chip carrying the status', () => {
      load();
      const running = el().querySelector('table.running td > span.status[data-status="Active"]');
      const finished = el().querySelector('table.finished td > span.status[data-status="Closed"]');
      expect(running?.textContent).toBe('Active');
      expect(finished?.textContent).toBe('Closed');
    });

    it('stamps the finished rows only', () => {
      load();
      expect(el().querySelector('table.finished .lot-row > app-end-stamp')).not.toBeNull();
      expect(el().querySelector('table.running app-end-stamp')).toBeNull();
    });

    it('shows a sold stamp without the slam and keeps the item name as the row text', () => {
      load();
      const stamp = el().querySelector('table.finished .lot-row .stamp[data-end=sold]');
      expect(stamp).not.toBeNull();
      expect(stamp?.classList.contains('in')).toBe(false);
      expect(el().querySelector('table.finished .lot-row')?.textContent).toBe('Old Helmet');
    });
  });
});
