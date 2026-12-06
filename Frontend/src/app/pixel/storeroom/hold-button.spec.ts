import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HINT_MS, HOLD_MS } from '../auctions/fast-bid';
import { HoldButton } from './hold-button';

describe('HoldButton', () => {
  let fixture: ComponentFixture<HoldButton>;
  let fired: number;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [HoldButton] }).compileComponents();
    fixture = TestBed.createComponent(HoldButton);
    fixture.componentRef.setInput('label', 'Shop price · 1 h');
    fixture.componentRef.setInput('detail', '$40');
    fired = 0;
    fixture.componentInstance.fire.subscribe(() => fired++);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(): HTMLButtonElement {
    return root().querySelector<HTMLButtonElement>('button')!;
  }

  function label(): string {
    return root().querySelector('.hb-label')?.textContent ?? '';
  }

  function press(type: string, init: MouseEventInit = { button: 0 }): void {
    button().dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
    fixture.detectChanges();
  }

  function key(type: string, init: KeyboardEventInit = {}): void {
    button().dispatchEvent(
      new KeyboardEvent(type, { bubbles: true, cancelable: true, key: ' ', ...init }),
    );
    fixture.detectChanges();
  }

  function wait(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  it('shows the label and the detail', () => {
    expect(label()).toBe('Shop price · 1 h');
    expect(root().querySelector('.hb-detail')?.textContent).toBe('$40');
  });

  it('emits once when a hold reaches the full time', () => {
    press('pointerdown');
    expect(root().getAttribute('data-holding')).toBe('true');
    wait(HOLD_MS - 1);
    expect(fired).toBe(0);
    wait(1);
    expect(fired).toBe(1);
    expect(root().getAttribute('data-holding')).toBeNull();
    press('pointerup');
    wait(5000);
    expect(fired).toBe(1);
  });

  it('emits nothing and asks to keep holding when released early', () => {
    press('pointerdown');
    wait(300);
    press('pointerup');
    wait(HOLD_MS);
    expect(fired).toBe(0);
    expect(label()).toBe('Keep holding');
    wait(HINT_MS);
    expect(label()).toBe('Shop price · 1 h');
  });

  it('aborts when the pointer leaves and ignores a secondary button', () => {
    press('pointerdown');
    wait(200);
    press('pointerleave');
    wait(HOLD_MS);
    expect(fired).toBe(0);
    press('pointerdown', { button: 2 });
    wait(HOLD_MS);
    expect(fired).toBe(0);
  });

  it('holds with Space and ignores key repeats', () => {
    key('keydown');
    wait(200);
    key('keydown', { repeat: true });
    wait(HOLD_MS - 200);
    expect(fired).toBe(1);
    key('keyup');
  });

  it('never starts a hold while pending or disabled and keeps focus', () => {
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(button().disabled).toBe(false);
    expect(label()).toBe('Listing');
    expect(root().querySelector('.hb-detail')).toBeNull();
    press('pointerdown');
    wait(HOLD_MS);
    expect(fired).toBe(0);
    fixture.componentRef.setInput('pending', false);
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    press('pointerdown');
    wait(HOLD_MS);
    expect(fired).toBe(0);
  });

  it('points aria-describedby at the given note', () => {
    expect(button().getAttribute('aria-describedby')).toBeNull();
    fixture.componentRef.setInput('describedBy', 'note-1');
    fixture.detectChanges();
    expect(button().getAttribute('aria-describedby')).toBe('note-1');
  });

  it('emits nothing when it becomes blocked mid hold', () => {
    press('pointerdown');
    wait(200);
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    wait(HOLD_MS);
    expect(fired).toBe(0);
    expect(root().getAttribute('data-holding')).toBeNull();
  });
});
