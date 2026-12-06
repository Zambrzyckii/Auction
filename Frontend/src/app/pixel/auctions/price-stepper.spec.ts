import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  HUNDRED_AFTER_MS,
  PriceStepper,
  REPEAT_DELAY_MS,
  REPEAT_EVERY_MS,
  TEN_AFTER_MS,
  stepSize,
} from './price-stepper';

describe('PriceStepper', () => {
  let fixture: ComponentFixture<PriceStepper>;
  let emitted: number[];

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [PriceStepper] }).compileComponents();
    fixture = TestBed.createComponent(PriceStepper);
    fixture.componentRef.setInput('value', 10);
    emitted = [];
    fixture.componentInstance.change.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  function button(label: string): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      `button[aria-label="${label}"]`,
    )!;
  }

  function pointer(label: string, type: string): void {
    button(label).dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }),
    );
  }

  function key(label: string, type: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, key: ' ', ...init });
    button(label).dispatchEvent(event);
    return event;
  }

  it('labels both buttons', () => {
    expect(button('Lower the price').textContent?.trim()).toBe('-');
    expect(button('Raise the price').textContent?.trim()).toBe('+');
  });

  it('steps by one on a click and stops on release', () => {
    pointer('Raise the price', 'pointerdown');
    pointer('Raise the price', 'pointerup');
    vi.advanceTimersByTime(5000);
    expect(emitted).toEqual([11]);
    pointer('Lower the price', 'pointerdown');
    pointer('Lower the price', 'pointerup');
    expect(emitted).toEqual([11, 10]);
  });

  it('ignores a secondary button', () => {
    button('Raise the price').dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 2 }),
    );
    vi.advanceTimersByTime(1000);
    expect(emitted).toEqual([]);
  });

  it('repeats after the delay and speeds up in three steps', () => {
    pointer('Raise the price', 'pointerdown');
    expect(emitted).toEqual([11]);
    vi.advanceTimersByTime(REPEAT_DELAY_MS - 1);
    expect(emitted).toEqual([11]);
    vi.advanceTimersByTime(1);
    expect(emitted).toEqual([11, 12]);
    vi.advanceTimersByTime(TEN_AFTER_MS - REPEAT_DELAY_MS - 1);
    expect(emitted.at(-1)).toBe(11 + (TEN_AFTER_MS - REPEAT_DELAY_MS) / REPEAT_EVERY_MS);
    const beforeTen = emitted.at(-1)!;
    vi.advanceTimersByTime(1);
    expect(emitted.at(-1)).toBe(beforeTen + 10);
    vi.advanceTimersByTime(HUNDRED_AFTER_MS - TEN_AFTER_MS - 1);
    const beforeHundred = emitted.at(-1)!;
    vi.advanceTimersByTime(1);
    expect(emitted.at(-1)).toBe(beforeHundred + 100);
    pointer('Raise the price', 'pointerup');
    const stopped = emitted.length;
    vi.advanceTimersByTime(2000);
    expect(emitted).toHaveLength(stopped);
  });

  it('stops repeating when the pointer leaves', () => {
    pointer('Raise the price', 'pointerdown');
    vi.advanceTimersByTime(REPEAT_DELAY_MS);
    pointer('Raise the price', 'pointerleave');
    const stopped = emitted.length;
    vi.advanceTimersByTime(2000);
    expect(emitted).toHaveLength(stopped);
  });

  it('stops repeating on pointercancel', () => {
    pointer('Raise the price', 'pointerdown');
    vi.advanceTimersByTime(REPEAT_DELAY_MS);
    pointer('Raise the price', 'pointercancel');
    const stopped = emitted.length;
    vi.advanceTimersByTime(2000);
    expect(emitted).toHaveLength(stopped);
  });

  it('stops repeating when the component is destroyed during a hold', () => {
    pointer('Raise the price', 'pointerdown');
    vi.advanceTimersByTime(REPEAT_DELAY_MS + REPEAT_EVERY_MS);
    const before = emitted.length;
    fixture.destroy();
    vi.advanceTimersByTime(3000);
    expect(emitted).toHaveLength(before);
  });

  it('never goes below the minimum', () => {
    fixture.componentRef.setInput('value', 3);
    fixture.componentRef.setInput('min', 2);
    fixture.detectChanges();
    pointer('Lower the price', 'pointerdown');
    vi.advanceTimersByTime(4000);
    pointer('Lower the price', 'pointerup');
    expect(emitted).toEqual([2]);
    fixture.detectChanges();
    expect(button('Lower the price').getAttribute('aria-disabled')).toBe('true');
  });

  it('takes a new value from the parent between steps', () => {
    pointer('Raise the price', 'pointerdown');
    pointer('Raise the price', 'pointerup');
    fixture.componentRef.setInput('value', 50);
    fixture.detectChanges();
    pointer('Raise the price', 'pointerdown');
    pointer('Raise the price', 'pointerup');
    expect(emitted).toEqual([11, 51]);
  });

  it('presses with Space and Enter and repeats while the key is held', () => {
    const down = key('Raise the price', 'keydown');
    expect(down.defaultPrevented).toBe(true);
    key('Raise the price', 'keydown', { repeat: true });
    expect(emitted).toEqual([11]);
    vi.advanceTimersByTime(REPEAT_DELAY_MS + REPEAT_EVERY_MS);
    expect(emitted).toEqual([11, 12, 13]);
    key('Raise the price', 'keyup');
    vi.advanceTimersByTime(1000);
    expect(emitted).toHaveLength(3);
    key('Lower the price', 'keydown', { key: 'Enter' });
    key('Lower the price', 'keyup', { key: 'Enter' });
    expect(emitted).toEqual([11, 12, 13, 12]);
  });

  it('ignores other keys', () => {
    key('Raise the price', 'keydown', { key: 'a' });
    expect(emitted).toEqual([]);
  });

  it('keeps a hold running when the other button loses focus', () => {
    pointer('Raise the price', 'pointerdown');
    button('Lower the price').dispatchEvent(new Event('blur'));
    pointer('Lower the price', 'pointerup');
    vi.advanceTimersByTime(REPEAT_DELAY_MS);
    expect(emitted).toEqual([11, 12]);
  });

  it('stops when the button loses focus', () => {
    key('Raise the price', 'keydown');
    button('Raise the price').dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(2000);
    expect(emitted).toEqual([11]);
  });

  describe('stepSize', () => {
    it('is 1, then 10, then 100', () => {
      expect(stepSize(0)).toBe(1);
      expect(stepSize(TEN_AFTER_MS - 1)).toBe(1);
      expect(stepSize(TEN_AFTER_MS)).toBe(10);
      expect(stepSize(HUNDRED_AFTER_MS - 1)).toBe(10);
      expect(stepSize(HUNDRED_AFTER_MS)).toBe(100);
    });
  });
});
