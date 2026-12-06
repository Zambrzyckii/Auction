import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { actionState } from '../../core/actions/action-state';
import { timeLeft } from '../../core/format/time-left';
import { clock } from '../../core/time/clock';
import { BlackjackHand, BlackjackHandHistory, Casino as CasinoDto } from '../../core/api/models';
import { startPolling } from '../../core/polling/poll';
import { refreshOn } from '../../core/push/refresh-on';
import { BlackjackScene } from '../../pixel/casino/blackjack-scene';
import type { TableHand } from '../../pixel/casino/blackjack-watch';
import { canDouble, cardLabel, dealProblem, reconcileHand } from './blackjack-rules';
import { casinoPollMs, RESULT_HOLD_MS } from './casino-rules';
import { HandView, fromHand, fromHistory } from './hand-view';

const HISTORY_POLL_MS = 10_000;

type BlackjackAction = 'Hit' | 'Stand' | 'Double';

@Component({
  selector: 'app-blackjack',
  imports: [BlackjackScene, DatePipe, DecimalPipe, FormField, RouterLink],
  templateUrl: './blackjack.html',
})
export class Blackjack {
  private readonly http = inject(HttpClient);

  readonly casinoPoller = startPolling(
    () => this.http.get<CasinoDto>('/api/casino'),
    (latest) => casinoPollMs(latest),
  );

  readonly historyPoller = startPolling(
    () => this.http.get<BlackjackHandHistory[]>('/api/casino/blackjack/hands'),
    HISTORY_POLL_MS,
  );

  readonly hand = signal<HandView | null>(null);
  readonly action = actionState();
  readonly actionBalance = signal<number | null>(null);
  private lostHandId: string | null = null;
  private staleCasino: CasinoDto | null = null;
  private balanceBeforeRun: number | null = null;

  readonly balance = computed<number | null>(() => {
    const casino = this.casinoPoller.value();
    if (casino === null) {
      return null;
    }
    const seeded = this.actionBalance();
    return casino === this.staleCasino && seeded !== null ? seeded : casino.balance;
  });

  private readonly held = signal<{
    readonly hand: HandView | null;
    readonly balance: number | null;
    readonly history: BlackjackHandHistory[] | null;
  } | null>(null);
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  readonly holding = computed(() => this.held() !== null);

  readonly shownHand = computed<HandView | null>(() => {
    const held = this.held();
    if (held !== null) {
      return held.hand;
    }
    return this.hand();
  });

  readonly shownBalance = computed<number | null>(() => {
    const held = this.held();
    if (held !== null) {
      return held.balance;
    }
    return this.balance();
  });

  readonly shownHistory = computed<BlackjackHandHistory[] | null>(() => {
    const held = this.held();
    if (held !== null) {
      return held.history;
    }
    return this.historyPoller.value();
  });

  readonly cardLabel = cardLabel;
  readonly now = clock();

  private readonly dealModel = signal({ stake: 5 });
  protected readonly dealForm = form(this.dealModel);

  readonly dealFormProblem = computed<string | null>(() => {
    const casino = this.casinoPoller.value();
    const balance = this.shownBalance();
    if (casino === null || balance === null) {
      return 'Loading…';
    }
    return dealProblem(this.dealModel().stake, casino.blackjack, balance);
  });

  readonly doubleAllowed = computed<boolean>(() => {
    const current = this.hand();
    const balance = this.balance();
    return current !== null && balance !== null && canDouble(current, balance);
  });

  deal(): void {
    if (this.dealFormProblem() !== null) {
      return;
    }
    const { stake } = this.dealModel();
    this.request(this.http.post<BlackjackHand>('/api/casino/blackjack/hands', { stake }));
  }

  act(action: BlackjackAction): void {
    const current = this.hand();
    if (current === null || current.status !== 'InProgress') {
      return;
    }
    this.request(
      this.http.post<BlackjackHand>(`/api/casino/blackjack/hands/${current.publicHandId}/actions`, {
        action,
      }),
    );
  }

  autoStandIn(hand: HandView): string {
    return hand.autoStandOn === null ? '' : timeLeft(hand.autoStandOn, this.now());
  }

  newHand(): void {
    this.hand.set(null);
    this.action.notice.set(null);
  }

  constructor() {
    refreshOn(this.casinoPoller, 'CasinoChanged');
    inject(DestroyRef).onDestroy(() => clearTimeout(this.holdTimer));
    effect(() => {
      const casino = this.casinoPoller.value();
      const pending = this.action.pending();
      const balanceBefore = this.balanceBeforeRun;
      this.balanceBeforeRun = untracked(this.balance);
      if (casino === null || casino === this.staleCasino || pending) {
        return;
      }
      const before = untracked(this.hand);
      const next = reconcileHand(before, casino.activeBlackjackHand);
      const vanished = before !== null && before.status === 'InProgress' && next === null;
      if (vanished) {
        untracked(() => this.hold(balanceBefore));
      }
      if (next !== before) {
        this.hand.set(next);
      }
      if (vanished) {
        this.lostHandId = before.publicHandId;
        this.historyPoller.refresh();
      }
    });
    effect(() => {
      const rows = this.historyPoller.value();
      if (rows === null || this.lostHandId === null) {
        return;
      }
      const lost = rows.find((row) => row.publicHandId === this.lostHandId);
      if (lost !== undefined) {
        this.lostHandId = null;
        this.hand.set(fromHistory(lost));
      }
    });
  }

  private request(call: Observable<BlackjackHand>): void {
    this.hold();
    this.action.run(
      call,
      (dto) => {
        this.hold();
        this.armHoldTimer();
        this.staleCasino = this.casinoPoller.value();
        this.actionBalance.set(dto.balance);
        this.hand.set(fromHand(dto, Date.now()));
        this.casinoPoller.refresh();
        if (dto.status === 'Completed') {
          this.historyPoller.refresh();
        }
      },
      () => {
        this.release();
        this.staleCasino = this.casinoPoller.value();
        this.actionBalance.set(null);
        this.casinoPoller.refresh();
      },
    );
  }

  onSettled(hand: TableHand | null): void {
    if (hand === this.hand() && this.lostHandId === null) {
      this.release();
    }
  }

  private hold(balance: number | null = this.shownBalance()): void {
    if (this.held() !== null) {
      return;
    }
    this.held.set({
      hand: this.shownHand(),
      balance,
      history: this.historyPoller.value(),
    });
    this.armHoldTimer();
  }

  private armHoldTimer(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.release(), RESULT_HOLD_MS);
  }

  private release(): void {
    clearTimeout(this.holdTimer);
    this.held.set(null);
  }
}
