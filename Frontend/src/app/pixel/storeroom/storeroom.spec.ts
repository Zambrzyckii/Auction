import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HOLD_MS } from '../auctions/fast-bid';
import { Storeroom, StoreroomItem, StoreroomPick, StoreroomPreset } from './storeroom';

const PRESETS: StoreroomPreset[] = [
  { id: 'shop-price', label: 'Shop price · 1 h' },
  { id: 'quick-flip', label: 'Quick flip · 15 min' },
  { id: 'long-haul', label: 'Long haul · 24 h' },
];

function item(id: string, name: string, officialPrice: number): StoreroomItem {
  return {
    itemId: id,
    name,
    rarity: 'Rare',
    officialPrice,
    prices: { 'shop-price': officialPrice, 'quick-flip': officialPrice * 0.8, 'long-haul': 99 },
  };
}

describe('Storeroom', () => {
  let fixture: ComponentFixture<Storeroom>;
  let picks: StoreroomPick[];

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [Storeroom] }).compileComponents();
    fixture = TestBed.createComponent(Storeroom);
    fixture.componentRef.setInput('presets', PRESETS);
    fixture.componentRef.setInput('items', [
      item('a', 'Old Shield', 100),
      item('b', 'Gold Ring', 50),
    ]);
    picks = [];
    fixture.componentInstance.pick.subscribe((p) => picks.push(p));
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function buttons(): HTMLButtonElement[] {
    return [...root().querySelectorAll<HTMLButtonElement>('app-hold-button button')];
  }

  function hold(button: HTMLButtonElement): void {
    button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    fixture.detectChanges();
    vi.advanceTimersByTime(HOLD_MS);
    fixture.detectChanges();
  }

  it('renders one slot per item with its tile, name, rarity and official price', () => {
    const slots = root().querySelectorAll('li.slot');
    expect(slots).toHaveLength(2);
    expect(slots[0].querySelector('app-item-tile')).not.toBeNull();
    expect(slots[0].querySelector('.name')?.textContent).toBe('Old Shield');
    expect(slots[0].querySelector('.rarity')?.textContent).toBe('Rare');
    expect(slots[0].querySelector('.price')?.textContent).toContain('$100');
  });

  it('renders three preset buttons per slot with their labels and prices', () => {
    const first = root().querySelectorAll('li.slot')[0];
    const labels = [...first.querySelectorAll('.hb-label')].map((l) => l.textContent);
    const prices = [...first.querySelectorAll('.hb-detail')].map((l) => l.textContent);
    expect(labels).toEqual(PRESETS.map((p) => p.label));
    expect(prices).toEqual(['$100', '$80', '$99']);
    expect(buttons()).toHaveLength(6);
  });

  it('emits the item and preset after a hold', () => {
    hold(buttons()[4]);
    expect(picks).toEqual([{ itemId: 'b', presetId: 'quick-flip' }]);
  });

  it('emits only one pick when two holds finish in the same tick', () => {
    const [first, second] = [buttons()[0], buttons()[3]];
    first.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    second.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    vi.advanceTimersByTime(HOLD_MS);
    fixture.detectChanges();
    expect(picks).toEqual([{ itemId: 'a', presetId: 'shop-price' }]);
  });

  it('lets a new pick through once the earlier one is settled', () => {
    hold(buttons()[0]);
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    fixture.componentRef.setInput('pending', false);
    fixture.detectChanges();
    hold(buttons()[3]);
    expect(picks).toHaveLength(2);
  });

  it('captions each board with the hold hint that its buttons reference', () => {
    const board = root().querySelectorAll('.board')[0];
    const note = board.querySelector('.hold-note')!;
    expect(note.textContent).toBe('Hold to list');
    const buttonsOf = [...board.querySelectorAll('app-hold-button button')];
    expect(buttonsOf).toHaveLength(3);
    for (const button of buttonsOf) {
      expect(button.getAttribute('aria-describedby')).toBe(note.id);
    }
    expect(root().querySelectorAll('.hold-note')[1].id).not.toBe(note.id);
  });

  it('shows empty shelves and the empty note without items', () => {
    fixture.componentRef.setInput('items', []);
    fixture.detectChanges();
    expect(root().querySelectorAll('li.slot')).toHaveLength(0);
    expect(root().querySelector('.shelves')).not.toBeNull();
    expect(root().querySelector('.sr')?.textContent).toContain('empty');
  });

  it('disables every button while pending and marks only the chosen one', () => {
    hold(buttons()[1]);
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    expect(buttons().every((b) => b.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(buttons().map((b) => b.getAttribute('aria-busy'))).toEqual([
      null,
      'true',
      null,
      null,
      null,
      null,
    ]);
    hold(buttons()[2]);
    expect(picks).toHaveLength(1);
  });

  it('shows the message as an alert', () => {
    expect(root().querySelector('p.note')).toBeNull();
    fixture.componentRef.setInput('message', 'The item is locked.');
    fixture.detectChanges();
    expect(root().querySelector('p.note')?.getAttribute('role')).toBe('alert');
    expect(root().querySelector('p.note')?.textContent).toBe('The item is locked.');
  });

  it('paints nothing where there is no canvas', () => {
    expect(root().querySelector('canvas.wall')).not.toBeNull();
    expect(root().querySelector('.shelves')?.getAttribute('style') ?? '').not.toContain(
      '--per-row',
    );
  });
});
