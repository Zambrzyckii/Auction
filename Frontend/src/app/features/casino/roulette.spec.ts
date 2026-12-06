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
  Casino as CasinoDto,
  RouletteBet,
  RouletteSpin,
  RouletteSpinResult,
} from '../../core/api/models';
import { TokenStorage } from '../../core/auth/token-storage';
import { PushClient } from '../../core/push/push-client';
import { RouletteScene } from '../../pixel/casino/roulette-scene';
import type { FeltBet, ToteSpin } from '../../pixel/casino/roulette-watch';
import { PENDING_HOLD_CAP_MS, RESULT_HOLD_MS } from './casino-rules';
import { Roulette } from './roulette';

const MY_ID = '26a451d4-dd74-4a58-859f-636aca258443';
const CASINO_URL = '/api/casino';
const SPINS_URL = '/api/casino/roulette/spins';
const LIMITS = { minBet: 1, maxBet: 1000, maxBetsPerSpin: 20 };
const SELECTION = 'Bet selection does not match its type';

function casino(overrides: Partial<CasinoDto>): CasinoDto {
  return {
    balance: 100,
    lifetimeBought: 100,
    lifetimeCashedOut: 0,
    latestPurchase: null,
    activeBlackjackHand: null,
    roulette: LIMITS,
    blackjack: { minBet: 5, maxBet: 2000 },
    ...overrides,
  };
}

function bet(overrides: Partial<RouletteBet>): RouletteBet {
  return { type: 'Red', selection: null, stake: 10, ...overrides };
}

function spin(overrides: Partial<RouletteSpin>): RouletteSpin {
  return {
    publicSpinId: 'spin-1',
    pocket: 17,
    color: 'Black',
    totalStake: 15,
    totalPayout: 180,
    placedOn: '2026-11-13T10:00:00Z',
    bets: [
      { type: 'Red', selection: null, stake: 10, payout: 0 },
      { type: 'Straight', selection: 17, stake: 5, payout: 180 },
    ],
    ...overrides,
  };
}

describe('Roulette', () => {
  let fixture: ComponentFixture<Roulette>;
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
      imports: [Roulette],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PushClient, useValue: push },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Roulette);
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

  function flushAll(state: CasinoDto, history: RouletteSpin[] = []): void {
    http.expectOne(CASINO_URL).flush(state);
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush(history);
    fixture.detectChanges();
  }

  function fill(selector: string, value: string): void {
    const control = el().querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    control.value = value;
    control.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function addBet(type: string, stake: string, selection?: string): void {
    fill('.bet-form select', type);
    if (selection !== undefined) {
      fill('.bet-form input.selection', selection);
    }
    fill('.bet-form input.stake', stake);
    (el().querySelector('button.add-bet') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function spinButton(): HTMLButtonElement {
    return el().querySelector('button.spin') as HTMLButtonElement;
  }

  it('tells a player without chips to buy them first', () => {
    flushAll(casino({ balance: 0, lifetimeBought: 0 }));
    expect(el().textContent).toContain('Buy chips first');
    expect(el().querySelector('.buy-first a.chip-link[href="/casino"]')).not.toBeNull();
    expect(spinButton()).toBeNull();
  });

  it('spins the listed bets and shows the pocket, the payouts and the net', () => {
    flushAll(casino({}));
    addBet('Red', '10');
    addBet('Straight', '5', '17');
    expect(el().querySelectorAll('table.bets tr').length).toBe(3);
    spinButton().click();

    const post = http.expectOne({ method: 'POST', url: SPINS_URL });
    expect(post.request.body).toEqual({
      bets: [
        { type: 'Red', selection: null, stake: 10 },
        { type: 'Straight', selection: 17, stake: 5 },
      ],
    });
    const result: RouletteSpinResult = { ...spin({}), balance: 265 };
    post.flush(result);
    fixture.detectChanges();
    const lastSpin = el().querySelector('.last-spin')?.textContent ?? '';
    expect(el().querySelector('.last-spin .pocket')?.textContent).toContain('17');
    expect(lastSpin).toContain('Black');
    expect(lastSpin).toContain('180');
    expect(el().querySelector('.last-spin .net')?.textContent).toContain('165');
    expect(el().textContent).toContain('Chip balance: 265');

    http.expectOne(CASINO_URL).flush(casino({ balance: 265 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([spin({})]);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 265');
  });

  it('marks the last spin and the history rows for the lazy casino skin', () => {
    flushAll(casino({}), [
      spin({ publicSpinId: 'a', color: 'Red', totalStake: 10, totalPayout: 0 }),
      spin({ publicSpinId: 'b', color: 'Green', totalStake: 10, totalPayout: 40 }),
    ]);
    addBet('Red', '10');
    spinButton().click();
    http.expectOne({ method: 'POST', url: SPINS_URL }).flush({ ...spin({}), balance: 265 });
    fixture.detectChanges();
    expect(el().querySelector('.chip-balance .chip-count')?.textContent).toBe('265');
    expect(el().querySelector('.last-spin .pocket')?.getAttribute('data-color')).toBe('Black');
    expect(el().querySelector('.last-spin .net')?.classList.contains('won')).toBe(true);
    expect(el().querySelector('.last-spin .net')?.classList.contains('lost')).toBe(false);
    const betRows = el().querySelectorAll('.last-spin tr:has(> td)');
    expect(betRows[0].classList.contains('won')).toBe(false);
    expect(betRows[1].classList.contains('won')).toBe(true);
    const rows = el().querySelectorAll('table.history tr:has(> td)');
    expect(rows[0].getAttribute('data-color')).toBe('Red');
    expect(rows[0].classList.contains('won')).toBe(false);
    expect(rows[1].getAttribute('data-color')).toBe('Green');
    expect(rows[1].classList.contains('won')).toBe(true);
    expect(rows[1].querySelector('td.spin-pocket')?.textContent).toBe('17');
    http.expectOne(CASINO_URL).flush(casino({ balance: 265 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([]);
  });

  it('marks the bet rows and the total stake for the lazy casino skin', () => {
    flushAll(casino({}));
    addBet('Red', '10');
    addBet('Straight', '5', '17');
    const rows = el().querySelectorAll('table.bets tr:has(> td)');
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('td.bet-type')?.textContent).toBe('Red');
    expect(rows[0].querySelector('td.bet-selection')?.textContent).toBe('');
    expect(rows[0].querySelector('td.bet-stake')?.textContent).toBe('10');
    expect(rows[0].querySelector('td.bet-act button.remove-bet')).not.toBeNull();
    expect(rows[1].querySelector('td.bet-type')?.textContent).toBe('Straight');
    expect(rows[1].querySelector('td.bet-selection')?.textContent).toBe('17');
    expect(rows[1].querySelector('td.bet-stake')?.textContent).toBe('5');
    expect(el().querySelector('p.total-stake')?.textContent).toContain('15');
  });

  it('blocks an invalid bet with the precheck text', () => {
    flushAll(casino({}));
    fill('.bet-form select', 'Dozen');
    fill('.bet-form input.selection', '4');
    expect((el().querySelector('button.add-bet') as HTMLButtonElement).disabled).toBe(true);
    expect(el().querySelector('.bet-problem')?.textContent).toContain(SELECTION);
  });

  it('removes a bet and blocks a spin above the chip balance', () => {
    flushAll(casino({ balance: 15 }));
    addBet('Red', '10');
    addBet('Black', '10');
    expect(spinButton().disabled).toBe(true);
    expect(el().querySelector('.spin-problem')?.textContent).toContain(
      'Not enough chips on account',
    );
    (el().querySelectorAll('button.remove-bet')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el().querySelectorAll('table.bets tr').length).toBe(2);
    expect(spinButton().disabled).toBe(false);
  });

  it('shows the server text when the spin is refused', () => {
    flushAll(casino({}));
    addBet('Red', '10');
    spinButton().click();
    http
      .expectOne({ method: 'POST', url: SPINS_URL })
      .flush({ error: 'Not enough chips on account' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(el().querySelector('.spin-error')?.textContent).toContain('Not enough chips on account');
    expect(spinButton().disabled).toBe(false);
  });

  it('lists the spin history in the server order', () => {
    flushAll(casino({}), [
      spin({ publicSpinId: 'spin-2', pocket: 0, color: 'Green', totalPayout: 0 }),
      spin({}),
    ]);
    const rows = el().querySelectorAll('table.history tr');
    expect(rows[1].textContent).toContain('Green');
    expect(rows[2].textContent).toContain('Black');
  });

  it('refreshes the casino on CasinoChanged', () => {
    flushAll(casino({}));
    push.emit('CasinoChanged');
    http.expectOne(CASINO_URL).flush(casino({ balance: 555 }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 555');
  });

  it('renders the roulette scene above the forms', () => {
    flushAll(casino({}));
    const scene = el().querySelector(':scope > app-roulette-scene');
    const form = el().querySelector('form.bet-form');
    expect(scene).not.toBeNull();
    expect(form).not.toBeNull();
    expect(scene!.compareDocumentPosition(form!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('marks the balance paragraph as chip-balance and keeps its text', () => {
    flushAll(casino({ balance: 1234 }));
    const balance = el().querySelector('p.chip-balance');
    expect(balance?.textContent?.trim()).toBe('Chip balance: 1,234');
  });
});

@Component({ selector: 'app-roulette-scene', template: '' })
class StagingRouletteScene {
  readonly bets = input<readonly FeltBet[]>([]);
  readonly spin = input<RouletteSpinResult | null>(null);
  readonly history = input<readonly ToteSpin[] | null>(null);
  readonly chips = input<number | null>(null);
  readonly settled = output<RouletteSpinResult>();
}

describe('Roulette with a staging scene', () => {
  let fixture: ComponentFixture<Roulette>;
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
      imports: [Roulette],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PushClient, useValue: push },
      ],
    })
      .overrideComponent(Roulette, {
        remove: { imports: [RouletteScene] },
        add: { imports: [StagingRouletteScene] },
      })
      .compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Roulette);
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

  function stub(): StagingRouletteScene {
    return fixture.debugElement.query(By.directive(StagingRouletteScene)).componentInstance;
  }

  function fill(selector: string, value: string): void {
    const control = el().querySelector(selector) as HTMLInputElement | HTMLSelectElement;
    control.value = value;
    control.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function spinLosingAllChips(): void {
    http.expectOne(CASINO_URL).flush(casino({ balance: 10 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([]);
    fixture.detectChanges();
    fill('.bet-form select', 'Red');
    fill('.bet-form input.stake', '10');
    (el().querySelector('button.add-bet') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el().querySelector('button.spin') as HTMLButtonElement).click();
    http.expectOne({ method: 'POST', url: SPINS_URL }).flush({
      ...spin({
        pocket: 0,
        color: 'Green',
        totalStake: 10,
        totalPayout: 0,
        bets: [{ type: 'Red', selection: null, stake: 10, payout: 0 }],
      }),
      balance: 0,
    });
    fixture.detectChanges();
  }

  function flushRefreshes(): void {
    http.expectOne(CASINO_URL).flush(casino({ balance: 0 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([spin({ pocket: 0 })]);
    fixture.detectChanges();
  }

  function drainPolls(): void {
    http.match(CASINO_URL).forEach((r) => r.flush(casino({ balance: 0 })));
    http.match({ method: 'GET', url: SPINS_URL }).forEach((r) => r.flush([]));
  }

  function placeRedBet(balance: number): void {
    http.expectOne(CASINO_URL).flush(casino({ balance }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([]);
    fixture.detectChanges();
    fill('.bet-form select', 'Red');
    fill('.bet-form input.stake', '10');
    (el().querySelector('button.add-bet') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el().querySelector('button.spin') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  it('keeps the balance when a poll lands before the spin answers', () => {
    placeRedBet(10);
    push.emit('CasinoChanged');
    http.expectOne(CASINO_URL).flush(casino({ balance: 0 }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 10');
    expect(el().querySelector('p.buy-first')).toBeNull();

    http.expectOne({ method: 'POST', url: SPINS_URL }).flush({
      ...spin({
        pocket: 0,
        color: 'Green',
        totalStake: 10,
        totalPayout: 0,
        bets: [{ type: 'Red', selection: null, stake: 10, payout: 0 }],
      }),
      balance: 0,
    });
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 10');
    flushRefreshes();

    stub().settled.emit(stub().spin()!);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 0');
  });

  it('counts the hold cap from the answer, not from the request', () => {
    placeRedBet(10);
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    http.match(CASINO_URL).forEach((r) => r.flush(casino({ balance: 10 })));
    http.match({ method: 'GET', url: SPINS_URL }).forEach((r) => r.flush([]));
    http.expectOne({ method: 'POST', url: SPINS_URL }).flush({
      ...spin({
        pocket: 0,
        color: 'Green',
        totalStake: 10,
        totalPayout: 0,
        bets: [{ type: 'Red', selection: null, stake: 10, payout: 0 }],
      }),
      balance: 0,
    });
    flushRefreshes();
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 10');
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 0');
    drainPolls();
  });

  it('releases the hold when the spin fails', () => {
    placeRedBet(100);
    http
      .expectOne({ method: 'POST', url: SPINS_URL })
      .flush({ error: 'Not enough chips on account' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect((el().querySelector('button.spin') as HTMLButtonElement).disabled).toBe(false);

    push.emit('CasinoChanged');
    http.expectOne(CASINO_URL).flush(casino({ balance: 60 }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 60');
  });

  it('keeps the balance and the bet form until the scene settles a loss', () => {
    spinLosingAllChips();
    expect(el().textContent).toContain('Chip balance: 10');
    expect(el().querySelector('form.bet-form')).not.toBeNull();
    expect(el().querySelector('p.buy-first')).toBeNull();
    expect((el().querySelector('button.spin') as HTMLButtonElement).disabled).toBe(true);
    expect(el().querySelector('p.spin-problem')).toBeNull();
    expect(stub().spin()?.publicSpinId).toBe('spin-1');
    expect(stub().chips()).toBe(0);

    flushRefreshes();
    expect(el().textContent).toContain('Chip balance: 10');
    expect(el().querySelector('form.bet-form')).not.toBeNull();

    stub().settled.emit(stub().spin()!);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 0');
    expect(el().querySelector('p.buy-first')).not.toBeNull();
    expect(el().querySelector('form.bet-form')).toBeNull();
  });

  it('ignores a settle for another spin', () => {
    spinLosingAllChips();
    flushRefreshes();
    stub().settled.emit({ ...stub().spin()!, publicSpinId: 'other' });
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 10');
  });

  it('shows the result after RESULT_HOLD_MS without a settle', () => {
    spinLosingAllChips();
    flushRefreshes();
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 10');
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(el().textContent).toContain('Chip balance: 0');
    drainPolls();
  });

  function startRedSpin(): void {
    fill('.bet-form select', 'Red');
    fill('.bet-form input.stake', '10');
    (el().querySelector('button.add-bet') as HTMLButtonElement).click();
    fixture.detectChanges();
    spinButton().click();
    fixture.detectChanges();
  }

  function spinButton(): HTMLButtonElement {
    return el().querySelector('button.spin') as HTMLButtonElement;
  }

  function answerSpin(id: string, pocket: number, balance: number): RouletteSpin {
    const row = spin({ publicSpinId: id, pocket, totalStake: 10, totalPayout: 0 });
    http.expectOne({ method: 'POST', url: SPINS_URL }).flush({ ...row, balance });
    http.expectOne(CASINO_URL).flush(casino({ balance }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([row]);
    fixture.detectChanges();
    return row;
  }

  function lastSpinPocket(): string | undefined {
    return el().querySelector('.last-spin .pocket')?.textContent?.trim();
  }

  function historyPockets(): string[] {
    return Array.from(el().querySelectorAll('table.history td.spin-pocket')).map(
      (cell) => cell.textContent ?? '',
    );
  }

  it('holds the last spin and the history until the scene settles', () => {
    http.expectOne(CASINO_URL).flush(casino({ balance: 100 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([]);
    fixture.detectChanges();

    startRedSpin();
    answerSpin('spin-1', 7, 90);
    expect(el().querySelector('.last-spin')).toBeNull();
    expect(el().textContent).toContain('No spins yet.');

    stub().settled.emit(stub().spin()!);
    fixture.detectChanges();
    expect(lastSpinPocket()).toContain('7');
    expect(historyPockets()).toEqual(['7']);

    startRedSpin();
    answerSpin('spin-2', 21, 80);
    expect(lastSpinPocket()).toContain('7');
    expect(historyPockets()).toEqual(['7']);

    stub().settled.emit(stub().spin()!);
    fixture.detectChanges();
    expect(lastSpinPocket()).toContain('21');
    expect(historyPockets()).toEqual(['21']);
    drainPolls();
  });

  it('shows the new last spin and history when the hold timer releases', () => {
    http.expectOne(CASINO_URL).flush(casino({ balance: 100 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([]);
    fixture.detectChanges();

    startRedSpin();
    answerSpin('spin-1', 7, 90);
    vi.advanceTimersByTime(RESULT_HOLD_MS - 1);
    fixture.detectChanges();
    expect(el().querySelector('.last-spin')).toBeNull();
    expect(historyPockets()).toEqual([]);

    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(lastSpinPocket()).toContain('7');
    expect(historyPockets()).toEqual(['7']);
    drainPolls();
  });

  function flushPollsWithRow(row: RouletteSpin): void {
    http.match(CASINO_URL).forEach((r) => r.flush(casino({ balance: 100 })));
    http.match({ method: 'GET', url: SPINS_URL }).forEach((r) => r.flush([row]));
    fixture.detectChanges();
  }

  it('keeps the hold while the spin answer is slower than RESULT_HOLD_MS', () => {
    http.expectOne(CASINO_URL).flush(casino({ balance: 100 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([]);
    fixture.detectChanges();

    startRedSpin();
    vi.advanceTimersByTime(RESULT_HOLD_MS + 500);
    flushPollsWithRow(spin({ publicSpinId: 'spin-1', pocket: 7 }));
    expect(historyPockets()).toEqual([]);

    answerSpin('spin-1', 7, 90);
    expect(historyPockets()).toEqual([]);
    expect(el().querySelector('.last-spin')).toBeNull();

    stub().settled.emit(stub().spin()!);
    fixture.detectChanges();
    expect(historyPockets()).toEqual(['7']);
    drainPolls();
  });

  it('lets go of a spin that never answers after PENDING_HOLD_CAP_MS', () => {
    http.expectOne(CASINO_URL).flush(casino({ balance: 100 }));
    http.expectOne({ method: 'GET', url: SPINS_URL }).flush([]);
    fixture.detectChanges();

    startRedSpin();
    vi.advanceTimersByTime(PENDING_HOLD_CAP_MS - 1);
    flushPollsWithRow(spin({ publicSpinId: 'spin-1', pocket: 7 }));
    expect(historyPockets()).toEqual([]);

    vi.advanceTimersByTime(RESULT_HOLD_MS);
    flushPollsWithRow(spin({ publicSpinId: 'spin-1', pocket: 7 }));
    expect(historyPockets()).toEqual(['7']);

    http
      .expectOne({ method: 'POST', url: SPINS_URL })
      .flush({ error: 'Gateway timeout' }, { status: 504, statusText: 'Gateway Timeout' });
    drainPolls();
  });
});
