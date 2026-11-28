import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { deltaText, POP_MS, PriceBump, sparkOffsets, TAG_MS } from './price-bump';

@Component({
  imports: [PriceBump],
  template: '<app-price-bump [price]="price()" [mine]="mine()" />',
})
class Host {
  readonly price = signal(150);
  readonly mine = signal(false);
}

describe('PriceBump', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const host = () => fixture.nativeElement.querySelector('app-price-bump') as HTMLElement;
  const tags = () => host().querySelectorAll('.tag');
  const sparks = () => host().querySelectorAll('.spark');

  function setPrice(price: number): void {
    fixture.componentInstance.price.set(price);
    fixture.detectChanges();
  }

  function advance(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  it('shows nothing for the first price', () => {
    expect(tags()).toHaveLength(0);
    expect(host().hasAttribute('data-bump')).toBe(false);
    expect(host().hasAttribute('data-lead')).toBe(false);
  });

  it('is hidden from assistive tech and has no text of its own', () => {
    setPrice(180);
    expect(host().getAttribute('aria-hidden')).toBe('true');
    expect(host().textContent).toBe('');
  });

  it('pops with a tag and eight sparks when the price rises', () => {
    setPrice(180);
    expect(tags()).toHaveLength(1);
    expect(tags()[0].getAttribute('data-text')).toBe('+30');
    expect(host().getAttribute('data-lead')).toBe('other');
    expect(host().getAttribute('data-bump')).toBe('a');
    expect(sparks()).toHaveLength(8);
  });

  it('clears the sparks after the pop and the tag after its time', () => {
    setPrice(180);
    advance(POP_MS);
    expect(sparks()).toHaveLength(0);
    expect(host().hasAttribute('data-bump')).toBe(false);
    expect(tags()).toHaveLength(1);
    advance(TAG_MS - POP_MS);
    expect(tags()).toHaveLength(0);
    expect(host().hasAttribute('data-lead')).toBe(false);
  });

  it('gives the sparks their offsets as custom properties', () => {
    setPrice(180);
    const first = sparks()[0] as HTMLElement;
    expect(first.style.getPropertyValue('--dx')).toBe('32px');
    expect(first.style.getPropertyValue('--dy')).toBe('-3px');
  });

  it('marks the bump as mine when I lead', () => {
    fixture.componentInstance.mine.set(true);
    setPrice(180);
    expect(host().getAttribute('data-lead')).toBe('me');
  });

  it('adds nothing when the same price comes again', () => {
    setPrice(150);
    expect(tags()).toHaveLength(0);
    setPrice(180);
    advance(TAG_MS);
    setPrice(180);
    expect(tags()).toHaveLength(0);
  });

  it('shows a minus tag when the price drops', () => {
    setPrice(145);
    expect(tags()[0].getAttribute('data-text')).toBe('-5');
  });

  it('lets a second bump replace the first at once', () => {
    setPrice(180);
    advance(300);
    setPrice(200);
    expect(tags()).toHaveLength(1);
    expect(tags()[0].getAttribute('data-text')).toBe('+20');
    expect(host().getAttribute('data-bump')).toBe('b');
    expect(sparks()).toHaveLength(8);
    advance(POP_MS - 1);
    expect(sparks()).toHaveLength(8);
    advance(1);
    expect(sparks()).toHaveLength(0);
    advance(TAG_MS - POP_MS - 300);
    expect(tags()).toHaveLength(1);
    advance(300);
    expect(tags()).toHaveLength(0);
  });

  it('shows the tag only when motion is reduced', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    setPrice(180);
    expect(tags()).toHaveLength(1);
    expect(sparks()).toHaveLength(0);
    expect(host().hasAttribute('data-bump')).toBe(false);
    expect(host().getAttribute('data-lead')).toBe('other');
    advance(TAG_MS);
    expect(tags()).toHaveLength(0);
  });

  it('leaves no timer behind when destroyed mid bump', () => {
    setPrice(180);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('deltaText', () => {
  it('groups thousands', () => {
    expect(deltaText(1000, 2250)).toBe('+1,250');
  });

  it('keeps up to three decimals', () => {
    expect(deltaText(999.5, 1000.25)).toBe('+0.75');
  });

  it('signs a drop with a minus', () => {
    expect(deltaText(200, 195)).toBe('-5');
  });
});

describe('sparkOffsets', () => {
  it('gives the eight burst offsets in px', () => {
    expect(sparkOffsets()).toEqual([
      [32, -3],
      [21, 17],
      [-16, 26],
      [-30, 1],
      [-42, -19],
      [-25, -43],
      [10, -33],
      [39, -24],
    ]);
  });
});
