import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { bootStreet } from '../street/street-boot';
import { cardArtDeps, CardArtHandle } from './card-boot';

@Component({
  selector: 'app-pixel-photo',
  templateUrl: './pixel-photo.html',
  host: {
    'aria-hidden': 'true',
  },
})
export class PixelPhoto {
  readonly avatarUrl = input<string | null>(null);

  private readonly photoEl = viewChild.required<ElementRef<HTMLCanvasElement>>('photo');
  private readonly handle = signal<CardArtHandle | null>(null);

  private alive = true;
  private requested: string | null = null;

  constructor() {
    afterNextRender(() => void this.start());
    effect(() => {
      const url = this.avatarUrl();
      const handle = this.handle();
      untracked(() => this.follow(url, handle));
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private async start(): Promise<void> {
    const handle = await bootStreet(
      this.photoEl().nativeElement,
      null,
      cardArtDeps(),
      () => this.alive,
    );
    if (!handle) return;
    if (!this.alive) {
      handle.destroy();
      return;
    }
    this.handle.set(handle);
  }

  private follow(url: string | null, handle: CardArtHandle | null): void {
    if (!handle || url === this.requested) return;
    this.requested = url;
    const cv = this.photoEl().nativeElement;
    cv.width = cv.width;
    if (url) void this.draw(url, handle, cv);
  }

  private async draw(url: string, handle: CardArtHandle, cv: HTMLCanvasElement): Promise<void> {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      return;
    }
    if (!this.alive || this.requested !== url) return;
    handle.art.pixelPhoto(cv, img);
  }

  private stop(): void {
    this.alive = false;
    this.handle()?.destroy();
    this.handle.set(null);
  }
}
