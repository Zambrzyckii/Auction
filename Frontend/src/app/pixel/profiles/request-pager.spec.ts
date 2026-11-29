import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BUZZ_MS, RequestPager } from './request-pager';
import type * as PagerModule from './request-pager';

@Component({
  imports: [RequestPager],
  template: `<app-request-pager [count]="count()" />`,
})
class Host {
  readonly count = signal(1);
}

describe('RequestPager on plain jsdom', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function render(count: number): void {
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.count.set(count);
    fixture.detectChanges();
  }

  function setCount(count: number): void {
    fixture.componentInstance.count.set(count);
    fixture.detectChanges();
  }

  function advance(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  const host = () => (fixture.nativeElement as HTMLElement).querySelector('app-request-pager')!;

  it('renders one 34 by 20 canvas under an aria-hidden host with no text', () => {
    render(1);
    const canvases = host().querySelectorAll('canvas');
    expect(canvases).toHaveLength(1);
    expect(canvases[0].width).toBe(34);
    expect(canvases[0].height).toBe(20);
    expect(host().getAttribute('aria-hidden')).toBe('true');
    expect(host().textContent).toBe('');
  });

  it('takes the first count as a baseline without a buzz', () => {
    render(1);
    expect(host().hasAttribute('data-buzz')).toBe(false);
    advance(BUZZ_MS * 2);
    expect(host().hasAttribute('data-buzz')).toBe(false);
  });

  it('buzzes with a on growth and clears the buzz after 820 ms', () => {
    render(1);
    setCount(2);
    expect(host().getAttribute('data-buzz')).toBe('a');
    advance(BUZZ_MS - 1);
    expect(host().getAttribute('data-buzz')).toBe('a');
    advance(1);
    expect(host().hasAttribute('data-buzz')).toBe(false);
  });

  it('flips to b when a second growth lands 300 ms after the first', () => {
    render(1);
    setCount(2);
    advance(300);
    setCount(3);
    expect(host().getAttribute('data-buzz')).toBe('b');
    advance(BUZZ_MS - 1);
    expect(host().getAttribute('data-buzz')).toBe('b');
    advance(1);
    expect(host().hasAttribute('data-buzz')).toBe(false);
  });

  it('flips back to a on the third growth', () => {
    render(1);
    setCount(2);
    setCount(3);
    setCount(4);
    expect(host().getAttribute('data-buzz')).toBe('a');
  });

  it.each([
    ['a drop', 2, 1],
    ['an equal count', 2, 2],
  ])('does nothing on %s', (_name, first, next) => {
    render(first);
    setCount(next);
    expect(host().hasAttribute('data-buzz')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('counts a growth after a drop against the lowered count', () => {
    render(3);
    setCount(1);
    setCount(2);
    expect(host().getAttribute('data-buzz')).toBe('a');
  });

  it('does not buzz under reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    render(1);
    setCount(2);
    expect(host().hasAttribute('data-buzz')).toBe(false);
  });

  it('asks for no context while the art cannot run', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    render(1);
    setCount(2);
    advance(BUZZ_MS);
    expect(getContext).not.toHaveBeenCalled();
  });

  it('leaves no timer behind after destroy', () => {
    render(1);
    setCount(2);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

const FILL_UNLIT = '#a7c47f';
const FILL_LIT = '#e2f4bf';

describe('RequestPager on a guarded run', () => {
  let Component: typeof PagerModule.RequestPager;
  let fixture: ComponentFixture<PagerModule.RequestPager>;
  let fills: string[];

  const looseContext = () => {
    const target: Record<string | symbol, unknown> = {};
    return new Proxy(target, {
      get: (t, prop) => (prop in t ? t[prop] : () => undefined),
      set: (t, prop, value) => {
        if (prop === 'fillStyle') fills.push(String(value));
        t[prop] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  };

  beforeAll(() => {
    vi.resetModules();
  });

  afterAll(() => {
    vi.resetModules();
  });

  beforeEach(async () => {
    fills = [];
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(looseContext() as never);
    ({ RequestPager: Component } = await import('./request-pager'));
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function render(count: number): Promise<void> {
    fixture = TestBed.createComponent(Component);
    fixture.componentRef.setInput('count', count);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fills).toContain(FILL_UNLIT);
    });
  }

  function setCount(count: number): void {
    fixture.componentRef.setInput('count', count);
    fixture.detectChanges();
  }

  it('paints the first count unlit', async () => {
    await render(1);
    expect(fills).not.toContain(FILL_LIT);
  });

  it('lights the LCD for 820 ms on growth', async () => {
    await render(1);
    vi.useFakeTimers();
    fills.length = 0;
    setCount(2);
    expect(fills).toContain(FILL_LIT);
    fills.length = 0;
    vi.advanceTimersByTime(BUZZ_MS);
    fixture.detectChanges();
    expect(fills).toContain(FILL_UNLIT);
    expect(fills).not.toContain(FILL_LIT);
  });

  it('lights the LCD under reduced motion without a buzz', async () => {
    await render(1);
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    fills.length = 0;
    setCount(2);
    expect(fills).toContain(FILL_LIT);
    const host = (fixture.nativeElement as HTMLElement).getAttribute('data-buzz');
    expect(host).toBeNull();
    fills.length = 0;
    vi.advanceTimersByTime(BUZZ_MS);
    fixture.detectChanges();
    expect(fills).toContain(FILL_UNLIT);
  });

  it('keeps the LCD unlit on a drop', async () => {
    await render(3);
    fills.length = 0;
    setCount(2);
    expect(fills).not.toContain(FILL_LIT);
  });
});
