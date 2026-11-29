import type { RoomHandle } from '../casino/room-host';
import { paintDesk } from './desk-art';
import { DESK_LAYERS, deskFit, sameWallet } from './desk-watch';
import type { DeskFit, DeskLayer, DeskMode, DeskWallet } from './desk-watch';

export interface DeskViewOpts {
  readonly host: HTMLElement;
  readonly stage: HTMLElement;
  readonly layers: Readonly<Record<DeskLayer, HTMLCanvasElement>>;
  readonly wallet: DeskWallet | null;
  readonly onLayout: (mode: DeskMode) => void;
}

export class DeskView implements RoomHandle {
  readonly focusX = 0;
  private wallet: DeskWallet | null;
  private fit: DeskFit | null = null;
  private alive = true;
  private paintCount = 0;
  private stageSize = { scale: 1, width: 0, height: 0 };

  constructor(private readonly opts: DeskViewOpts) {
    this.wallet = opts.wallet;
  }

  get size(): { scale: number; width: number; height: number } {
    return this.stageSize;
  }

  get paints(): number {
    return this.paintCount;
  }

  resize(cssWidth: number = this.opts.host.clientWidth): void {
    if (!this.alive) return;
    const next = deskFit(getComputedStyle(this.opts.host), cssWidth);
    if (!next) return;
    const last = this.fit;
    if (last && last.width === next.width && last.mode === next.mode && last.px === next.px) return;
    this.paint(next);
  }

  setWallet(wallet: DeskWallet | null): void {
    if (!this.alive || sameWallet(this.wallet, wallet)) return;
    this.wallet = wallet;
    if (this.fit) this.paint(this.fit);
  }

  pause(): void {}

  resume(): void {}

  destroy(): void {
    this.alive = false;
  }

  private paint(fit: DeskFit): void {
    const art = paintDesk(fit.width, fit.mode, this.wallet);
    for (const layer of DESK_LAYERS) {
      const target = this.opts.layers[layer];
      target.width = art.L.W;
      target.height = art.L.H;
      target.getContext('2d')?.drawImage(art.layers[layer].canvas(), 0, 0);
    }
    const width = art.L.W * fit.px;
    const height = art.L.H * fit.px;
    this.opts.stage.style.width = `${width}px`;
    this.opts.stage.style.height = `${height}px`;
    this.fit = fit;
    this.stageSize = { scale: fit.px, width, height };
    this.opts.onLayout(fit.mode);
    this.paintCount++;
  }
}
