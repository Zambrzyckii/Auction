import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AuctionBackdrop, backdropDeps, HOLD_MS } from './backdrop';
import type { BackdropAuction, BackdropBid, Mood } from './mood';

const ME = 'me';
const ALICE = 'alice';

function auction(over: Partial<BackdropAuction> = {}): BackdropAuction {
  return {
    publicAuctionId: 'a1',
    sellerUserId: 'seller',
    currentWinningUserId: null,
    status: 'Active',
    currentPrice: 1000,
    endsOn: new Date(Date.now() + 47_500).toISOString(),
    itemName: 'Rusty Sword',
    itemRarity: 'Common',
    ...over,
  };
}

function bid(who: string, amount: number): BackdropBid {
  return { bidderUserId: who, amount, placedOn: '2026-11-28T10:00:00Z' };
}

const LEAD = { auction: { currentWinningUserId: ME, currentPrice: 1300 }, bids: [bid(ME, 1300)] };
const OTHER_ON_TOP = [bid(ALICE, 1350), bid(ME, 1300)];

@Component({
  imports: [AuctionBackdrop],
  template:
    '<app-auction-backdrop [auction]="auction()" [bids]="bids()" [me]="me()" [labelOf]="labelOf" />',
})
class Host {
  readonly auction = signal<BackdropAuction>(auction());
  readonly bids = signal<readonly BackdropBid[] | null>(null);
  readonly me = signal<string | null>(ME);
  readonly labelOf = (b: BackdropBid) => (b.bidderUserId === ME ? 'You' : b.bidderUserId);
}

describe('AuctionBackdrop', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function backdrop(): AuctionBackdrop {
    return fixture.debugElement.query(By.directive(AuctionBackdrop)).componentInstance;
  }

  function el(): HTMLElement {
    return fixture.nativeElement.querySelector('app-auction-backdrop');
  }

  function mood(): string | null {
    return el().getAttribute('data-mood');
  }

  function show(a: Partial<BackdropAuction>, bids: readonly BackdropBid[]): void {
    host.auction.set(auction(a));
    host.bids.set(bids);
    fixture.detectChanges();
  }

  function showLead(): void {
    show(LEAD.auction, LEAD.bids);
  }

  it('renders a left and a right pane with a canvas each, hidden from assistive tech', () => {
    fixture.detectChanges();
    expect(el().getAttribute('aria-hidden')).toBe('true');
    expect(el().querySelectorAll(':scope > div.bd-pane > canvas').length).toBe(2);
    expect(el().querySelector('div.bd-pane[data-side=left] > canvas')).not.toBeNull();
    expect(el().querySelector('div.bd-pane[data-side=right] > canvas')).not.toBeNull();
  });

  it('shows no mood and no feed until the bids are known', () => {
    fixture.detectChanges();
    expect(el().hasAttribute('data-mood')).toBe(false);
    expect(backdrop().feed()).toBeNull();
  });

  it.each<[Mood, Partial<BackdropAuction>, readonly BackdropBid[]]>([
    ['idle', { status: 'Pending' }, []],
    ['lead', LEAD.auction, LEAD.bids],
    ['outbid', { currentWinningUserId: ALICE, currentPrice: 1350 }, OTHER_ON_TOP],
    ['won', { status: 'Closed', ...LEAD.auction }, LEAD.bids],
    ['lost', { status: 'Closed', currentWinningUserId: ALICE, currentPrice: 1350 }, OTHER_ON_TOP],
    [
      'ended',
      { status: 'Closed', currentWinningUserId: ALICE, currentPrice: 1350 },
      [OTHER_ON_TOP[0]],
    ],
  ])('shows the %s mood for an agreeing pair', (expected, a, bids) => {
    show(a, bids);
    expect(mood()).toBe(expected);
    expect(backdrop().feed()?.mood).toBe(expected);
    expect(backdrop().feed()?.id).toBe('a1');
  });

  it('keeps the lead while the auction read is ahead of the bids, then follows the bids', () => {
    showLead();
    show({ currentWinningUserId: ALICE, currentPrice: 1350 }, LEAD.bids);
    expect(mood()).toBe('lead');
    host.bids.set(OTHER_ON_TOP);
    fixture.detectChanges();
    expect(mood()).toBe('outbid');
  });

  it('keeps the lead while the bids read is ahead of the auction, then follows the auction', () => {
    showLead();
    host.bids.set(OTHER_ON_TOP);
    fixture.detectChanges();
    expect(mood()).toBe('lead');
    expect(backdrop().feed()?.info.bids).toBe(1);
    host.auction.set(auction({ currentWinningUserId: ALICE, currentPrice: 1350 }));
    fixture.detectChanges();
    expect(mood()).toBe('outbid');
  });

  it('feeds a pair that keeps disagreeing after 3000 ms and not before', () => {
    showLead();
    show({ currentWinningUserId: ALICE, currentPrice: 1350 }, LEAD.bids);
    vi.advanceTimersByTime(HOLD_MS - 1);
    fixture.detectChanges();
    expect(mood()).toBe('lead');
    expect(backdrop().feed()?.info.price).toBe(1300);
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(mood()).toBe('outbid');
    expect(backdrop().feed()?.info.price).toBe(1350);
  });

  it('does not restart the hold when another disagreeing read arrives', () => {
    showLead();
    show({ currentWinningUserId: ALICE, currentPrice: 1350 }, LEAD.bids);
    vi.advanceTimersByTime(2000);
    show({ currentWinningUserId: ALICE, currentPrice: 1400 }, LEAD.bids);
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(backdrop().feed()?.info.price).toBe(1400);
  });

  it('drops the hold when the pair agrees again', () => {
    showLead();
    show({ currentWinningUserId: ALICE, currentPrice: 1350 }, LEAD.bids);
    host.bids.set(OTHER_ON_TOP);
    fixture.detectChanges();
    expect(vi.getTimerCount()).toBe(1);
  });

  it('counts the time left down with the shared clock', () => {
    showLead();
    expect(backdrop().feed()?.info.left).toBe(47.5);
    vi.advanceTimersByTime(1000);
    expect(backdrop().feed()?.info.left).toBe(46.5);
  });

  it('labels the board rows with the labelOf input', () => {
    show({ currentWinningUserId: ALICE, currentPrice: 1350 }, OTHER_ON_TOP);
    expect(
      backdrop()
        .feed()
        ?.info.list.map((r) => r.who),
    ).toEqual([ALICE, 'You']);
  });

  it('never opens a 2d context where the scene cannot run', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    showLead();
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(getContext).not.toHaveBeenCalled();
    getContext.mockRestore();
  });

  it('survives input changes of every kind', () => {
    expect(() => {
      showLead();
      host.me.set(null);
      fixture.detectChanges();
      show({ publicAuctionId: 'a2', status: 'Cancelled' }, []);
      host.me.set(ALICE);
      show({ status: 'Pending', itemName: null }, []);
      host.bids.set(null);
      fixture.detectChanges();
    }).not.toThrow();
  });

  it('leaves no timer behind once destroyed', () => {
    showLead();
    show({ currentWinningUserId: ALICE, currentPrice: 1350 }, LEAD.bids);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('backdropDeps', () => {
  afterAll(() => vi.resetModules());

  it('refuses to run without a ResizeObserver', () => {
    expect(backdropDeps().canRun(document.createElement('canvas'))).toBe(false);
  });

  it('loads the engine and the scene into a factory', async () => {
    vi.resetModules();
    const factory = await backdropDeps().loadScene();
    expect(typeof factory).toBe('function');
  });
});
