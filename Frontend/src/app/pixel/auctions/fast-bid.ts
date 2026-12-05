import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';

export const HOLD_MS = 450;
export const HINT_MS = 1800;
const HOLD_HINT = 'Keep holding to bid.';

let nextNoteId = 0;

function isHoldKey(event: KeyboardEvent): boolean {
  return event.key === ' ' || event.key === 'Enter';
}

@Component({
  selector: 'app-fast-bid',
  imports: [DecimalPipe],
  host: {
    '[attr.data-holding]': 'holding() ? "true" : null',
    '[attr.data-rel]': 'released()',
  },
  templateUrl: './fast-bid.html',
})
export class FastBid {
  readonly amount = input<number | null>(null);
  readonly reason = input<string | null>(null);
  readonly pending = input(false);
  readonly label = input('Hold to bid');
  readonly note = input<string | null>(null);
  readonly tone = input<'ok' | 'warn' | 'bad' | null>(null);
  readonly fire = output<void>();

  protected readonly noteId = `fast-note-${nextNoteId++}`;
  protected readonly holding = signal(false);
  protected readonly released = signal<'a' | 'b' | null>(null);
  private readonly hint = signal(false);

  protected readonly blocked = computed(() => this.reason() !== null || this.pending());
  protected readonly shownNote = computed(() => {
    if (this.hint()) return HOLD_HINT;
    return this.note() ?? this.reason() ?? '';
  });
  protected readonly shownTone = computed(() => (this.hint() ? 'warn' : this.tone()));

  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private hintTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.holdTimer);
      clearTimeout(this.hintTimer);
    });
  }

  protected pointerDown(event: PointerEvent): void {
    if (event.button === 0 || event.pointerType === 'touch') this.begin();
  }

  protected keyDown(event: KeyboardEvent): void {
    if (!isHoldKey(event)) return;
    event.preventDefault();
    if (!event.repeat) this.begin();
  }

  protected keyUp(event: KeyboardEvent): void {
    if (isHoldKey(event)) this.abort();
  }

  protected abort(): void {
    if (!this.holding()) return;
    clearTimeout(this.holdTimer);
    this.holding.set(false);
    this.hint.set(true);
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.hint.set(false), HINT_MS);
  }

  private begin(): void {
    if (this.blocked() || this.holding()) return;
    clearTimeout(this.hintTimer);
    this.hint.set(false);
    this.holding.set(true);
    this.holdTimer = setTimeout(() => this.complete(), HOLD_MS);
  }

  private complete(): void {
    this.holding.set(false);
    if (this.blocked()) return;
    this.released.update((side) => (side === 'a' ? 'b' : 'a'));
    this.fire.emit();
  }
}
