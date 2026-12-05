import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FastBid, HINT_MS, HOLD_MS } from './fast-bid';

describe('FastBid', () => {
  let fixture: ComponentFixture<FastBid>;
  let fired: number;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [FastBid] }).compileComponents();
    fixture = TestBed.createComponent(FastBid);
    fixture.componentRef.setInput('amount', 1050);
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
    return root().querySelector<HTMLButtonElement>('button.fast-bid')!;
  }

  function note(): string {
    return root().querySelector('p.fast-note')?.textContent ?? '';
  }

  function press(type: string, init: MouseEventInit = { button: 0 }): void {
    button().dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
    fixture.detectChanges();
  }

  function key(type: string, init: KeyboardEventInit): void {
    button().dispatchEvent(
      new KeyboardEvent(type, { bubbles: true, cancelable: true, key: ' ', ...init }),
    );
    fixture.detectChanges();
  }

  function wait(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  it('shows the label, the grouped amount and the tag', () => {
    expect(root().querySelector('.fb-label')?.textContent).toBe('Hold to bid');
    expect(root().querySelector('.fb-amt')?.textContent).toBe('$1,050');
    expect(root().querySelector('.fb-tag')?.textContent).toBe('+5%');
    expect(root().querySelector('.fb-fill')).not.toBeNull();
    expect(root().querySelector('p.fast-note')?.getAttribute('role')).toBe('status');
  });

  it('emits once when a pointer hold reaches the full time', () => {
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

  it('emits nothing and shows the note when released early', () => {
    press('pointerdown');
    wait(300);
    press('pointerup');
    wait(HOLD_MS);
    expect(fired).toBe(0);
    expect(root().getAttribute('data-holding')).toBeNull();
    expect(note()).toBe('Keep holding to bid.');
    wait(HINT_MS);
    expect(note()).toBe('');
  });

  it('aborts when the pointer leaves', () => {
    press('pointerdown');
    wait(200);
    press('pointerleave');
    wait(HOLD_MS);
    expect(fired).toBe(0);
  });

  it('ignores a secondary mouse button', () => {
    press('pointerdown', { button: 2 });
    wait(HOLD_MS);
    expect(fired).toBe(0);
  });

  it('holds with Space and ignores repeats', () => {
    key('keydown', {});
    wait(200);
    key('keydown', { repeat: true });
    wait(HOLD_MS - 200);
    expect(fired).toBe(1);
    key('keyup', {});
  });

  it('fires once when the key stays down and repeats keep coming', () => {
    key('keydown', {});
    for (let elapsed = 0; elapsed < HOLD_MS * 3; elapsed += 50) {
      wait(50);
      key('keydown', { repeat: true });
    }
    expect(fired).toBe(1);
    key('keyup', {});
    expect(note()).toBe('');
  });

  it('describes the button by its note and stays focusable while blocked', () => {
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    const noteId = root().querySelector('p.fast-note')?.id;
    expect(noteId).toBeTruthy();
    expect(button().getAttribute('aria-describedby')).toBe(noteId);
    expect(button().disabled).toBe(false);
  });

  it('aborts a keyboard hold released early', () => {
    key('keydown', { key: 'Enter' });
    wait(100);
    key('keyup', { key: 'Enter' });
    wait(HOLD_MS);
    expect(fired).toBe(0);
    expect(note()).toBe('Keep holding to bid.');
  });

  it('never starts a hold while disabled by a reason', () => {
    fixture.componentRef.setInput('reason', 'You are already the highest bidder.');
    fixture.detectChanges();
    press('pointerdown');
    wait(HOLD_MS);
    expect(fired).toBe(0);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(button().getAttribute('title')).toBe('You are already the highest bidder.');
    expect(note()).toBe('You are already the highest bidder.');
    expect(root().querySelector('.fb-amt')).toBeNull();
  });

  it('never starts a hold while pending', () => {
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    press('pointerdown');
    wait(HOLD_MS);
    expect(fired).toBe(0);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(root().querySelector('.fb-label')?.textContent).toBe('Locking funds');
  });

  it('does not emit when the button becomes blocked during the hold', () => {
    press('pointerdown');
    wait(200);
    fixture.componentRef.setInput('reason', 'You are already the highest bidder.');
    fixture.detectChanges();
    wait(HOLD_MS);
    expect(fired).toBe(0);
  });

  it('shows a row note over the reason', () => {
    fixture.componentRef.setInput('note', 'Bid placed. $1,050 locked.');
    fixture.componentRef.setInput('tone', 'ok');
    fixture.detectChanges();
    expect(note()).toBe('Bid placed. $1,050 locked.');
    expect(root().querySelector('p.fast-note')?.getAttribute('data-tone')).toBe('ok');
  });

  it('clears the hold timer on destroy', () => {
    press('pointerdown');
    expect(vi.getTimerCount()).toBe(1);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the note timer on destroy', () => {
    press('pointerdown');
    press('pointerup');
    expect(vi.getTimerCount()).toBe(1);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
