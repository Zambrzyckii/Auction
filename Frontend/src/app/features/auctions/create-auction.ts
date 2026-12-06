import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  FormField,
  form,
  minDateError,
  minError,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/api/api-error';
import { InventoryItem } from '../../core/api/models';
import { DatePicker } from '../../pixel/auctions/date-picker';
import { HallNav } from '../../pixel/auctions/hall-nav';
import { ItemPicker, PickerItem } from '../../pixel/auctions/item-picker';
import { PriceStepper } from '../../pixel/auctions/price-stepper';
import { ItemPreview } from '../../pixel/items/item-preview';
import { Storeroom, StoreroomItem, StoreroomPick } from '../../pixel/storeroom/storeroom';
import { QUICK_LIST, endsOnUtc, quickListing, quickPrice } from './auction-rules';

const NOW_REFRESH_MS = 15_000;

@Component({
  selector: 'app-create-auction',
  imports: [
    DatePicker,
    FormField,
    ItemPicker,
    ItemPreview,
    HallNav,
    PriceStepper,
    RouterLink,
    Storeroom,
  ],
  templateUrl: './create-auction.html',
})
export class CreateAuction {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  protected readonly error = signal<string | null>(null);
  protected readonly quickError = signal<string | null>(null);
  protected readonly pending = signal(false);
  protected readonly now = signal(new Date());
  protected readonly items = signal<InventoryItem[] | null>(null);

  protected readonly presets = QUICK_LIST;
  protected readonly shelf = computed<StoreroomItem[]>(() =>
    (this.items() ?? []).map((item) => ({
      itemId: item.publicItemId,
      name: item.name,
      rarity: item.rarity,
      officialPrice: item.officialPrice,
      prices: Object.fromEntries(
        QUICK_LIST.map((preset) => [preset.id, quickPrice(preset, item.officialPrice)]),
      ),
    })),
  );

  protected readonly pickerItems = computed<PickerItem[]>(() =>
    (this.items() ?? []).map((item) => ({
      itemId: item.publicItemId,
      name: item.name,
      rarity: item.rarity,
      officialPrice: item.officialPrice,
    })),
  );

  private readonly model = signal({ itemId: '', startingPrice: 1, endsOn: '' });
  protected readonly createForm = form(this.model, (path) => {
    required(path.itemId);
    validate(path.startingPrice, ({ value }) => (value() > 0 ? undefined : minError(0)));
    required(path.endsOn);
    validate(path.endsOn, ({ value }) =>
      value() === '' || endsOnUtc(value()) !== null ? undefined : minDateError(new Date()),
    );
  });

  constructor() {
    const clock = setInterval(() => this.now.set(new Date()), NOW_REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));
    this.http.get<InventoryItem[]>('/api/inventory').subscribe({
      next: (all) => this.items.set(all.filter((i) => i.status === 'Available')),
      error: (err: unknown) => this.error.set(toApiError(err).message),
    });
  }

  protected onItemChange(event: Event): void {
    this.applyOfficialPrice((event.target as HTMLSelectElement).value);
  }

  protected pickItem(itemId: string): void {
    this.createForm.itemId().value.set(itemId);
    this.applyOfficialPrice(itemId);
  }

  protected touchItem(): void {
    this.createForm.itemId().markAsTouched();
  }

  protected setEnds(value: string): void {
    this.createForm.endsOn().value.set(value);
  }

  protected setPrice(price: number): void {
    this.createForm.startingPrice().value.set(price);
  }

  protected onPick(pick: StoreroomPick): void {
    void this.quickList(pick.itemId, pick.presetId);
  }

  protected async quickList(itemId: string, presetId: string): Promise<void> {
    const item = this.items()?.find((i) => i.publicItemId === itemId);
    const preset = QUICK_LIST.find((p) => p.id === presetId);
    if (this.pending() || item === undefined || preset === undefined) {
      return;
    }
    this.quickError.set(null);
    this.pending.set(true);
    try {
      const { startingPrice, endsOn } = quickListing(preset, item.officialPrice, new Date());
      const response = await firstValueFrom(
        this.http.post<{ publicAuctionId: string }>('/api/auctions', {
          itemId,
          startingPrice,
          endsOn,
        }),
      );
      await this.router.navigate(['/auctions', response.publicAuctionId]);
    } catch (err) {
      this.quickError.set(toApiError(err).message);
    } finally {
      this.pending.set(false);
    }
  }

  protected async submitForm(): Promise<void> {
    await submit(this.createForm, async () => {
      this.error.set(null);
      this.pending.set(true);
      try {
        const { itemId, startingPrice, endsOn } = this.model();
        const response = await firstValueFrom(
          this.http.post<{ publicAuctionId: string }>('/api/auctions', {
            itemId,
            startingPrice,
            endsOn: endsOnUtc(endsOn),
          }),
        );
        await this.router.navigate(['/auctions', response.publicAuctionId]);
      } catch (err) {
        this.error.set(toApiError(err).message);
      } finally {
        this.pending.set(false);
      }
    });
  }

  private applyOfficialPrice(itemId: string): void {
    const item = this.items()?.find((i) => i.publicItemId === itemId);
    if (item !== undefined) {
      this.createForm.startingPrice().value.set(item.officialPrice);
    }
  }
}
