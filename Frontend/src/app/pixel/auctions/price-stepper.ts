import {
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

export const REPEAT_DELAY_MS = 400;
export const REPEAT_EVERY_MS = 100;
export const TEN_AFTER_MS = 1500;
export const HUNDRED_AFTER_MS = 3000;

export function stepSize(heldMs: number): number {
  if (heldMs >= HUNDRED_AFTER_MS) return 100;
  if (heldMs >= TEN_AFTER_MS) return 10;
  return 1;
}

function isStepKey(event: KeyboardEvent): boolean {
  return event.key === ' ' || event.key === 'Enter';
}

@Component({
  selector: 'app-price-stepper',
  templateUrl: './price-stepper.html',
  styleUrl: './price-stepper.scss',
})
export class PriceStepper {
  readonly value = input(1);
  readonly min = input(1);
  readonly change = output<number>();

  private readonly current = linkedSignal(() => this.value());
  protected readonly atFloor = computed(() => this.current() <= this.min());

  private timer: ReturnType<typeof setTimeout> | undefined;
  private held: 1 | -1 | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected pointerDown(event: PointerEvent, direction: 1 | -1): void {
    if (event.button === 0 || event.pointerType === 'touch') this.start(direction);
  }

  protected keyDown(event: KeyboardEvent, direction: 1 | -1): void {
    if (!isStepKey(event)) return;
    event.preventDefault();
    if (!event.repeat) this.start(direction);
  }

  protected keyUp(event: KeyboardEvent, direction: 1 | -1): void {
    if (isStepKey(event)) this.stop(direction);
  }

  protected stop(direction: 1 | -1): void {
    if (this.held !== direction) return;
    clearTimeout(this.timer);
    this.held = null;
  }

  private start(direction: 1 | -1): void {
    if (this.held !== null) return;
    this.held = direction;
    this.apply(direction, 1);
    this.timer = setTimeout(() => this.repeat(direction, REPEAT_DELAY_MS), REPEAT_DELAY_MS);
  }

  private repeat(direction: 1 | -1, heldMs: number): void {
    this.apply(direction, stepSize(heldMs));
    this.timer = setTimeout(
      () => this.repeat(direction, heldMs + REPEAT_EVERY_MS),
      REPEAT_EVERY_MS,
    );
  }

  private apply(direction: 1 | -1, size: number): void {
    const base = Number.isFinite(this.current()) ? this.current() : this.min();
    const next = Math.max(this.min(), base + direction * size);
    if (next === this.current()) return;
    this.current.set(next);
    this.change.emit(next);
  }
}
