import { DecimalPipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ItemTile } from '../items/item-tile';

export interface PickerItem {
  readonly itemId: string;
  readonly name: string;
  readonly rarity: string;
  readonly officialPrice: number;
}

const TYPEAHEAD_MS = 600;
let nextPickerId = 0;

@Component({
  selector: 'app-item-picker',
  imports: [DecimalPipe, ItemTile],
  host: {
    '(keydown.escape)': 'close()',
    '(focusout)': 'focusOut($event)',
    '(document:pointerdown)': 'outside($event)',
  },
  templateUrl: './item-picker.html',
  styleUrl: './item-picker.scss',
})
export class ItemPicker {
  readonly items = input<readonly PickerItem[]>([]);
  readonly value = input('');
  readonly label = input('Item');
  readonly change = output<string>();
  readonly closed = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly uid = `item-picker-${nextPickerId++}`;
  private typed = '';
  private typedTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly listId = `${this.uid}-list`;
  protected readonly open = signal(false);
  protected readonly active = signal(0);
  protected readonly picked = computed(
    () => this.items().find((item) => item.itemId === this.value()) ?? null,
  );
  protected readonly options = computed(() =>
    this.items().map((item, index) => ({
      item,
      id: `${this.uid}-option-${index}`,
      selected: item.itemId === this.value(),
      active: index === this.active(),
    })),
  );
  protected readonly activeId = computed(() =>
    this.open() ? (this.options()[this.active()]?.id ?? null) : null,
  );

  protected toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    this.show(this.items().findIndex((item) => item.itemId === this.value()));
  }

  protected close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.closed.emit();
  }

  protected outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  protected focusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next !== null) {
      if (!this.host.nativeElement.contains(next)) this.leave();
      return;
    }
    setTimeout(() => {
      if (!this.host.nativeElement.contains(document.activeElement)) this.leave();
    });
  }

  protected holdFocus(event: Event): void {
    event.preventDefault();
  }

  protected hover(index: number): void {
    this.active.set(index);
  }

  protected pick(index: number): void {
    const item = this.items()[index];
    if (item !== undefined && item.itemId !== this.value()) this.change.emit(item.itemId);
    this.close();
  }

  protected keyUp(event: KeyboardEvent): void {
    if (event.key === ' ') event.preventDefault();
  }

  protected keyDown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab') {
      if (this.open()) this.pick(this.active());
      return;
    }
    const target = this.target(event.key);
    if (target !== null) {
      event.preventDefault();
      this.go(target);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (this.open()) this.pick(this.active());
      else this.toggle();
      return;
    }
    if (event.key.length === 1) {
      event.preventDefault();
      this.typeahead(event.key.toLowerCase());
    }
  }

  private leave(): void {
    if (this.open()) this.close();
    else this.closed.emit();
  }

  private target(key: string): number | null {
    const last = this.items().length - 1;
    switch (key) {
      case 'ArrowDown':
        return this.open() ? Math.min(this.active() + 1, last) : this.start();
      case 'ArrowUp':
        return this.open() ? Math.max(this.active() - 1, 0) : this.start();
      case 'Home':
        return 0;
      case 'End':
        return Math.max(last, 0);
      default:
        return null;
    }
  }

  private start(): number {
    return Math.max(
      this.items().findIndex((item) => item.itemId === this.value()),
      0,
    );
  }

  private go(index: number): void {
    if (this.open()) {
      this.active.set(index);
      this.reveal();
      return;
    }
    this.show(index);
  }

  private show(index: number): void {
    this.active.set(Math.max(index, 0));
    this.open.set(true);
    this.reveal(true);
  }

  private typeahead(char: string): void {
    clearTimeout(this.typedTimer);
    this.typed += char;
    this.typedTimer = setTimeout(() => (this.typed = ''), TYPEAHEAD_MS);
    const names = this.items().map((item) => item.name.toLowerCase());
    const cycle = this.typed.split('').every((c) => c === char);
    const query = cycle ? char : this.typed;
    const from = this.open() ? this.active() + (cycle ? 1 : 0) : this.start();
    for (let step = 0; step < names.length; step++) {
      const index = (from + step) % names.length;
      if (names[index].startsWith(query)) {
        this.go(index);
        return;
      }
    }
  }

  private reveal(opening = false): void {
    afterNextRender(
      () => {
        const id = this.activeId();
        const root = this.host.nativeElement;
        if (opening) root.querySelector('.pop')?.scrollIntoView?.({ block: 'nearest' });
        const row = id === null ? null : root.querySelector<HTMLElement>(`[id="${id}"]`);
        row?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }
}
