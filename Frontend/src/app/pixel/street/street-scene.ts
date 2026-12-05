import {
  afterNextRender,
  booleanAttribute,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import type { Building, BuildingId } from './city';
import type { HudState } from './hud';
import type { LevelUpFx, SceneOptions, StreetEventFx } from './scene';
import { bootStreet, browserDeps, SceneHandle } from './street-boot';

const RESIZE_DEBOUNCE_MS = 150;

const STREET_LABEL =
  'A street at dusk. A billboard says everybody starts with $300. Below it stand a tenement over a laundromat, an old auction hall, a boarded-up pawnshop, a check cashing shop, a card room and a fenced storage yard.';

export type StreetFx = ({ kind: 'event' } & StreetEventFx) | ({ kind: 'levelup' } & LevelUpFx);

@Component({
  selector: 'app-street-scene',
  templateUrl: './street-scene.html',
  styleUrl: './street-scene.scss',
})
export class StreetScene {
  readonly picked = output<BuildingId>();
  readonly boardPicked = output<void>();
  readonly boardTip = input<string | null>(null);
  readonly reserve = input(0);
  readonly hud = input<HudState | null>(null);
  readonly fx = input<StreetFx | null>(null);
  readonly label = input(STREET_LABEL);
  readonly underground = input(false, { transform: booleanAttribute });

  private readonly wrap = viewChild.required<ElementRef<HTMLElement>>('wrap');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly tip = viewChild.required<ElementRef<HTMLElement>>('tip');
  private readonly tipName = viewChild.required<ElementRef<HTMLElement>>('tipName');
  private readonly tipRoute = viewChild.required<ElementRef<HTMLElement>>('tipRoute');

  private alive = true;
  private handle: SceneHandle | null = null;
  private measuredWidth = 0;
  private relayout: (() => void) | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new AbortController();

  constructor() {
    afterNextRender(() => void this.start());
    effect(() => {
      this.reserve();
      untracked(() => this.relayout?.());
    });
    // The fx effect runs before the hud effect, so a level up starts before the scene sees its hud.
    effect(() => {
      const fx = this.fx();
      if (fx === null) return;
      untracked(() => {
        if (fx.kind === 'event') this.handle?.play?.(fx);
        else this.handle?.playLevelUp?.(fx);
      });
    });
    effect(() => {
      const hud = this.hud();
      untracked(() => this.handle?.setHud?.(hud));
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private async start(): Promise<void> {
    const wrap = this.wrap().nativeElement;
    const canvas = this.canvas().nativeElement;
    const boardTip = untracked(this.boardTip);
    const opts: SceneOptions = {
      interactive: true,
      cssWidth: () => (this.measuredWidth = wrap.clientWidth),
      scaleWidth: () => window.innerWidth,
      underground: untracked(this.underground),
      heightBudget: () =>
        window.innerHeight - this.reserve() - (wrap.getBoundingClientRect().top + window.scrollY),
      onHover: (building, event) => this.showTip(building, event),
      onPick: (building) => this.picked.emit(building.id),
      ...(boardTip !== null && {
        onBoardPick: () => this.boardPicked.emit(),
        onBoardHover: (event: PointerEvent) => this.placeTip(boardTip, '', event),
      }),
    };
    const handle = await bootStreet(canvas, opts, browserDeps(), () => this.alive);
    if (!handle) return;
    if (!this.alive) {
      handle.destroy();
      return;
    }
    this.handle = handle;
    handle.setHud?.(untracked(this.hud));
    const center = () => {
      wrap.scrollLeft = Math.max(0, (canvas.offsetWidth - wrap.clientWidth) / 2);
    };
    const settle = () => {
      if (wrap.clientWidth !== this.measuredWidth) handle.resize();
      wrap.style.height = canvas.style.height;
      center();
    };
    this.relayout = () => {
      handle.resize();
      settle();
    };
    settle();
    window.addEventListener(
      'resize',
      () => {
        clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => this.relayout?.(), RESIZE_DEBOUNCE_MS);
      },
      { signal: this.listeners.signal },
    );
  }

  private showTip(building: Building | null, event?: PointerEvent): void {
    const tip = this.tip().nativeElement;
    if (!building || !event) {
      tip.hidden = true;
      return;
    }
    this.placeTip(building.name, 'Opens ' + building.route, event);
  }

  private placeTip(name: string, route: string, event: PointerEvent): void {
    const tip = this.tip().nativeElement;
    this.tipName().nativeElement.textContent = name;
    this.tipRoute().nativeElement.textContent = route;
    tip.hidden = false;
    const wrap = this.wrap().nativeElement;
    const rect = wrap.getBoundingClientRect();
    const x = Math.min(
      event.clientX - rect.left + wrap.scrollLeft + 14,
      wrap.scrollLeft + wrap.clientWidth - tip.offsetWidth - 6,
    );
    const y = Math.min(event.clientY - rect.top + 14, wrap.clientHeight - tip.offsetHeight - 6);
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  private stop(): void {
    this.alive = false;
    this.listeners.abort();
    clearTimeout(this.resizeTimer);
    this.relayout = null;
    this.handle?.destroy();
    this.handle = null;
  }
}
