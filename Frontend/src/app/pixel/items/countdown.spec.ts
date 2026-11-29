import { TestBed } from '@angular/core/testing';
import { Countdown, leftBand } from './countdown';

describe('Countdown', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [Countdown] }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const make = () => {
    const fixture = TestBed.createComponent(Countdown);
    fixture.componentRef.setInput('endsOn', '2030-01-01T00:00:00Z');
    fixture.componentRef.setInput('format', (endsOn: string, now: number) => `${endsOn}@${now}`);
    fixture.detectChanges();
    return fixture;
  };

  it('renders exactly what the formatter returns', () => {
    vi.setSystemTime(1000);
    expect(make().nativeElement.textContent).toBe('2030-01-01T00:00:00Z@1000');
  });

  it('ticks once a second', () => {
    vi.setSystemTime(1000);
    const fixture = make();
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('2030-01-01T00:00:00Z@2000');
  });

  it('two countdowns share one timer', () => {
    make();
    make();
    expect(vi.getTimerCount()).toBe(1);
  });

  it('the timer stops when the last countdown is destroyed', () => {
    const a = make();
    const b = make();
    a.destroy();
    expect(vi.getTimerCount()).toBe(1);
    b.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  describe('closing band', () => {
    const ENDS = '2030-01-01T00:00:00Z';

    const makeBefore = (msBefore: number) => {
      vi.setSystemTime(Date.parse(ENDS) - msBefore);
      const fixture = TestBed.createComponent(Countdown);
      fixture.componentRef.setInput('endsOn', ENDS);
      fixture.componentRef.setInput('format', () => 'left');
      fixture.detectChanges();
      return fixture;
    };

    it('turns amber under a minute and red under ten seconds', () => {
      const fixture = makeBefore(45_000);
      expect(fixture.nativeElement.getAttribute('data-left')).toBe('amber');
      vi.advanceTimersByTime(36_000);
      fixture.detectChanges();
      expect(fixture.nativeElement.getAttribute('data-left')).toBe('red');
    });

    it('has no band at ten minutes', () => {
      const fixture = makeBefore(600_000);
      expect(fixture.nativeElement.hasAttribute('data-left')).toBe(false);
    });
  });
});

describe('leftBand', () => {
  it('has no band at a full minute', () => {
    expect(leftBand(60_000)).toBeNull();
  });

  it('is amber from 59999 down to 10000', () => {
    expect(leftBand(59_999)).toBe('amber');
    expect(leftBand(10_000)).toBe('amber');
  });

  it('is red under ten seconds, even past the end', () => {
    expect(leftBand(9_999)).toBe('red');
    expect(leftBand(0)).toBe('red');
    expect(leftBand(-5)).toBe('red');
  });

  it('has no band for an unparsable date', () => {
    expect(leftBand(NaN)).toBeNull();
  });
});
