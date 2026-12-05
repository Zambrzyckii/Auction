import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { pushStub, PushStub } from '../../../testing/push-stub';
import { installStorageStub } from '../../../testing/storage-stub';
import { tokenWithClaims } from '../../../testing/token-fixture';
import { Auction, AuctionBid } from '../../core/api/models';
import { TokenStorage } from '../../core/auth/token-storage';
import { ProfileDirectory, shortId } from '../../core/profiles/profile-directory';
import { PushClient } from '../../core/push/push-client';
import { AuctionBackdrop } from '../../pixel/auctions/backdrop';
import { AuctionDetail } from './auction-detail';

const URL = '/api/auctions/abc';
const BIDS_URL = '/api/auctions/abc/bids';
const MY_ID = 'me-user';

function auction(overrides: Partial<Auction>): Auction {
  return {
    publicAuctionId: 'abc',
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

function bid(overrides: Partial<AuctionBid>): AuctionBid {
  return {
    bidderUserId: 'cafebabe-0000-0000-0000-000000000000',
    amount: 200,
    placedOn: new Date().toISOString(),
    ...overrides,
  };
}

describe('AuctionDetail', () => {
  let fixture: ComponentFixture<AuctionDetail>;
  let http: HttpTestingController;
  let push: PushStub;
  let directoryNames: WritableSignal<ReadonlyMap<string, string>>;
  let directoryStub: { ensure: ReturnType<typeof vi.fn>; label(userId: string): string };

  beforeEach(async () => {
    vi.useFakeTimers();
    push = pushStub();
    installStorageStub();
    new TokenStorage().set(
      tokenWithClaims({ nameid: MY_ID, exp: Math.floor(Date.now() / 1000) + 600 }),
    );
    directoryNames = signal<ReadonlyMap<string, string>>(new Map());
    directoryStub = {
      ensure: vi.fn(),
      label: (userId: string) => directoryNames().get(userId) ?? shortId(userId),
    };
    await TestBed.configureTestingModule({
      imports: [AuctionDetail],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProfileDirectory, useValue: directoryStub },
        { provide: PushClient, useValue: push },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'abc' }) } },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuctionDetail);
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

  function flushBids(bids: AuctionBid[]): void {
    http.expectOne(BIDS_URL).flush(bids);
  }

  it('renders the hall navigation and a link back to all lots', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([]);
    fixture.detectChanges();
    expect(el().querySelector('app-hall-nav')).not.toBeNull();
    expect(el().querySelector('p.back a')?.getAttribute('href')).toBe('/auctions');
  });

  it('shows an active auction with its countdown', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Rusty Sword');
    expect(el().textContent).toContain('150');
    expect(el().textContent).toMatch(/min.*s/);
    expect(el().textContent).toContain('No bids yet');
  });

  it('keeps polling an active auction every 2.5 seconds', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([]);
    fixture.detectChanges();
    vi.advanceTimersByTime(2500);
    http.expectOne(URL).flush(auction({ currentPrice: 180 }));
    flushBids([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('180');
  });

  it('explains the Pending status', () => {
    http.expectOne(URL).flush(auction({ status: 'Pending' }));
    flushBids([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Waiting for the item lock');
  });

  it('shows the cancellation reason and stops polling', () => {
    http
      .expectOne(URL)
      .flush(auction({ status: 'Cancelled', cancellationReason: 'Item could not be locked' }));
    flushBids([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Item could not be locked');
    vi.advanceTimersByTime(10_000);
    http.expectNone(URL);
    http.expectNone(BIDS_URL);
  });

  it('stops polling once the auction closes', () => {
    http.expectOne(URL).flush(auction({ status: 'Closed' }));
    flushBids([]);
    fixture.detectChanges();
    vi.advanceTimersByTime(10_000);
    http.expectNone(URL);
    http.expectNone(BIDS_URL);
  });

  it('loads the bids of a closed auction whose read lands first', () => {
    http.expectOne(URL).flush(
      auction({
        status: 'Closed',
        currentPrice: 220,
        currentWinningUserId: 'cafebabe-0000-0000-0000-000000000000',
      }),
    );
    fixture.detectChanges();
    flushBids([bid({ amount: 220 })]);
    fixture.detectChanges();
    expect(el().textContent).toContain('220');
    expect(el().textContent).not.toContain('No bids yet');
    vi.advanceTimersByTime(10_000);
    http.expectNone(URL);
    http.expectNone(BIDS_URL);
  });

  it('loads the bids of a cancelled auction whose read lands first', () => {
    http.expectOne(URL).flush(auction({ status: 'Cancelled' }));
    fixture.detectChanges();
    flushBids([]);
    fixture.detectChanges();
    expect(el().textContent).toContain('No bids yet');
    vi.advanceTimersByTime(10_000);
    http.expectNone(URL);
    http.expectNone(BIDS_URL);
  });

  it('says not found on a 404', () => {
    http.expectOne(URL).flush(null, { status: 404, statusText: 'Not Found' });
    http.expectOne(BIDS_URL).flush(null, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(el().querySelector('.error')?.textContent).toContain('Auction not found');
  });

  it('refreshes the auction and its bids on AuctionChanged for this id, and once more after 2 s', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([]);

    push.emit('AuctionChanged', '{"auctionId":"other"}');
    http.expectNone(URL);
    http.expectNone(BIDS_URL);

    push.emit('AuctionChanged', '{"auctionId":"abc"}');
    http.expectOne(URL).flush(auction({ currentPrice: 180 }));
    http.expectOne(BIDS_URL).flush([]);
    vi.advanceTimersByTime(2000);
    http.expectOne(URL).flush(auction({ currentPrice: 180 }));
    http.expectOne(BIDS_URL).flush([]);
  });

  it('lists the bid history with shortened bidder ids', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([bid({ amount: 220 }), bid({ amount: 200, placedOn: '2026-11-10T11:00:00Z' })]);
    fixture.detectChanges();
    expect(el().textContent).toContain('cafebabe');
    expect(el().textContent).not.toContain('cafebabe-0000');
    expect(el().textContent).toContain('220');
  });

  it('marks own bids as You', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([bid({ bidderUserId: MY_ID })]);
    fixture.detectChanges();
    expect(el().textContent).toContain('You');
  });

  it('passes the bidder ids to the profile directory', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([bid({}), bid({ bidderUserId: MY_ID })]);
    expect(directoryStub.ensure).toHaveBeenCalledWith([
      'cafebabe-0000-0000-0000-000000000000',
      MY_ID,
    ]);
  });

  it('shows the username once the directory knows it', () => {
    directoryNames.set(new Map([['cafebabe-0000-0000-0000-000000000000', 'alice']]));
    http.expectOne(URL).flush(auction({}));
    flushBids([bid({})]);
    fixture.detectChanges();
    expect(el().textContent).toContain('alice');
  });

  it('links other bidders to their profiles but never myself', () => {
    http.expectOne(URL).flush(auction({}));
    flushBids([bid({}), bid({ bidderUserId: MY_ID, amount: 180 })]);
    fixture.detectChanges();
    const links = Array.from(el().querySelectorAll('td a')).map((a) => a.getAttribute('href'));
    expect(links).toContain('/profiles/cafebabe-0000-0000-0000-000000000000');
    expect(links).not.toContain(`/profiles/${MY_ID}`);
  });

  describe('bidding', () => {
    function load(overrides: Partial<Auction>): void {
      http.expectOne(URL).flush(auction(overrides));
      flushBids([]);
      fixture.detectChanges();
    }

    function blockReason(): string | null {
      return fixture.componentInstance.bidBlockReason();
    }

    it('allows a higher bid from a challenger', () => {
      load({ currentPrice: 150 });
      fixture.componentInstance.bidAmount.set(200);
      expect(blockReason()).toBeNull();
    });

    it('blocks a bid at or below the current price', () => {
      load({ currentPrice: 150 });
      fixture.componentInstance.bidAmount.set(150);
      expect(blockReason()).toBeTypeOf('string');
      expect(blockReason()!.length).toBeGreaterThan(0);
    });

    it('blocks the seller', () => {
      load({ sellerUserId: MY_ID });
      fixture.componentInstance.bidAmount.set(200);
      expect(blockReason()).toBeTypeOf('string');
    });

    it('blocks the current leader', () => {
      load({ currentWinningUserId: MY_ID });
      fixture.componentInstance.bidAmount.set(200);
      expect(blockReason()).toBeTypeOf('string');
    });

    it('posts the bid and shows the pending note', () => {
      load({});
      fixture.componentInstance.bidAmount.set(200);
      fixture.componentInstance.placeBid();
      const req = http.expectOne('/api/auctions/abc/bid');
      expect(req.request.body).toEqual({ amount: 200 });
      req.flush(null);
      fixture.detectChanges();
      expect(el().querySelector('.notice')?.textContent).toContain('confirmation');
    });

    it('reports confirmation once the history shows the bid', () => {
      load({});
      fixture.componentInstance.bidAmount.set(200);
      fixture.componentInstance.placeBid();
      http.expectOne('/api/auctions/abc/bid').flush(null);
      fixture.detectChanges();
      expect(el().textContent).toContain('waiting for confirmation');

      vi.advanceTimersByTime(2500);
      http.expectOne(URL).flush(auction({ currentPrice: 200 }));
      flushBids([bid({ bidderUserId: MY_ID, amount: 200 })]);
      fixture.detectChanges();
      expect(el().textContent).toContain('Bid confirmed.');
    });

    it('warns when the bid is still unconfirmed after twenty seconds', () => {
      load({});
      fixture.componentInstance.bidAmount.set(200);
      fixture.componentInstance.placeBid();
      http.expectOne('/api/auctions/abc/bid').flush(null);
      for (let i = 0; i < 9; i++) {
        vi.advanceTimersByTime(2500);
        http.expectOne(URL).flush(auction({}));
        flushBids([]);
      }
      fixture.detectChanges();
      expect(el().textContent).toContain('not confirmed yet');
    });

    it('surfaces the BidInProgress conflict', () => {
      load({});
      fixture.componentInstance.bidAmount.set(200);
      fixture.componentInstance.placeBid();
      http
        .expectOne('/api/auctions/abc/bid')
        .flush({ error: 'Bid already in progress.' }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();
      expect(el().querySelector('.notice')?.textContent).toContain('already in progress');
    });
  });

  describe('trading floor backdrop', () => {
    const OTHER_ID = 'cafebabe-0000-0000-0000-000000000000';

    function backdrop(): AuctionBackdrop {
      return fixture.debugElement.query(By.directive(AuctionBackdrop)).componentInstance;
    }

    function backdropEl(): HTMLElement {
      return el().querySelector('app-auction-backdrop') as HTMLElement;
    }

    function loadAgreeing(): void {
      http.expectOne(URL).flush(auction({ currentPrice: 220, currentWinningUserId: OTHER_ID }));
      fixture.detectChanges();
    }

    it('sits right after the heading', () => {
      loadAgreeing();
      flushBids([bid({ amount: 220 }), bid({ amount: 200 })]);
      fixture.detectChanges();
      expect(el().querySelector(':scope > h2')?.nextElementSibling?.tagName).toBe(
        'APP-AUCTION-BACKDROP',
      );
    });

    it('waits for the bids before it shows a mood', () => {
      loadAgreeing();
      expect(backdrop().bids()).toBeNull();
      expect(backdropEl().hasAttribute('data-mood')).toBe(false);
      flushBids([bid({ amount: 220 }), bid({ amount: 200 })]);
      fixture.detectChanges();
      expect(backdrop().bids()).toHaveLength(2);
      expect(backdropEl().hasAttribute('data-mood')).toBe(true);
    });

    it('labels bidders like the bids table', () => {
      loadAgreeing();
      flushBids([bid({ amount: 220 }), bid({ amount: 200 })]);
      fixture.detectChanges();
      expect(backdrop().labelOf()(bid({ bidderUserId: MY_ID }))).toBe('You');
      expect(backdrop().labelOf()(bid({}))).toBe('cafebabe');
      expect(backdrop().feed()?.info.list[1].who).toBe('cafebabe');
      directoryNames.set(new Map([[OTHER_ID, 'alice']]));
      fixture.detectChanges();
      expect(backdrop().feed()?.info.list[1].who).toBe('alice');
    });

    it('shows the lead mood to the winning bidder', () => {
      http.expectOne(URL).flush(auction({ currentPrice: 220, currentWinningUserId: MY_ID }));
      fixture.detectChanges();
      flushBids([bid({ bidderUserId: MY_ID, amount: 220 })]);
      fixture.detectChanges();
      expect(backdropEl().getAttribute('data-mood')).toBe('lead');
    });
  });

  describe('lot card and bid bar structure', () => {
    function load(overrides: Partial<Auction>): void {
      http.expectOne(URL).flush(auction(overrides));
      flushBids([]);
      fixture.detectChanges();
    }

    function lotTable(): HTMLTableElement {
      return el().querySelector(':scope > table') as HTMLTableElement;
    }

    it('keeps the card rows in the order the grid placement assumes', () => {
      load({});
      const heads = Array.from(lotTable().querySelectorAll(':scope > tr > th')).map((th) =>
        th.textContent?.trim(),
      );
      expect(heads).toEqual(['Item', 'Status', 'Current price', 'Ends in']);
    });

    it('keeps the tile, the name and the rarity chip in the item cell', () => {
      load({});
      const cell = lotTable().querySelector(':scope > tr:nth-child(1) > td.lot') as HTMLElement;
      expect(cell.querySelector(':scope > span.lot-row > app-item-tile.lot')).not.toBeNull();
      expect(cell.querySelector(':scope > span.rarity')).not.toBeNull();
    });

    it('keeps the price cell third and the countdown cell fourth', () => {
      load({});
      expect(
        lotTable().querySelector(':scope > tr:nth-child(3) > td.current-price'),
      ).not.toBeNull();
      expect(
        lotTable().querySelector(':scope > tr:nth-child(4) > td > app-countdown'),
      ).not.toBeNull();
    });

    it('keeps the bid form as a label with its field, the block line and the button', () => {
      load({});
      const form = el().querySelector('form') as HTMLFormElement;
      expect(Array.from(form.children).map((child) => child.tagName)).toEqual([
        'LABEL',
        'P',
        'BUTTON',
      ]);
      expect(form.querySelector(':scope > label > input[type=number]')).not.toBeNull();
      expect(form.querySelector(':scope > p.error')).not.toBeNull();
      expect(form.querySelector(':scope > button[type=submit]')).not.toBeNull();
    });

    it('drops the block line when the bid is allowed', () => {
      load({});
      fixture.componentInstance.bidAmount.set(200);
      fixture.detectChanges();
      const form = el().querySelector('form') as HTMLFormElement;
      expect(Array.from(form.children).map((child) => child.tagName)).toEqual(['LABEL', 'BUTTON']);
    });
  });

  describe('price bump', () => {
    function load(price: number, winner: string | null = null): void {
      http.expectOne(URL).flush(auction({ currentPrice: price, currentWinningUserId: winner }));
      flushBids([]);
      fixture.detectChanges();
    }

    function priceCell(): HTMLElement {
      return el().querySelector('td.current-price') as HTMLElement;
    }

    it('shows no tag on the first read', () => {
      load(150);
      expect(priceCell().querySelector('.tag')).toBeNull();
    });

    it('tags a changed price without adding text to the cell', () => {
      load(150);
      vi.advanceTimersByTime(2500);
      load(180, 'cafebabe-0000-0000-0000-000000000000');
      const tag = priceCell().querySelector('app-price-bump .tag[data-text="+30"]');
      expect(tag).not.toBeNull();
      expect(tag?.textContent).toBe('');
      expect(priceCell().textContent?.trim()).toBe('180');
    });
  });

  describe('closing time', () => {
    function load(endsOn: string): void {
      http.expectOne(URL).flush(auction({ endsOn }));
      flushBids([]);
      fixture.detectChanges();
    }

    function endsCell(): HTMLElement {
      return el().querySelector('table > tr:nth-child(4) > td') as HTMLElement;
    }

    it('holds the countdown and then the extension tag in the Ends in cell', () => {
      load(new Date(Date.now() + 600_000).toISOString());
      expect(Array.from(endsCell().children).map((child) => child.tagName)).toEqual([
        'APP-COUNTDOWN',
        'APP-EXTENSION-TAG',
      ]);
      expect(el().textContent).toMatch(/min.*s/);
    });

    it('colours the countdown amber under a minute', () => {
      load(new Date(Date.now() + 45_000).toISOString());
      expect(el().querySelector('app-countdown[data-left="amber"]')).not.toBeNull();
    });

    it('tags a poll that pushes the end out by 30 seconds', () => {
      const first = Date.now() + 600_000;
      load(new Date(first).toISOString());
      expect(endsCell().querySelector('.tag')).toBeNull();
      vi.advanceTimersByTime(2500);
      load(new Date(first + 30_000).toISOString());
      expect(endsCell().querySelector('app-extension-tag .tag[data-text="+30 s"]')).not.toBeNull();
    });
  });

  describe('own bids and bid hint', () => {
    function load(overrides: Partial<Auction>): void {
      http.expectOne(URL).flush(auction(overrides));
      flushBids([]);
      fixture.detectChanges();
    }

    function blockLine(): HTMLElement | null {
      return el().querySelector('form > p.error');
    }

    it('wraps my label in a you chip and leaves other bidders as links', () => {
      http.expectOne(URL).flush(auction({}));
      flushBids([bid({}), bid({ bidderUserId: MY_ID, amount: 180 })]);
      fixture.detectChanges();
      const chips = el().querySelectorAll('td > span.you');
      expect(chips).toHaveLength(1);
      expect(chips[0].textContent?.trim()).toBe('You');
      expect(el().querySelectorAll('td > a')).toHaveLength(1);
      expect(el().querySelector('td > a > span.you')).toBeNull();
    });

    it('softens the block line while nothing is typed', () => {
      load({});
      expect(blockLine()?.classList.contains('hint')).toBe(true);
    });

    it('keeps the block line soft when the field is emptied', () => {
      load({});
      const field = el().querySelector('form input[type=number]') as HTMLInputElement;
      field.value = '';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(fixture.componentInstance.bidAmount()).toBeNaN();
      expect(blockLine()?.classList.contains('hint')).toBe(true);
    });

    it('turns the block line back to an error once a too low amount is typed', () => {
      load({ currentPrice: 150 });
      fixture.componentInstance.bidAmount.set(100);
      fixture.detectChanges();
      expect(blockLine()?.classList.contains('error')).toBe(true);
      expect(blockLine()?.classList.contains('hint')).toBe(false);
    });

    it('keeps the seller refusal as an error', () => {
      load({ sellerUserId: MY_ID });
      fixture.componentInstance.bidAmount.set(200);
      fixture.detectChanges();
      expect(blockLine()?.classList.contains('error')).toBe(true);
      expect(blockLine()?.classList.contains('hint')).toBe(false);
    });
  });

  describe('status chip and end stamp', () => {
    function load(overrides: Partial<Auction>): void {
      http.expectOne(URL).flush(auction(overrides));
      flushBids([]);
      fixture.detectChanges();
    }

    const stamp = () => el().querySelector('.lot-row > app-end-stamp .stamp') as HTMLElement | null;

    it('wraps the status text in a chip carrying the status', () => {
      load({});
      const chip = el().querySelector('td > span.status[data-status="Active"]');
      expect(chip?.textContent).toBe('Active');
    });

    it('puts the end stamp in the lot row without adding text to it', () => {
      load({});
      expect(el().querySelector('.lot-row > app-end-stamp')).not.toBeNull();
      expect(el().querySelector('.lot-row')?.textContent).toBe('Rusty Sword');
    });

    it('shows the dots for a pending auction', () => {
      load({ status: 'Pending' });
      expect(el().querySelectorAll('.lot-row app-end-stamp .dots > i')).toHaveLength(3);
    });

    it('shows a sold stamp without the slam when the page loads on a closed auction', () => {
      load({ status: 'Closed', currentWinningUserId: 'cafebabe-0000-0000-0000-000000000000' });
      expect(el().querySelector('.stamp[data-end=sold]')).not.toBeNull();
      expect(stamp()?.classList.contains('in')).toBe(false);
    });

    it('slams the stamp in when a poll sees the auction close', () => {
      load({});
      expect(stamp()).toBeNull();
      vi.advanceTimersByTime(2500);
      load({ status: 'Closed' });
      expect(stamp()?.getAttribute('data-end')).toBe('nosale');
      expect(stamp()?.classList.contains('in')).toBe(true);
    });
  });
});

describe('AuctionDetail without a session', () => {
  let fixture: ComponentFixture<AuctionDetail>;
  let http: HttpTestingController;

  beforeEach(async () => {
    vi.useFakeTimers();
    installStorageStub();
    await TestBed.configureTestingModule({
      imports: [AuctionDetail],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ProfileDirectory, useValue: { ensure: vi.fn(), label: shortId } },
        { provide: PushClient, useValue: pushStub() },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'abc' }) } },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuctionDetail);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    vi.useRealTimers();
  });

  it('shows every bidder as a plain label with no chip and no link', () => {
    http.expectOne(URL).flush(auction({}));
    http.expectOne(BIDS_URL).flush([bid({}), bid({ bidderUserId: MY_ID, amount: 180 })]);
    fixture.detectChanges();
    const labels = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'tr:has(> td) > td:first-child',
    );
    expect(labels).toHaveLength(2);
    labels.forEach((cell) => {
      expect(cell.querySelector(':scope > span')).not.toBeNull();
      expect(cell.querySelector('span.you')).toBeNull();
    });
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('td a')).toHaveLength(0);
  });
});
