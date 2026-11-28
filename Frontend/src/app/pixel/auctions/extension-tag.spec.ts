import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { extensionText, ExtensionTag } from './extension-tag';
import { TAG_MS } from './price-bump';

@Component({
  imports: [ExtensionTag],
  template: '<app-extension-tag [endsOn]="endsOn()" />',
})
class Host {
  readonly endsOn = signal('2030-01-01T00:10:00.000Z');
}

describe('ExtensionTag', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  const host = () => fixture.nativeElement.querySelector('app-extension-tag') as HTMLElement;
  const tags = () => host().querySelectorAll('.tag');

  function setEnd(iso: string): void {
    fixture.componentInstance.endsOn.set(iso);
    fixture.detectChanges();
  }

  function advance(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  it('shows nothing for the first value and is hidden from assistive tech', () => {
    expect(tags()).toHaveLength(0);
    expect(host().getAttribute('aria-hidden')).toBe('true');
  });

  it('shows +30 s for two seconds when the end moves out by 30 seconds', () => {
    setEnd('2030-01-01T00:10:30.000Z');
    expect(tags()).toHaveLength(1);
    expect(tags()[0].getAttribute('data-text')).toBe('+30 s');
    expect(host().textContent).toBe('');
    advance(TAG_MS - 1);
    expect(tags()).toHaveLength(1);
    advance(1);
    expect(tags()).toHaveLength(0);
  });

  it('rounds 29.6 seconds to +30 s', () => {
    setEnd('2030-01-01T00:10:29.600Z');
    expect(tags()[0].getAttribute('data-text')).toBe('+30 s');
  });

  it('adds nothing when the end is the same or earlier', () => {
    setEnd('2030-01-01T00:10:00.000Z');
    expect(tags()).toHaveLength(0);
    setEnd('2030-01-01T00:09:00.000Z');
    expect(tags()).toHaveLength(0);
  });

  it('lets a second extension replace the first at once', () => {
    setEnd('2030-01-01T00:10:30.000Z');
    const first = tags()[0];
    advance(1000);
    setEnd('2030-01-01T00:10:40.000Z');
    expect(tags()).toHaveLength(1);
    expect(tags()[0]).not.toBe(first);
    expect(tags()[0].getAttribute('data-text')).toBe('+10 s');
    advance(TAG_MS - 1);
    expect(tags()).toHaveLength(1);
    advance(1);
    expect(tags()).toHaveLength(0);
  });

  it('leaves no timer behind when destroyed mid tag', () => {
    setEnd('2030-01-01T00:10:30.000Z');
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('extensionText', () => {
  it('gives whole seconds when the end grew', () => {
    expect(extensionText('2030-01-01T00:00:00Z', '2030-01-01T00:00:30Z')).toBe('+30 s');
  });

  it('gives null when the end is equal, earlier or unparsable', () => {
    expect(extensionText('2030-01-01T00:00:30Z', '2030-01-01T00:00:30Z')).toBeNull();
    expect(extensionText('2030-01-01T00:00:30Z', '2030-01-01T00:00:00Z')).toBeNull();
    expect(extensionText('nope', '2030-01-01T00:00:30Z')).toBeNull();
    expect(extensionText('2030-01-01T00:00:00Z', 'nope')).toBeNull();
  });
});
