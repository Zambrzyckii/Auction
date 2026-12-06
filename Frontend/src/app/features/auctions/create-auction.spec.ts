import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { InventoryItem } from '../../core/api/models';
import { MAX_LEAD_MS, MIN_LEAD_MS } from '../../pixel/auctions/calendar-rules';
import {
  MAX_LEAD_MS as RULES_MAX_LEAD_MS,
  MIN_LEAD_MS as RULES_MIN_LEAD_MS,
} from './auction-rules';
import { CreateAuction } from './create-auction';

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

function item(overrides: Partial<InventoryItem>): InventoryItem {
  return {
    publicItemId: 'id-1',
    name: 'Rusty Sword',
    rarity: 'Common',
    status: 'Available',
    officialPrice: 42,
    ...overrides,
  };
}

describe('CreateAuction', () => {
  let fixture: ComponentFixture<CreateAuction>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreateAuction],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CreateAuction);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the hall navigation and a link back to all lots', () => {
    http.expectOne('/api/inventory').flush([]);
    fixture.detectChanges();
    expect(el().querySelector('app-hall-nav')).not.toBeNull();
    expect(el().querySelector('p.back a')?.getAttribute('href')).toBe('/auctions');
  });

  it('offers only the available items', async () => {
    http
      .expectOne('/api/inventory')
      .flush([
        item({ publicItemId: 'a', name: 'Rusty Sword' }),
        item({ publicItemId: 'b', name: 'Old Shield', status: 'LockedForAuction' }),
      ]);
    await fixture.whenStable();
    const options = [...el().querySelectorAll('option')].map((o) => o.textContent);
    expect(options.some((t) => t?.includes('Rusty Sword'))).toBe(true);
    expect(options.some((t) => t?.includes('Old Shield'))).toBe(false);
  });

  it('puts the display case first in the form', async () => {
    http.expectOne('/api/inventory').flush([item({ publicItemId: 'a' })]);
    await fixture.whenStable();
    expect(el().querySelector('form > app-item-preview:first-child')).not.toBeNull();
  });

  it('does not post while the form is invalid', async () => {
    http.expectOne('/api/inventory').flush([item({})]);
    await fixture.whenStable();
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    http.expectNone('/api/auctions');
  });

  it('posts UTC and navigates to the new auction', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http.expectOne('/api/inventory').flush([item({ publicItemId: 'a' })]);
    await fixture.whenStable();

    const select = el().querySelector('select')!;
    select.value = 'a';
    select.dispatchEvent(new Event('change'));
    select.dispatchEvent(new Event('input'));
    const inputs = el().querySelectorAll('input');
    inputs[0].value = '250';
    inputs[0].dispatchEvent(new Event('input'));
    inputs[1].value = toLocalInput(new Date(Date.now() + 3_600_000));
    inputs[1].dispatchEvent(new Event('input'));
    await fixture.whenStable();
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    const req = http.expectOne('/api/auctions');
    expect(req.request.body.itemId).toBe('a');
    expect(req.request.body.startingPrice).toBe(250);
    expect(String(req.request.body.endsOn)).toMatch(/Z$/);
    req.flush({ publicAuctionId: 'new-id' }, { status: 201, statusText: 'Created' });
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/auctions', 'new-id']));
  });

  it('shows the storeroom with every preset under each item', async () => {
    http
      .expectOne('/api/inventory')
      .flush([item({ publicItemId: 'a', officialPrice: 100 }), item({ publicItemId: 'b' })]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelectorAll('app-storeroom li.slot')).toHaveLength(2);
    expect(el().querySelectorAll('app-storeroom app-hold-button')).toHaveLength(6);
    expect(el().querySelector('form + app-storeroom')).not.toBeNull();
  });

  it('shows the empty storeroom next to the no items text', async () => {
    http.expectOne('/api/inventory').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().textContent).toContain('No available items to list.');
    expect(el().querySelector('app-storeroom')).not.toBeNull();
    expect(el().querySelectorAll('app-storeroom li.slot')).toHaveLength(0);
  });

  it('keeps a form error out of the storeroom', async () => {
    http.expectOne('/api/inventory').flush([item({ publicItemId: 'a' })]);
    await fixture.whenStable();
    fixture.componentInstance['error'].set('Form failed');
    fixture.detectChanges();
    expect(el().querySelector('app-storeroom p.note')).toBeNull();
  });

  it('shows a quick list failure in the storeroom only', async () => {
    http.expectOne('/api/inventory').flush([item({ publicItemId: 'a' })]);
    await fixture.whenStable();
    const done = fixture.componentInstance['quickList']('a', 'long-haul');
    http.expectOne('/api/auctions').flush({ error: 'Nope' }, { status: 400, statusText: 'Bad' });
    await done;
    fixture.detectChanges();
    expect(el().querySelector('app-storeroom p.note')?.textContent).toBe('Nope');
    expect(el().querySelector('form p.error')).toBeNull();
  });

  describe('starting price', () => {
    function priceInput(): HTMLInputElement {
      return el().querySelector<HTMLInputElement>('input[type=number]')!;
    }

    function pick(value: string): void {
      const select = el().querySelector('select')!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
      select.dispatchEvent(new Event('input'));
    }

    beforeEach(async () => {
      http
        .expectOne('/api/inventory')
        .flush([
          item({ publicItemId: 'a', officialPrice: 42 }),
          item({ publicItemId: 'b', name: 'Old Shield', officialPrice: 120 }),
        ]);
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('takes the official price of the picked item', async () => {
      pick('a');
      await fixture.whenStable();
      expect(priceInput().value).toBe('42');
    });

    it('keeps a typed price until the item changes again', async () => {
      pick('a');
      priceInput().value = '250';
      priceInput().dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(priceInput().value).toBe('250');
      pick('b');
      await fixture.whenStable();
      expect(priceInput().value).toBe('120');
    });

    it('follows the price stepper', async () => {
      pick('a');
      await fixture.whenStable();
      const raise = el().querySelector('button[aria-label="Raise the price"]')!;
      raise.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      raise.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }));
      await fixture.whenStable();
      expect(priceInput().value).toBe('43');
    });

    it('leaves the price alone for the empty option', async () => {
      pick('a');
      await fixture.whenStable();
      pick('');
      await fixture.whenStable();
      expect(priceInput().value).toBe('42');
    });
  });

  describe('ends on', () => {
    it('takes the end from the calendar', async () => {
      http.expectOne('/api/inventory').flush([item({ publicItemId: 'a' })]);
      await fixture.whenStable();
      fixture.componentInstance['now'].set(new Date(2026, 11, 6, 12, 0, 30));
      fixture.detectChanges();
      el().querySelector<HTMLButtonElement>('app-date-picker button.open')!.click();
      fixture.detectChanges();
      el().querySelector<HTMLButtonElement>('app-date-picker button.chip')!.click();
      await fixture.whenStable();
      const input = el().querySelector<HTMLInputElement>('input[type=datetime-local]')!;
      expect(input.value).toBe('2026-12-06T13:00');
    });
  });

  describe('item picker', () => {
    function priceInput(): HTMLInputElement {
      return el().querySelector<HTMLInputElement>('input[type=number]')!;
    }

    function bar(): HTMLButtonElement {
      return el().querySelector<HTMLButtonElement>('app-item-picker button.bar')!;
    }

    function rows(): HTMLElement[] {
      return [...el().querySelectorAll<HTMLElement>('app-item-picker [role="option"]')];
    }

    beforeEach(async () => {
      http
        .expectOne('/api/inventory')
        .flush([
          item({ publicItemId: 'a', officialPrice: 42 }),
          item({ publicItemId: 'b', name: 'Old Shield', rarity: 'Rare', officialPrice: 120 }),
          item({ publicItemId: 'c', name: 'Locked', status: 'LockedForAuction' }),
        ]);
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('lists the available items and hides the native select from assistive tech', () => {
      bar().click();
      fixture.detectChanges();
      expect(rows().map((r) => r.querySelector('.name')?.textContent)).toEqual([
        'Rusty Sword',
        'Old Shield',
      ]);
      const select = el().querySelector('select')!;
      expect(select.getAttribute('tabindex')).toBe('-1');
      expect(select.getAttribute('aria-hidden')).toBe('true');
    });

    it('sets the item and the official price on a pick', async () => {
      bar().click();
      fixture.detectChanges();
      rows()[1].click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.componentInstance['createForm'].itemId().value()).toBe('b');
      expect(el().querySelector('select')!.value).toBe('b');
      expect(priceInput().value).toBe('120');
      expect(bar().querySelector('.name')?.textContent).toBe('Old Shield');
      expect(el().querySelector('form p.error')).toBeNull();
    });

    it('keeps the picker in step with the native select', async () => {
      const select = el().querySelector('select')!;
      select.value = 'a';
      select.dispatchEvent(new Event('change'));
      select.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(bar().querySelector('.name')?.textContent).toBe('Rusty Sword');
    });

    it('shows the error after the list closes without a pick', async () => {
      expect(el().textContent).not.toContain('Pick an item to list.');
      bar().click();
      fixture.detectChanges();
      bar().click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(el().querySelector('form p.error')?.textContent).toBe('Pick an item to list.');
    });

    it('shows the error when focus leaves the shut picker without a pick', async () => {
      const outside = document.createElement('button');
      document.body.append(outside);
      bar().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(el().querySelector('form p.error')?.textContent).toBe('Pick an item to list.');
      outside.remove();
    });

    it('submits no request and shows the error when nothing is picked', async () => {
      expect(el().querySelector('form')!.hasAttribute('novalidate')).toBe(true);
      el().querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      fixture.detectChanges();
      http.expectNone('/api/auctions');
      expect(el().querySelector('form p.error')?.textContent).toBe('Pick an item to list.');
    });

    it('shows no error after a pick closes the list', async () => {
      bar().click();
      fixture.detectChanges();
      rows()[0].click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(el().textContent).not.toContain('Pick an item to list.');
    });
  });

  describe('quick list', () => {
    function quickList(itemId: string, presetId: string): Promise<void> {
      return fixture.componentInstance['quickList'](itemId, presetId);
    }

    beforeEach(async () => {
      http.expectOne('/api/inventory').flush([item({ publicItemId: 'a', officialPrice: 250 })]);
      await fixture.whenStable();
    });

    it('posts the preset price and an end time of that many minutes from now', async () => {
      const before = Date.now();
      const done = quickList('a', 'quick-flip');
      const req = http.expectOne('/api/auctions');
      expect(req.request.method).toBe('POST');
      expect(req.request.body.itemId).toBe('a');
      expect(req.request.body.startingPrice).toBe(200);
      const lead = new Date(req.request.body.endsOn).getTime() - before;
      expect(lead).toBeGreaterThanOrEqual(15 * 60_000);
      expect(lead).toBeLessThan(15 * 60_000 + 5000);
      expect(String(req.request.body.endsOn)).toMatch(/Z$/);
      req.flush({ publicAuctionId: 'new-id' }, { status: 201, statusText: 'Created' });
      await done;
    });

    it('is pending until the post returns and then opens the new auction', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const done = quickList('a', 'shop-price');
      expect(fixture.componentInstance['pending']()).toBe(true);
      http
        .expectOne('/api/auctions')
        .flush({ publicAuctionId: 'new-id' }, { status: 201, statusText: 'Created' });
      await done;
      expect(navigate).toHaveBeenCalledWith(['/auctions', 'new-id']);
      expect(fixture.componentInstance['pending']()).toBe(false);
      expect(fixture.componentInstance['quickError']()).toBeNull();
    });

    it('shows the server error, clears pending and stays on the page', async () => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const done = quickList('a', 'long-haul');
      http
        .expectOne('/api/auctions')
        .flush({ error: 'Item is locked' }, { status: 400, statusText: 'Bad Request' });
      await done;
      expect(fixture.componentInstance['quickError']()).toBe('Item is locked');
      expect(fixture.componentInstance['pending']()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('clears an earlier error when it starts', async () => {
      const failed = quickList('a', 'long-haul');
      http.expectOne('/api/auctions').flush({ error: 'Nope' }, { status: 400, statusText: 'Bad' });
      await failed;
      expect(fixture.componentInstance['quickError']()).toBe('Nope');
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const again = quickList('a', 'long-haul');
      expect(fixture.componentInstance['quickError']()).toBeNull();
      http.expectOne('/api/auctions').flush({ publicAuctionId: 'x' });
      await again;
    });

    it('does nothing for a second press while one is pending', async () => {
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const first = quickList('a', 'shop-price');
      await quickList('a', 'quick-flip');
      const req = http.expectOne('/api/auctions');
      expect(req.request.body.startingPrice).toBe(250);
      req.flush({ publicAuctionId: 'new-id' });
      await first;
    });

    it('ignores an unknown item or preset', async () => {
      await quickList('missing', 'shop-price');
      await quickList('a', 'missing');
      http.expectNone('/api/auctions');
      expect(fixture.componentInstance['pending']()).toBe(false);
    });
  });
});

describe('calendar window', () => {
  it('keeps the calendar window equal to the auction rules', () => {
    expect(MIN_LEAD_MS).toBe(RULES_MIN_LEAD_MS);
    expect(MAX_LEAD_MS).toBe(RULES_MAX_LEAD_MS);
  });
});
