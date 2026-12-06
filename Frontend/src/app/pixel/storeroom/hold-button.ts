import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { HINT_MS, HOLD_MS } from '../auctions/fast-bid';

function isHoldKey(event: KeyboardEvent): boolean {
  return event.key === ' ' || event.key === 'Enter';
}

@Component({
  selector: 'app-hold-button',
  host: { '[attr.data-holding]': 'holding() ? "true" : null' },
  templateUrl: './hold-button.html',
  styleUrl: './hold-button.scss',
})
export class HoldButton {
  readonly label = input.required<string>();
  readonly detail = input('');
  readonly pending = input(false);
  readonly disabled = input(false);
  readonly describedBy = input<string | null>(null);
  readonly fire = output<void>();

  protected readonly holding = signal(false);
  private readonly hint = signal(false);

  protected readonly blocked = computed(() => this.disabled() || this.pending());
  protected readonly shownLabel = computed(() => {
    if (this.hint()) return 'Keep holding';
    return this.pending() ? 'Listing' : this.label();
  });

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
    this.fire.emit();
  }
}
