import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { pushStub, PushStub } from '../../../testing/push-stub';
import { installStorageStub } from '../../../testing/storage-stub';
import { tokenWithClaims } from '../../../testing/token-fixture';
import {
  ActiveBlackjackHand,
  BlackjackHand,
  BlackjackHandHistory,
  Casino as CasinoDto,
} from '../../core/api/models';
import { TokenStorage } from '../../core/auth/token-storage';
import { PushClient } from '../../core/push/push-client';
import { BlackjackScene } from '../../pixel/casino/blackjack-scene';
import type { TableHand } from '../../pixel/casino/blackjack-watch';
import { Blackjack } from './blackjack';
import { RESULT_HOLD_MS } from './casino-rules';

const MY_ID = '26a451d4-dd74-4a58-859f-636aca258443';
const CASINO_URL = '/api/casino';
const HANDS_URL = '/api/casino/blackjack/hands';
const LIMITS = { minBet: 5, maxBet: 2000 };

function casino(overrides: Partial<CasinoDto>): CasinoDto {
  return {
    balance: 100,
    lifetimeBought: 100,
    lifetimeCashedOut: 0,
    latestPurchase: null,
    activeBlackjackHand: null,
    roulette: { minBet: 1, maxBet: 1000, maxBetsPerSpin: 20 },
    blackjack: LIMITS,
    ...overrides,
  };
}

function handDto(overrides: Partial<BlackjackHand>): BlackjackHand {
  return {
    publicHandId: 'hand-1',
    status: 'InProgress',
    stake: 10,
    doubled: false,
    playerCards: [0, 14],
    playerTotal: 13,
    playerIsSoft: true,
    visibleDealerCards: [5],
    dealerTotal: null,
    outcome: null,
    payout: null,
    autoStood: false,
    balance: 90,
    startedOn: '2026-11-14T10:00:00Z',
    autoStandOn: inMs(300_000),
    completedOn: null,
    ...overrides,
  };
}

function activeDto(overrides: Partial<ActiveBlackjackHand>): ActiveBlackjackHand {
  return {
    publicHandId: 'hand-1',
    stake: 10,
    doubled: false,
    playerCards: [0, 14],
    playerTotal: 13,
    playerIsSoft: true,
    visibleDealerCards: [5],
    startedOn: '2026-11-14T10:00:00Z',
    lastActionOn: '2026-11-14T10:00:00Z',
    autoStandOn: inMs(300_000),
    ...overrides,
  };
}

function inMs(offset: number): string {
  return new Date(Date.now() + offset).toISOString();
}

function historyDto(overrides: Partial<BlackjackHandHistory>): BlackjackHandHistory {
  return {
    publicHandId: 'hand-0',
    stake: 10,
    doubled: false,
    outcome: 'Win',
    payout: 20,
    playerCards: [0, 14, 8],
    dealerCards: [5, 18, 31],
    playerTotal: 20,
    dealerTotal: 19,
    autoStood: false,
    startedOn: '2026-11-14T09:00:00Z',
    completedOn: '2026-11-14T09:01:00Z',
    ...overrides,
  };
}

describe('Blackjack', () => {
  let fixture: ComponentFixture<Blackjack>;
  let http: HttpTestingController;
  let push: PushStub;

  beforeEach(async () => {
    vi.useFakeTimers();
    push = pushStub();
    installStorageStub();
    new TokenStorage().set(
      tokenWithClaims({ nameid: MY_ID, exp: Math.floor(Date.now() / 1000) + 600 }),
    );
    await TestBed.configureTestingModule({
      imports: [Blackjack],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PushClient, useValue: push },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Blackjack);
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

  function flushAll(state: CasinoDto, history: BlackjackHandHistory[] = []): void {
    http.expectOne(CASINO_URL).flush(state);
    http.expectOne({ method: 'GET', url: HANDS_URL }).flush(history);
    fixture.detectChanges();
  }

  function dealWith(dto: BlackjackHand): void {
    const input = el().querySelector('.deal-form input') as HTMLInputElement;
    input.value = '10';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (el().querySelector('button.deal') as HTMLButtonElement).click();
    const post = http.expectOne({ method: 'POST', url: HANDS_URL });
    expect(post.request.body).toEqual({ stake: 10 });
    post.flush(dto, { status: 201, statusText: 'Created' });
    fixture.detectChanges();
  }

  it('tells a player without chips to buy them first', () => {
    flushAll(casino({ balance: 0, lifetimeBought: 0 }));
    expect(el().textContent).toContain('Buy chips first');
    expect(el().querySelector('.buy-first a.chip-link[href="/casino"]')).not.toBeNull();
    expect(el().querySelector('.deal-form')).toBeNull();
  });

  it('deals a hand and hides the dealer hole card', () => {
    flushAll(casino({}));
    dealWith(handDto({}));

    expect(el().querySelectorAll('.player .card').length).toBe(2);
    expect(el().querySelectorAll('.dealer .card').length).toBe(2);
    expect(el().querySelector('.hidden-card')?.textContent).toBe('??');
    expect(el().querySelector('.player-total')?.textContent).toContain('13 soft');
    expect(el().querySelector('button.hit')).not.toBeNull();
    expect(el().querySelector('button.stand')).not.toBeNull();
    expect(el().querySelector('button.double')).not.toBeNull();
    expect(el().textContent).toContain('Chip balance: 90');
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
  });

  it('marks the cards, the outcome and the history rows for the lazy casino skin', () => {
    flushAll(casino({}), [
      historyDto({ publicHandId: 'h-1', outcome: 'Lose', payout: 0 }),
      historyDto({ publicHandId: 'h-2', outcome: 'Push', autoStood: true }),
    ]);
    dealWith(
      handDto({
        status: 'Completed',
        playerCards: [0, 22],
        visibleDealerCards: [5, 18],
        outcome: 'Win',
        payout: 20,
        balance: 110,
        completedOn: '2026-11-14T10:00:01Z',
      }),
    );
    expect(el().querySelector('.chip-balance .chip-count')?.textContent).toBe('110');
    expect(el().querySelector('.player .seat')?.textContent).toBe('You:');
    const suits = Array.from(el().querySelectorAll('.player .card')).map((card) =>
      card.getAttribute('data-suit'),
    );
    expect(suits).toEqual(['♣', '♦']);
    expect(el().querySelector('.outcome')?.getAttribute('data-outcome')).toBe('Win');
    http.expectOne(CASINO_URL).flush(casino({ balance: 110 }));
    http
      .expectOne({ method: 'GET', url: HANDS_URL })
      .flush([
        historyDto({ publicHandId: 'h-1', outcome: 'Lose', payout: 0 }),
        historyDto({ publicHandId: 'h-2', outcome: 'Push', autoStood: true }),
      ]);
    fixture.detectChanges();
    const rows = el().querySelectorAll('table.history tr:has(> td)');
    expect(rows[0].getAttribute('data-outcome')).toBe('Lose');
    expect(rows[1].getAttribute('data-outcome')).toBe('Push');
    expect(rows[1].querySelector('td.log-outcome')?.textContent).toBe('Push (auto-stood)');
    expect(rows[0].querySelector('td.log-payout')?.textContent).toBe('0');
  });

  it('enables the double on the first two cards and disables it after a hit', () => {
    flushAll(casino({}));
    dealWith(handDto({ stake: 10 }));
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();
    expect((el().querySelector('button.double') as HTMLButtonElement).disabled).toBe(false);

    (el().querySelector('button.hit') as HTMLButtonElement).click();
    http
      .expectOne({ method: 'POST', url: `${HANDS_URL}/hand-1/actions` })
      .flush(handDto({ playerCards: [0, 14, 2], playerTotal: 16 }));
    fixture.detectChanges();
    expect((el().querySelector('button.double') as HTMLButtonElement).disabled).toBe(true);
    http
      .expectOne(CASINO_URL)
      .flush(casino({ balance: 90, activeBlackjackHand: activeDto({ playerCards: [0, 14, 2] }) }));
  });

  it('shows a natural as completed at once', () => {
    flushAll(casino({}));
    dealWith(
      handDto({
        status: 'Completed',
        playerCards: [0, 22],
        playerTotal: 21,
        visibleDealerCards: [5, 18],
        dealerTotal: 15,
        outcome: 'Blackjack',
        payout: 25,
        completedOn: '2026-11-14T10:00:01Z',
      }),
    );

    expect(el().querySelector('.outcome')?.textContent).toContain('Blackjack, payout 25');
    expect(el().querySelector('.hidden-card')).toBeNull();
    expect(el().querySelector('button.new-hand')).not.toBeNull();
    http.expectOne(CASINO_URL).flush(casino({ balance: 115 }));
    http.expectOne({ method: 'GET', url: HANDS_URL }).flush([historyDto({})]);
    fixture.detectChanges();
    (el().querySelector('button.new-hand') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el().querySelector('.deal-form')).not.toBeNull();
  });

  it('stands and reveals the dealer with the outcome', () => {
    flushAll(casino({}));
    dealWith(handDto({}));
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));

    (el().querySelector('button.stand') as HTMLButtonElement).click();
    const post = http.expectOne({ method: 'POST', url: `${HANDS_URL}/hand-1/actions` });
    expect(post.request.body).toEqual({ action: 'Stand' });
    post.flush(
      handDto({
        status: 'Completed',
        visibleDealerCards: [5, 18, 31],
        dealerTotal: 19,
        outcome: 'Lose',
        payout: 0,
        balance: 90,
        completedOn: '2026-11-14T10:01:00Z',
      }),
    );
    fixture.detectChanges();

    expect(el().querySelectorAll('.dealer .card').length).toBe(3);
    expect(el().querySelector('.hidden-card')).toBeNull();
    expect(el().querySelector('.dealer-total')?.textContent).toContain('19');
    expect(el().querySelector('.outcome')?.textContent).toContain('Lose');
    http.expectOne(CASINO_URL).flush(casino({ balance: 90 }));
    http.expectOne({ method: 'GET', url: HANDS_URL }).flush([historyDto({})]);
  });

  it('shows the server text when an action is refused', () => {
    flushAll(casino({ balance: 5 }));
    const input = el().querySelector('.deal-form input') as HTMLInputElement;
    input.value = '5';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (el().querySelector('button.deal') as HTMLButtonElement).click();
    http
      .expectOne({ method: 'POST', url: HANDS_URL })
      .flush({ error: 'Not enough chips on account' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(el().querySelector('.table-notice')?.textContent).toContain(
      'Not enough chips on account',
    );
    http.expectOne(CASINO_URL).flush(casino({ balance: 5 }));
    fixture.detectChanges();
    expect((el().querySelector('button.deal') as HTMLButtonElement).disabled).toBe(false);
  });

  it('resumes the active hand after a reload', () => {
    flushAll(casino({ activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();
    expect(el().querySelector('.deal-form')).toBeNull();
    expect(el().querySelectorAll('.player .card').length).toBe(2);
    expect(el().querySelector('.hidden-card')).not.toBeNull();
    expect(el().querySelector('button.stand')).not.toBeNull();
  });

  it('swaps a vanished hand for its auto-stood history entry', () => {
    flushAll(casino({}));
    dealWith(handDto({}));
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();

    vi.advanceTimersByTime(5000);
    http.expectOne(CASINO_URL).flush(casino({ balance: 110 }));
    fixture.detectChanges();
    http
      .expectOne({ method: 'GET', url: HANDS_URL })
      .flush([historyDto({ publicHandId: 'hand-1', outcome: 'Lose', payout: 0, autoStood: true })]);
    fixture.detectChanges();

    expect(el().querySelector('.auto-stood')).not.toBeNull();
    expect(el().querySelector('.outcome')?.textContent).toContain('Lose');
    expect(el().querySelector('button.new-hand')).not.toBeNull();
  });

  it('counts down to the auto-stand deadline sent with the deal', () => {
    flushAll(casino({}));
    dealWith(handDto({ autoStandOn: inMs(120_000) }));
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();
    expect(el().querySelector('.auto-stand')?.textContent).toContain('Auto-stand in 2 min 0 s');

    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(el().querySelector('.auto-stand')?.textContent).toContain('1 min 58 s');
  });

  it('counts down to the server deadline after a reload', () => {
    flushAll(casino({ activeBlackjackHand: activeDto({ autoStandOn: inMs(90_000) }) }));
    fixture.detectChanges();
    expect(el().querySelector('.auto-stand')?.textContent).toContain('Auto-stand in 1 min 30 s');
  });

  it('moves the deadline to the one sent after an action', () => {
    flushAll(casino({}));
    dealWith(handDto({}));
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();

    (el().querySelector('button.hit') as HTMLButtonElement).click();
    http
      .expectOne({ method: 'POST', url: `${HANDS_URL}/hand-1/actions` })
      .flush(handDto({ playerCards: [0, 14, 2], playerTotal: 16, autoStandOn: inMs(240_000) }));
    fixture.detectChanges();
    expect(el().querySelector('.auto-stand')?.textContent).toContain('Auto-stand in 4 min 0 s');
    http
      .expectOne(CASINO_URL)
      .flush(casino({ balance: 90, activeBlackjackHand: activeDto({ playerCards: [0, 14, 2] }) }));
  });

  it('lists the finished hands', () => {
    flushAll(casino({}), [
      historyDto({}),
      historyDto({ publicHandId: 'hand-9', outcome: 'Lose', payout: 0, autoStood: true }),
    ]);
    const rows = el().querySelectorAll('table.history tr');
    expect(rows.length).toBe(3);
    expect(rows[1].textContent).toContain('Win');
    expect(rows[2].textContent).toContain('Lose (auto-stood)');
  });

  it('refreshes the casino on CasinoChanged', () => {
    flushAll(casino({}));
    push.emit('CasinoChanged');
    http.expectOne(CASINO_URL).flush(casino({ balance: 555 }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 555');
  });

  it('renders the blackjack scene under the back link', () => {
    flushAll(casino({}));
    expect(el().querySelector(':scope > app-blackjack-scene')).not.toBeNull();
  });

  it('marks the balance paragraph as chip-balance and keeps its text', () => {
    flushAll(casino({ balance: 1234 }));
    const balance = el().querySelector('p.chip-balance');
    expect(balance?.textContent?.trim()).toBe('Chip balance: 1,234');
  });
});

@Component({ selector: 'app-blackjack-scene', template: '' })
class StagingBlackjackScene {
  readonly hand = input<TableHand | null>(null);
  readonly chips = input<number | null>(null);
  readonly settled = output<unknown>();
}

describe('Blackjack with a staging scene', () => {
  let fixture: ComponentFixture<Blackjack>;
  let http: HttpTestingController;
  let push: PushStub;

  beforeEach(async () => {
    vi.useFakeTimers();
    push = pushStub();
    installStorageStub();
    new TokenStorage().set(
      tokenWithClaims({ nameid: MY_ID, exp: Math.floor(Date.now() / 1000) + 600 }),
    );
    await TestBed.configureTestingModule({
      imports: [Blackjack],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PushClient, useValue: push },
      ],
    })
      .overrideComponent(Blackjack, {
        remove: { imports: [BlackjackScene] },
        add: { imports: [StagingBlackjackScene] },
      })
      .compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Blackjack);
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

  function stub(): StagingBlackjackScene {
    return fixture.debugElement.query(By.directive(StagingBlackjackScene)).componentInstance;
  }

  function settle(): void {
    stub().settled.emit(stub().hand());
    fixture.detectChanges();
  }

  function button(selector: string): HTMLButtonElement | null {
    return el().querySelector(selector);
  }

  function flushAll(state: CasinoDto, history: BlackjackHandHistory[] = []): void {
    http.expectOne(CASINO_URL).flush(state);
    http.expectOne({ method: 'GET', url: HANDS_URL }).flush(history);
    fixture.detectChanges();
  }

  function dealWith(dto: BlackjackHand): void {
    const field = el().querySelector('.deal-form input') as HTMLInputElement;
    field.value = '10';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (el().querySelector('button.deal') as HTMLButtonElement).click();
    http.expectOne({ method: 'POST', url: HANDS_URL }).flush(dto, {
      status: 201,
      statusText: 'Created',
    });
    fixture.detectChanges();
  }

  function sendDeal(): void {
    flushAll(casino({}));
    const field = el().querySelector('.deal-form input') as HTMLInputElement;
    field.value = '10';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (el().querySelector('button.deal') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function answerDeal(): void {
    http.expectOne({ method: 'POST', url: HANDS_URL }).flush(handDto({}), {
      status: 201,
      statusText: 'Created',
    });
    fixture.detectChanges();
  }

  function dealAndSettle(): void {
    flushAll(casino({}));
    dealWith(handDto({}));
    settle();
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();
  }

  function standAndLose(): void {
    (el().querySelector('button.stand') as HTMLButtonElement).click();
    http.expectOne({ method: 'POST', url: `${HANDS_URL}/hand-1/actions` }).flush(
      handDto({
        status: 'Completed',
        visibleDealerCards: [5, 18, 31],
        dealerTotal: 19,
        outcome: 'Lose',
        payout: 0,
        balance: 90,
        completedOn: '2026-11-14T10:01:00Z',
      }),
    );
    fixture.detectChanges();
  }

  function flushStandRefreshes(): void {
    http.expectOne(CASINO_URL).flush(casino({ balance: 90 }));
    http.expectOne({ method: 'GET', url: HANDS_URL }).flush([historyDto({})]);
    fixture.detectChanges();
  }

  function drainPolls(): void {
    http
      .match(CASINO_URL)
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush(casino({ balance: 90 })));
    http
      .match({ method: 'GET', url: HANDS_URL })
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush([]));
  }

  it('keeps the balance when a poll lands before the deal answers', () => {
    sendDeal();
    push.emit('CasinoChanged');
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 100');
    expect(el().querySelector('.deal-form')).not.toBeNull();

    answerDeal();
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 100');
    expect(el().querySelector('.deal-form')).not.toBeNull();

    settle();
    expect(el().textContent).toContain('Chip balance: 90');
    expect(button('button.stand')).not.toBeNull();
  });

  it('counts the hold cap from the answer, not from the request', () => {
    sendDeal();
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    http.match(CASINO_URL).forEach((r) => r.flush(casino({})));
    http.match({ method: 'GET', url: HANDS_URL }).forEach((r) => r.flush([]));
    answerDeal();
    http.expectOne(CASINO_URL).flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) }));
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 100');
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 90');
    http
      .match(CASINO_URL)
      .forEach((r) => r.flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) })));
    http
      .match({ method: 'GET', url: HANDS_URL })
      .filter((r) => !r.cancelled)
      .forEach((r) => r.flush([]));
  });

  it('releases the hold when the request fails', () => {
    sendDeal();
    http
      .expectOne({ method: 'POST', url: HANDS_URL })
      .flush({ error: 'Not enough chips on account' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(button('button.deal')!.disabled).toBe(false);

    http.expectOne(CASINO_URL).flush(casino({ balance: 60 }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 60');
  });

  it('keeps Hit, Stand and Double until the scene settles a stand', () => {
    dealAndSettle();
    standAndLose();
    for (const selector of ['button.hit', 'button.stand', 'button.double']) {
      expect(button(selector)).not.toBeNull();
      expect(button(selector)!.disabled).toBe(true);
    }
    expect(el().querySelector('.outcome')).toBeNull();
    expect(button('button.new-hand')).toBeNull();
    expect(el().querySelector('.hidden-card')).not.toBeNull();

    flushStandRefreshes();
    expect(el().querySelector('.outcome')).toBeNull();
    expect(button('button.stand')).not.toBeNull();

    settle();
    expect(el().querySelector('.outcome')?.textContent).toContain('Lose');
    expect(button('button.new-hand')).not.toBeNull();
    expect(button('button.stand')).toBeNull();
  });

  it('keeps the deal form until the scene settles a natural', () => {
    flushAll(casino({}));
    dealWith(
      handDto({
        status: 'Completed',
        playerCards: [0, 22],
        playerTotal: 21,
        visibleDealerCards: [5, 18],
        dealerTotal: 15,
        outcome: 'Blackjack',
        payout: 25,
        completedOn: '2026-11-14T10:00:01Z',
      }),
    );
    expect(el().querySelector('.deal-form')).not.toBeNull();
    expect(button('button.deal')!.disabled).toBe(true);
    expect(el().querySelector('.outcome')).toBeNull();
    expect(el().textContent).toContain('Chip balance: 100');

    http.expectOne(CASINO_URL).flush(casino({ balance: 115 }));
    http.expectOne({ method: 'GET', url: HANDS_URL }).flush([historyDto({})]);
    fixture.detectChanges();

    settle();
    expect(el().querySelector('.outcome')?.textContent).toContain('Blackjack, payout 25');
    expect(el().textContent).toContain('Chip balance: 115');
  });

  it('keeps a vanished hand until its history entry settles', () => {
    dealAndSettle();
    vi.advanceTimersByTime(5000);
    http.expectOne(CASINO_URL).flush(casino({ balance: 110 }));
    fixture.detectChanges();
    expect(button('button.stand')).not.toBeNull();
    expect(button('button.stand')!.disabled).toBe(true);
    expect(el().querySelector('.deal-form')).toBeNull();
    expect(el().textContent).toContain('Chip balance: 90');

    stub().settled.emit(null);
    fixture.detectChanges();
    expect(button('button.stand')).not.toBeNull();
    expect(el().querySelector('.deal-form')).toBeNull();

    http
      .expectOne({ method: 'GET', url: HANDS_URL })
      .flush([historyDto({ publicHandId: 'hand-1', outcome: 'Lose', payout: 0, autoStood: true })]);
    fixture.detectChanges();
    expect(button('button.stand')).not.toBeNull();
    expect(el().querySelector('.outcome')).toBeNull();

    settle();
    expect(el().querySelector('.auto-stood')).not.toBeNull();
    expect(el().querySelector('.outcome')?.textContent).toContain('Lose');
    expect(el().textContent).toContain('Chip balance: 110');
  });

  it('shows the result after RESULT_HOLD_MS without a settle', () => {
    dealAndSettle();
    standAndLose();
    flushStandRefreshes();
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    fixture.detectChanges();
    expect(el().querySelector('.outcome')).toBeNull();
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(el().querySelector('.outcome')).not.toBeNull();
    drainPolls();
  });

  it('ignores a settle for an older hand', () => {
    dealAndSettle();
    const dealt = stub().hand();
    standAndLose();
    stub().settled.emit(dealt);
    fixture.detectChanges();
    expect(el().querySelector('.outcome')).toBeNull();
    flushStandRefreshes();
  });

  it('holds the history until the scene settles a stand', () => {
    dealAndSettle();
    standAndLose();
    flushStandRefreshes();
    expect(el().textContent).toContain('No hands yet.');
    expect(el().querySelector('table.history')).toBeNull();

    settle();
    expect(el().textContent).not.toContain('No hands yet.');
    expect(el().querySelectorAll('table.history tr:has(> td)').length).toBe(1);
  });

  it('shows the new history when the hold timer releases', () => {
    dealAndSettle();
    standAndLose();
    flushStandRefreshes();
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    fixture.detectChanges();
    expect(el().querySelector('table.history')).toBeNull();
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(el().querySelectorAll('table.history tr:has(> td)').length).toBe(1);
    drainPolls();
  });

  it('keeps an auto-stood hand out of the history until its reveal ends', () => {
    dealAndSettle();
    const lost = historyDto({
      publicHandId: 'hand-1',
      outcome: 'Lose',
      payout: 0,
      autoStood: true,
    });
    const historyRows = (): number => el().querySelectorAll('table.history tr:has(> td)').length;

    vi.advanceTimersByTime(10_000);
    http
      .match(CASINO_URL)
      .forEach((r) => r.flush(casino({ balance: 90, activeBlackjackHand: activeDto({}) })));
    http.match({ method: 'GET', url: HANDS_URL }).forEach((r) => r.flush([lost]));
    fixture.detectChanges();
    expect(historyRows()).toBe(0);
    expect(button('button.stand')).not.toBeNull();

    vi.advanceTimersByTime(5000);
    http.match(CASINO_URL).forEach((r) => r.flush(casino({ balance: 110 })));
    fixture.detectChanges();
    stub().settled.emit(null);
    http.match({ method: 'GET', url: HANDS_URL }).forEach((r) => r.flush([lost]));
    fixture.detectChanges();
    expect(historyRows()).toBe(0);
    expect(el().querySelector('.outcome')).toBeNull();

    settle();
    expect(historyRows()).toBe(1);
    expect(el().querySelector('.outcome')?.textContent).toContain('Lose');
    drainPolls();
  });

  it('keeps the hold while a stand is slower than RESULT_HOLD_MS', () => {
    dealAndSettle();
    (el().querySelector('button.stand') as HTMLButtonElement).click();
    vi.advanceTimersByTime(RESULT_HOLD_MS + 500);
    http.match(CASINO_URL).forEach((r) => r.flush(casino({ balance: 140 })));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 90');
    expect(el().querySelector('.outcome')).toBeNull();

    http.expectOne({ method: 'POST', url: `${HANDS_URL}/hand-1/actions` }).flush(
      handDto({
        status: 'Completed',
        visibleDealerCards: [5, 18, 31],
        dealerTotal: 19,
        outcome: 'Lose',
        payout: 0,
        balance: 90,
        completedOn: '2026-11-14T10:01:00Z',
      }),
    );
    fixture.detectChanges();
    expect(el().querySelector('.outcome')).toBeNull();
    settle();
    expect(el().querySelector('.outcome')?.textContent).toContain('Lose');
    drainPolls();
  });
});
