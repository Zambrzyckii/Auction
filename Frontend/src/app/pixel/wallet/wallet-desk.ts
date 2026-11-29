import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RoomHost, roomDeps } from '../casino/room-host';
import type { StreetBootDeps } from '../street/street-boot';
import type { DeskView, DeskViewOpts } from './desk-view';
import { changedLayers, cashState, nextFlip, openState } from './desk-watch';
import type { DeskMode, DeskWallet, Flip } from './desk-watch';

export function walletDeskDeps(): StreetBootDeps<DeskViewOpts, DeskView> {
  return roomDeps<DeskViewOpts, DeskView>(() =>
    import('./desk-view').then((m) => (_canvas, opts) => new m.DeskView(opts)),
  );
}

@Component({
  selector: 'app-wallet-desk',
  templateUrl: './wallet-desk.html',
  host: {
    'aria-hidden': 'true',
    '[attr.data-layout]': 'layout()',
    '[attr.data-cash]': 'cashAttr()',
    '[attr.data-open]': 'openAttr()',
  },
})
export class WalletDesk {
  readonly wallet = input<DeskWallet | null>(null);

  protected readonly layout = signal<DeskMode | null>(null);
  protected readonly cashAttr = computed(() => cashState(this.wallet()));
  protected readonly openAttr = computed(() => openState(this.wallet()));
  protected readonly cashM = signal<Flip | null>(null);
  protected readonly boxM = signal<Flip | null>(null);
  protected readonly tapeM = signal<Flip | null>(null);

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly room = viewChild.required<ElementRef<HTMLCanvasElement>>('room');
  private readonly tape = viewChild.required<ElementRef<HTMLCanvasElement>>('tape');
  private readonly machine = viewChild.required<ElementRef<HTMLCanvasElement>>('machine');
  private readonly box = viewChild.required<ElementRef<HTMLCanvasElement>>('box');
  private readonly cash = viewChild.required<ElementRef<HTMLCanvasElement>>('cash');
  private readonly view = signal<DeskView | null>(null);
  private previous: DeskWallet | null = null;
  private readonly host = new RoomHost<DeskViewOpts, DeskView>({
    frame: () => this.element,
    canvas: () => this.room().nativeElement,
    deps: walletDeskDeps(),
  });

  constructor() {
    effect(() => {
      const next = this.wallet();
      untracked(() => this.see(next));
    });
    effect(() => {
      const next = this.wallet();
      this.view()?.setWallet(next);
    });
    afterNextRender(() => void this.boot());
    inject(DestroyRef).onDestroy(() => {
      this.host.stop();
      this.view.set(null);
    });
  }

  private see(next: DeskWallet | null): void {
    for (const moment of changedLayers(this.previous, next)) {
      if (moment === 'cash') this.cashM.update(nextFlip);
      else if (moment === 'box') this.boxM.update(nextFlip);
      else this.tapeM.update(nextFlip);
    }
    this.previous = next;
  }

  private async boot(): Promise<void> {
    const view = await this.host.start({
      host: this.element,
      stage: this.stage().nativeElement,
      layers: {
        room: this.room().nativeElement,
        tape: this.tape().nativeElement,
        machine: this.machine().nativeElement,
        box: this.box().nativeElement,
        cash: this.cash().nativeElement,
      },
      wallet: this.wallet(),
      onLayout: (mode) => this.layout.set(mode),
    });
    if (view) this.view.set(view);
  }
}
