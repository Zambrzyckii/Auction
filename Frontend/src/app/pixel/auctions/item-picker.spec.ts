import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ItemPicker, PickerItem } from './item-picker';

const ITEMS: PickerItem[] = [
  { itemId: 'a', name: 'Rusty Sword', rarity: 'Common', officialPrice: 42 },
  { itemId: 'b', name: 'Old Shield', rarity: 'Rare', officialPrice: 1200 },
  { itemId: 'c', name: 'Oak Staff', rarity: 'Epic', officialPrice: 300 },
  { itemId: 'd', name: 'Royal Crown', rarity: 'Legendary', officialPrice: 9000 },
];

describe('ItemPicker', () => {
  let fixture: ComponentFixture<ItemPicker>;
  let changes: string[];
  let closes: number;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ItemPicker] }).compileComponents();
    fixture = TestBed.createComponent(ItemPicker);
    fixture.componentRef.setInput('items', ITEMS);
    fixture.componentRef.setInput('value', '');
    changes = [];
    closes = 0;
    fixture.componentInstance.change.subscribe((v) => changes.push(v));
    fixture.componentInstance.closed.subscribe(() => closes++);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function bar(): HTMLButtonElement {
    return root().querySelector<HTMLButtonElement>('button.bar')!;
  }

  function list(): HTMLElement | null {
    return root().querySelector('[role="listbox"]');
  }

  function rows(): HTMLElement[] {
    return [...root().querySelectorAll<HTMLElement>('[role="option"]')];
  }

  function activeRow(): HTMLElement | undefined {
    return rows().find((row) => row.id === bar().getAttribute('aria-activedescendant'));
  }

  function setValue(value: string): void {
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
  }

  function open(): void {
    bar().focus();
    bar().click();
    fixture.detectChanges();
  }

  function key(name: string, target: HTMLElement = bar()): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: name });
    target.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  it('renders an empty slot and the hint with nothing picked', () => {
    expect(bar().textContent).toContain('Choose an item');
    expect(bar().querySelector('app-item-tile')).toBeNull();
    expect(bar().querySelector('.empty')).not.toBeNull();
    expect(bar().querySelector('.rarity')).toBeNull();
  });

  it('renders the picked tile, name, rarity chip and price in the bar', () => {
    setValue('b');
    expect(bar().querySelector('app-item-tile')).not.toBeNull();
    expect(bar().querySelector('.name')?.textContent).toBe('Old Shield');
    expect(bar().querySelector('.rarity')?.textContent).toBe('Rare');
    expect(bar().querySelector('.rarity')?.getAttribute('data-rarity')).toBe('Rare');
    expect(bar().querySelector('.price')?.textContent).toBe('$1,200');
    expect(bar().textContent).not.toContain('Choose an item');
  });

  it('exposes the combobox role and the label as its name', () => {
    expect(bar().getAttribute('role')).toBe('combobox');
    expect(bar().getAttribute('aria-label')).toBe('Item');
    fixture.componentRef.setInput('label', 'Thing');
    fixture.detectChanges();
    expect(bar().getAttribute('aria-label')).toBe('Thing');
  });

  it('starts closed with aria-expanded false and no list', () => {
    expect(list()).toBeNull();
    expect(bar().getAttribute('aria-expanded')).toBe('false');
    expect(bar().getAttribute('aria-controls')).toBeNull();
    expect(bar().getAttribute('aria-activedescendant')).toBeNull();
  });

  it('opens a listbox with one option per item and the aria wiring', () => {
    open();
    expect(list()?.getAttribute('aria-label')).toBe('Item');
    expect(rows()).toHaveLength(4);
    expect(bar().getAttribute('aria-expanded')).toBe('true');
    expect(bar().getAttribute('aria-controls')).toBe(list()!.id);
    expect(activeRow()).toBe(rows()[0]);
    expect(rows()[1].querySelector('.name')?.textContent).toBe('Old Shield');
    expect(rows()[1].querySelector('.rarity')?.textContent).toBe('Rare');
    expect(rows()[1].querySelector('.price')?.textContent).toBe('$1,200');
    expect(rows()[1].querySelector('app-item-tile')).not.toBeNull();
  });

  it('marks the picked row selected and makes it the active one on open', () => {
    setValue('c');
    open();
    expect(rows().map((r) => r.getAttribute('aria-selected'))).toEqual([
      'false',
      'false',
      'true',
      'false',
    ]);
    expect(activeRow()).toBe(rows()[2]);
  });

  it('closes on a second click on the bar and reports closed', () => {
    open();
    bar().click();
    fixture.detectChanges();
    expect(list()).toBeNull();
    expect(closes).toBe(1);
    expect(changes).toEqual([]);
  });

  it('picks a row by click, emits its id and closes', () => {
    open();
    rows()[1].click();
    fixture.detectChanges();
    expect(changes).toEqual(['b']);
    expect(list()).toBeNull();
    expect(closes).toBe(1);
  });

  it('does not emit change when the picked row is clicked again', () => {
    setValue('b');
    open();
    rows()[1].click();
    fixture.detectChanges();
    expect(changes).toEqual([]);
    expect(closes).toBe(1);
  });

  it('moves the active option with the arrow keys and stops at both ends', () => {
    open();
    key('ArrowDown');
    expect(activeRow()).toBe(rows()[1]);
    key('ArrowDown');
    key('ArrowDown');
    key('ArrowDown');
    expect(activeRow()).toBe(rows()[3]);
    key('ArrowUp');
    expect(activeRow()).toBe(rows()[2]);
    key('ArrowUp');
    key('ArrowUp');
    key('ArrowUp');
    expect(activeRow()).toBe(rows()[0]);
    expect(key('ArrowDown').defaultPrevented).toBe(true);
  });

  it('jumps with Home and End', () => {
    open();
    key('End');
    expect(activeRow()).toBe(rows()[3]);
    key('Home');
    expect(activeRow()).toBe(rows()[0]);
  });

  it('keeps focus on the bar while navigating', () => {
    open();
    key('ArrowDown');
    expect(document.activeElement).toBe(bar());
  });

  it('opens from the closed bar with Down, Up, Enter and Space', () => {
    for (const name of ['ArrowDown', 'ArrowUp', 'Enter', ' ']) {
      key(name);
      expect(list(), name).not.toBeNull();
      key('Escape');
      expect(list(), name).toBeNull();
    }
  });

  it('opens at the picked option from the closed bar', () => {
    setValue('c');
    key('ArrowDown');
    expect(activeRow()).toBe(rows()[2]);
  });

  it('opens on the first and last option with Home and End from the closed bar', () => {
    key('End');
    expect(activeRow()).toBe(rows()[3]);
    key('Escape');
    key('Home');
    expect(activeRow()).toBe(rows()[0]);
  });

  it('picks the active option with Enter and closes', () => {
    open();
    key('ArrowDown');
    key('Enter');
    expect(changes).toEqual(['b']);
    expect(list()).toBeNull();
    expect(closes).toBe(1);
  });

  it('picks the active option with Space and closes', () => {
    open();
    key('End');
    key(' ');
    expect(changes).toEqual(['d']);
    expect(list()).toBeNull();
  });

  it('stops the key up of Space from clicking the bar again', () => {
    const event = new KeyboardEvent('keyup', { bubbles: true, cancelable: true, key: ' ' });
    bar().dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('closes on Escape without picking', () => {
    open();
    key('ArrowDown');
    key('Escape');
    expect(list()).toBeNull();
    expect(changes).toEqual([]);
    expect(closes).toBe(1);
    expect(document.activeElement).toBe(bar());
  });

  it('picks the active option on Tab, closes and lets the key through', () => {
    open();
    key('ArrowDown');
    key('ArrowDown');
    const event = key('Tab');
    expect(event.defaultPrevented).toBe(false);
    expect(changes).toEqual(['c']);
    expect(list()).toBeNull();
    expect(closes).toBe(1);
  });

  it('closes on Tab without a change when the active option is already picked', () => {
    setValue('a');
    open();
    key('Tab');
    expect(changes).toEqual([]);
    expect(closes).toBe(1);
  });

  it('jumps by first letters with typeahead', () => {
    open();
    key('r');
    expect(activeRow()).toBe(rows()[3]);
  });

  it('cycles between options sharing a first letter on a repeated key', () => {
    open();
    key('o');
    expect(activeRow()).toBe(rows()[1]);
    key('o');
    expect(activeRow()).toBe(rows()[2]);
    key('o');
    expect(activeRow()).toBe(rows()[1]);
  });

  it('narrows the match with a longer prefix and ignores a miss', () => {
    open();
    key('o');
    expect(activeRow()).toBe(rows()[1]);
    key('a');
    expect(activeRow()).toBe(rows()[2]);
    key('z');
    expect(activeRow()).toBe(rows()[2]);
  });

  it('forgets the typed letters after the pause', () => {
    vi.useFakeTimers();
    try {
      open();
      key('o');
      expect(activeRow()).toBe(rows()[1]);
      vi.advanceTimersByTime(700);
      key('r');
      expect(activeRow()).toBe(rows()[3]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the list on typeahead from the closed bar', () => {
    key('o');
    expect(list()).not.toBeNull();
    expect(activeRow()).toBe(rows()[1]);
  });

  it('ignores keys with a modifier', () => {
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'ArrowDown',
      ctrlKey: true,
    });
    bar().dispatchEvent(event);
    fixture.detectChanges();
    expect(list()).toBeNull();
    expect(event.defaultPrevented).toBe(false);
  });

  it('moves the active option with the pointer', () => {
    open();
    rows()[2].dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    fixture.detectChanges();
    expect(activeRow()).toBe(rows()[2]);
  });

  it('keeps focus on the bar when the list is pressed', () => {
    open();
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    rows()[1].dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });

  it('closes on a press outside and keeps its place on a press inside', () => {
    open();
    rows()[1].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(list()).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(list()).toBeNull();
    expect(closes).toBe(1);
    expect(changes).toEqual([]);
  });

  function focusOut(relatedTarget: Element | null): void {
    bar().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget }));
    fixture.detectChanges();
  }

  it('closes when focus leaves for an outside element', () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    open();
    focusOut(outside);
    expect(list()).toBeNull();
    expect(closes).toBe(1);
    outside.remove();
  });

  it('reports closed when focus leaves for an outside element while the list is shut', () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    focusOut(outside);
    expect(closes).toBe(1);
    expect(changes).toEqual([]);
    outside.remove();
  });

  it('reports nothing when focus moves inside the host while the list is shut', () => {
    focusOut(bar());
    expect(closes).toBe(0);
  });

  it('reports closed on a null focus target when the focus is outside while shut', async () => {
    bar().blur();
    focusOut(null);
    await new Promise((resolve) => setTimeout(resolve));
    expect(closes).toBe(1);
  });

  it('stays quiet on a null focus target while the bar keeps focus and the list is shut', async () => {
    bar().focus();
    focusOut(null);
    await new Promise((resolve) => setTimeout(resolve));
    expect(closes).toBe(0);
  });

  it('stays open when focus moves inside the host', () => {
    open();
    focusOut(rows()[0]);
    expect(list()).not.toBeNull();
  });

  it('stays open on a null focus target while the bar keeps focus', async () => {
    open();
    focusOut(null);
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(list()).not.toBeNull();
  });

  it('closes on a null focus target when the focus is outside', async () => {
    open();
    bar().blur();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    expect(list()).toBeNull();
    expect(closes).toBe(1);
  });

  it('survives an empty list', () => {
    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();
    open();
    expect(rows()).toHaveLength(0);
    expect(bar().getAttribute('aria-activedescendant')).toBeNull();
    key('Enter');
    expect(changes).toEqual([]);
    expect(list()).toBeNull();
  });
});
