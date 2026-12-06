import { DecimalPipe } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ItemTile } from '../items/item-tile';
import { fontsReady } from '../street/fonts';
import { HoldButton } from './hold-button';
import { RoomLayout, roomLayout } from './storeroom-layout';

export interface StoreroomItem {
  readonly itemId: string;
  readonly name: string;
  readonly rarity: string;
  readonly officialPrice: number;
  readonly prices: Readonly<Record<string, number>>;
}

export interface StoreroomPreset {
  readonly id: string;
  readonly label: string;
}

export interface StoreroomPick {
  readonly itemId: string;
  readonly presetId: string;
}

const DEFAULT_SCALE = 3;

function canPaint(canvas: HTMLCanvasElement): boolean {
  if (typeof matchMedia !== 'function') return false;
  if (typeof IntersectionObserver !== 'function' || typeof ResizeObserver !== 'function') {
    return false;
  }
  return canvas.getContext('2d') !== null;
}

@Component({
  selector: 'app-storeroom',
  imports: [DecimalPipe, ItemTile, HoldButton],
  templateUrl: './storeroom.html',
  styleUrl: './storeroom.scss',
  host: { '[style.--fill]': 'fill() + "px"' },
})
export class Storeroom {
  readonly items = input.required<readonly StoreroomItem[]>();
  readonly presets = input.required<readonly StoreroomPreset[]>();
  readonly pending = input(false);
  readonly message = input<string | null>(null);
  readonly pick = output<StoreroomPick>();

  protected readonly off = signal(false);
  protected readonly measured = computed(() => this.width() > 0);
  protected readonly fill = signal(0);
  protected readonly layout = computed<RoomLayout>(() =>
    roomLayout(this.width(), this.items().length, this.fill(), this.scale()),
  );

  private readonly width = signal(0);
  private readonly scale = signal(DEFAULT_SCALE);
  private readonly chosen = signal<StoreroomPick | null>(null);
  private readonly room = viewChild.required<ElementRef<HTMLElement>>('room');
  private readonly wall = viewChild.required<ElementRef<HTMLCanvasElement>>('wall');
  private readonly lamp = viewChild.required<ElementRef<HTMLCanvasElement>>('lamp');
  private readonly moteOne = viewChild.required<ElementRef<HTMLCanvasElement>>('moteOne');
  private readonly moteTwo = viewChild.required<ElementRef<HTMLCanvasElement>>('moteTwo');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly art = signal<typeof import('./storeroom-art') | null>(null);
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private alive = true;
  private readonly onResize = () => this.measure();

  constructor() {
    effect(() => {
      this.items();
      if (!this.pending()) this.chosen.set(null);
    });
    effect(() => {
      const art = this.art();
      const layout = this.layout();
      const hasItems = this.items().length > 0;
      if (art === null || layout.widthArt <= 1) return;
      untracked(() => art.paintRoom(this.wall().nativeElement, layout, hasItems));
    });
    afterNextRender(() => void this.boot());
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected isChosen(itemId: string, presetId: string): boolean {
    const chosen = this.chosen();
    return this.pending() && chosen?.itemId === itemId && chosen.presetId === presetId;
  }

  protected choose(itemId: string, presetId: string): void {
    if (this.pending() || this.chosen() !== null) return;
    this.chosen.set({ itemId, presetId });
    this.pick.emit({ itemId, presetId });
  }

  private async boot(): Promise<void> {
    const room = this.room().nativeElement;
    if (!canPaint(this.wall().nativeElement)) return;
    const unit = parseFloat(getComputedStyle(this.host.nativeElement).getPropertyValue('--u'));
    if (unit > 0) this.scale.set(unit);
    this.measure();
    window.addEventListener('resize', this.onResize);
    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(room);
    const above = this.host.nativeElement.previousElementSibling;
    if (above) this.resizeObserver.observe(above);
    const page = this.host.nativeElement.parentElement;
    if (page) this.resizeObserver.observe(page);
    this.intersectionObserver = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) this.off.set(!entry.isIntersecting);
    });
    this.intersectionObserver.observe(room);
    await fontsReady(document.fonts);
    if (!this.alive) return;
    const art = await import('./storeroom-art').catch(() => null);
    if (!art || !this.alive) return;
    art.paintLamp(this.lamp().nativeElement);
    art.paintMote(this.moteOne().nativeElement);
    art.paintMote(this.moteTwo().nativeElement);
    this.art.set(art);
  }

  private measure(): void {
    const host = this.host.nativeElement;
    this.width.set(this.room().nativeElement.clientWidth);
    const top = host.getBoundingClientRect().top + window.scrollY;
    this.fill.set(Math.max(0, Math.round(window.innerHeight - top)));
  }

  private stop(): void {
    this.alive = false;
    window.removeEventListener('resize', this.onResize);
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
  }
}
