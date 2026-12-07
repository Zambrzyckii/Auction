import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePicker } from './date-picker';

const NOW = new Date(2026, 11, 6, 12, 0, 30);

describe('DatePicker', () => {
  let fixture: ComponentFixture<DatePicker>;
  let emitted: string[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [DatePicker] }).compileComponents();
    fixture = TestBed.createComponent(DatePicker);
    fixture.componentRef.setInput('now', NOW);
    fixture.componentRef.setInput('value', '');
    emitted = [];
    fixture.componentInstance.change.subscribe((v) => emitted.push(v));
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function openButton(): HTMLButtonElement {
    return root().querySelector<HTMLButtonElement>('button.open')!;
  }

  function pop(): HTMLElement | null {
    return root().querySelector('.pop');
  }

  function days(): HTMLButtonElement[] {
    return [...root().querySelectorAll<HTMLButtonElement>('button.day')];
  }

  function day(label: string): HTMLButtonElement {
    return days().find((d) => d.getAttribute('aria-label')?.includes(label))!;
  }

  function byLabel(label: string): HTMLButtonElement {
    return root().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  }

  async function open(): Promise<void> {
    openButton().click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function key(target: HTMLElement, name: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: name });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  it('starts closed and opens a dialog from the calendar button', async () => {
    expect(pop()).toBeNull();
    expect(openButton().getAttribute('aria-expanded')).toBe('false');
    await open();
    expect(pop()?.getAttribute('role')).toBe('dialog');
    expect(openButton().getAttribute('aria-expanded')).toBe('true');
    expect(days()).toHaveLength(42);
    expect(root().querySelector('.month')?.textContent).toBe('December 2026');
    expect([...root().querySelectorAll('.weekdays span')].map((s) => s.textContent)[0]).toBe('Mo');
  });

  it('greys the days outside the window and ignores a press on them', async () => {
    await open();
    expect(day('Saturday, 5 December').getAttribute('aria-disabled')).toBe('true');
    expect(day('Sunday, 6 December').getAttribute('aria-disabled')).toBeNull();
    day('Saturday, 5 December').click();
    expect(emitted).toEqual([]);
    byLabel('Next month').click();
    fixture.detectChanges();
    expect(root().querySelector('.month')?.textContent).toBe('January 2027');
    expect(day('Tuesday, 5 January').getAttribute('aria-disabled')).toBeNull();
    expect(day('Wednesday, 6 January').getAttribute('aria-disabled')).toBe('true');
  });

  it('pages months back and forth', async () => {
    await open();
    byLabel('Next month').click();
    byLabel('Next month').click();
    fixture.detectChanges();
    expect(root().querySelector('.month')?.textContent).toBe('February 2027');
    byLabel('Previous month').click();
    byLabel('Previous month').click();
    byLabel('Previous month').click();
    fixture.detectChanges();
    expect(root().querySelector('.month')?.textContent).toBe('November 2026');
  });

  it('picks a day and keeps the chosen time as a datetime-local string', async () => {
    fixture.componentRef.setInput('value', '2026-12-07T09:30');
    fixture.detectChanges();
    await open();
    expect(day('Monday, 7 December').getAttribute('aria-current')).toBe('date');
    expect(days().filter((d) => d.hasAttribute('aria-pressed'))).toHaveLength(0);
    expect(days().filter((d) => d.getAttribute('aria-current') === 'date')).toHaveLength(1);
    day('Wednesday, 9 December').click();
    expect(emitted).toEqual(['2026-12-09T09:30']);
  });

  it('uses a time an hour from now when nothing is picked yet', async () => {
    await open();
    day('Wednesday, 9 December').click();
    expect(emitted).toEqual(['2026-12-09T13:00']);
  });

  it('moves a pick on today into the window', async () => {
    fixture.componentRef.setInput('value', '2026-12-07T09:30');
    fixture.detectChanges();
    await open();
    day('Sunday, 6 December').click();
    expect(emitted).toEqual(['2026-12-06T12:03']);
  });

  it('counts the quick buttons from now', async () => {
    await open();
    const chips = [...root().querySelectorAll<HTMLButtonElement>('button.chip')];
    expect(chips.map((c) => c.textContent?.trim())).toEqual(['+1 h', '+6 h', '+24 h', '+3 d']);
    chips.forEach((chip) => chip.click());
    expect(emitted).toEqual([
      '2026-12-06T13:00',
      '2026-12-06T18:00',
      '2026-12-07T12:00',
      '2026-12-09T12:00',
    ]);
  });

  it('steps the hour and the minutes of the picked time', async () => {
    fixture.componentRef.setInput('value', '2026-12-08T09:58');
    fixture.detectChanges();
    await open();
    expect(root().querySelectorAll('output.value')[0].textContent).toBe('09');
    byLabel('Later hour').click();
    byLabel('Earlier hour').click();
    byLabel('Later minutes').click();
    byLabel('Earlier minutes').click();
    expect(emitted).toEqual([
      '2026-12-08T10:58',
      '2026-12-08T08:58',
      '2026-12-08T10:03',
      '2026-12-08T09:53',
    ]);
  });

  it('carries an hour step over midnight into the next day', async () => {
    fixture.componentRef.setInput('value', '2026-12-08T23:30');
    fixture.detectChanges();
    await open();
    byLabel('Later hour').click();
    expect(emitted).toEqual(['2026-12-09T00:30']);
  });

  it('carries a minute step into the next hour and back', async () => {
    fixture.componentRef.setInput('value', '2026-12-08T23:58');
    fixture.detectChanges();
    await open();
    byLabel('Later minutes').click();
    expect(emitted).toEqual(['2026-12-09T00:03']);
    fixture.componentRef.setInput('value', '2026-12-09T00:02');
    fixture.detectChanges();
    byLabel('Earlier minutes').click();
    expect(emitted).toEqual(['2026-12-09T00:03', '2026-12-08T23:57']);
  });

  it('moves the focused day with the arrow keys and picks it with Enter', async () => {
    fixture.componentRef.setInput('value', '2026-12-08T09:30');
    fixture.detectChanges();
    await open();
    expect(document.activeElement).toBe(day('Tuesday, 8 December'));
    expect(key(day('Tuesday, 8 December'), 'ArrowRight').defaultPrevented).toBe(true);
    await fixture.whenStable();
    expect(document.activeElement).toBe(day('Wednesday, 9 December'));
    key(day('Wednesday, 9 December'), 'ArrowDown');
    await fixture.whenStable();
    expect(document.activeElement).toBe(day('Wednesday, 16 December'));
    key(day('Wednesday, 16 December'), 'ArrowLeft');
    key(day('Tuesday, 15 December'), 'ArrowUp');
    await fixture.whenStable();
    expect(document.activeElement).toBe(day('Tuesday, 8 December'));
    key(day('Tuesday, 8 December'), 'ArrowRight');
    key(day('Wednesday, 9 December'), 'Enter');
    expect(emitted).toEqual(['2026-12-09T09:30']);
  });

  it('stays open when a key move replaces the focused day button', async () => {
    fixture.componentRef.setInput('value', '2026-12-31T09:30');
    fixture.detectChanges();
    await open();
    const old = day('Thursday, 31 December');
    key(old, 'ArrowRight');
    old.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(pop()).not.toBeNull();
  });

  it('turns the page when a key move leaves the month', async () => {
    fixture.componentRef.setInput('value', '2026-12-31T09:30');
    fixture.detectChanges();
    await open();
    key(day('Thursday, 31 December'), 'ArrowRight');
    await fixture.whenStable();
    expect(root().querySelector('.month')?.textContent).toBe('January 2027');
    expect(document.activeElement).toBe(day('Friday, 1 January'));
  });

  it('keeps one day in the tab order', async () => {
    await open();
    expect(days().filter((d) => d.tabIndex === 0)).toHaveLength(1);
  });

  it('closes on Done and returns focus to the calendar button', async () => {
    await open();
    root().querySelector<HTMLButtonElement>('button.done')!.click();
    fixture.detectChanges();
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(openButton());
  });

  it('closes on Escape and returns focus to the calendar button', async () => {
    await open();
    key(day('Sunday, 6 December'), 'Escape');
    expect(pop()).toBeNull();
    expect(document.activeElement).toBe(openButton());
  });

  it('closes on a press outside and keeps its place on a press inside', async () => {
    await open();
    day('Sunday, 6 December').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(pop()).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(pop()).toBeNull();
  });

  function focusOut(relatedTarget: Element | null): void {
    day('Sunday, 6 December').dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget }),
    );
    fixture.detectChanges();
  }

  it('closes without moving focus when focus leaves for an outside element', async () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    await open();
    focusOut(outside);
    expect(pop()).toBeNull();
    expect(document.activeElement).not.toBe(openButton());
    outside.remove();
  });

  it('stays open when focus moves inside the host', async () => {
    await open();
    focusOut(byLabel('Next month'));
    expect(pop()).not.toBeNull();
  });

  it('stays open on a null focus target while the active element is inside', async () => {
    await open();
    expect(root().contains(document.activeElement)).toBe(true);
    focusOut(null);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(pop()).not.toBeNull();
  });

  it('closes on a null focus target when the active element is outside', async () => {
    await open();
    (document.activeElement as HTMLElement).blur();
    focusOut(null);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(pop()).toBeNull();
  });

  it('toggles from the calendar button', async () => {
    await open();
    openButton().click();
    fixture.detectChanges();
    expect(pop()).toBeNull();
  });
});
