import type { BackdropInfo, Mood } from './mood';

export type BeatKind = 'surge' | 'hit' | 'cheer' | 'fade';

export const BEAT: Readonly<Record<BeatKind, number>> = {
  surge: 0.9,
  hit: 0.5,
  cheer: 2,
  fade: 1,
};

export const MIN_W = 28;
export const MIN_H = 60;

export function beatKind(from: Mood, to: Mood): BeatKind | null {
  if (to === 'lead') return 'surge';
  if (from === 'lead' && to === 'outbid') return 'hit';
  if (to === 'won') return 'cheer';
  if (to === 'lost') return 'fade';
  return null;
}

export interface ScenePane {
  readonly side: 0 | 1;
  readonly W: number;
  readonly H: number;
  css(name: string): string;
}

export interface SceneEnv extends BackdropInfo {
  readonly mood: Mood;
  readonly since: number;
  readonly beat: { readonly kind: BeatKind; readonly k: number } | null;
  readonly still: boolean;
  readonly bidT: number;
  readonly extT: number;
}

export interface BackdropScene<S> {
  readonly fps: number;
  init(p: ScenePane): S;
  fit(s: S, p: ScenePane): void;
  draw(c: CanvasRenderingContext2D, p: ScenePane, s: S, t: number, e: SceneEnv, dt: number): void;
}

export interface BackdropOpts {
  readonly mood: Mood;
  readonly reduced: boolean;
  readonly now?: () => number;
  readonly css?: (name: string) => string;
}

class Pane<S> implements ScenePane {
  W = 0;
  H = 0;
  sys: S | null = null;

  constructor(
    readonly side: 0 | 1,
    readonly cell: HTMLElement,
    readonly cv: HTMLCanvasElement,
    readonly c: CanvasRenderingContext2D,
    readonly css: (name: string) => string,
  ) {}
}

function sideOf(index: number): 0 | 1 {
  if (index === 0) return 0;
  return 1;
}

export class BackdropEngine<S> {
  private readonly panes: Pane<S>[] = [];
  private readonly now: () => number;
  private readonly css: (name: string) => string;
  private readonly ro: ResizeObserver;
  private readonly io: IntersectionObserver;
  private mood: Mood;
  private since: number;
  private beat: { kind: BeatKind; t0: number } | null = null;
  private readonly reduced: boolean;
  private left: number | null = null;
  private price: number | null = null;
  private bids = 0;
  private bidT = -1e9;
  private extT = -1e9;
  private item: BackdropInfo['item'] = null;
  private list: BackdropInfo['list'] = [];
  private visible = false;
  private raf: number | null = null;
  private last: number | null = null;
  private drawn = 0;
  private alive = true;

  constructor(
    host: HTMLElement,
    private readonly scene: BackdropScene<S>,
    opts: BackdropOpts,
  ) {
    this.now = opts.now ?? (() => performance.now());
    this.css = opts.css ?? ((name) => getComputedStyle(host).getPropertyValue(name).trim());
    this.mood = opts.mood;
    this.reduced = opts.reduced;
    this.since = this.seconds();
    const cells = Array.from(host.querySelectorAll<HTMLElement>(':scope > .bd-pane'));
    cells.forEach((cell, index) => {
      const cv = cell.querySelector('canvas');
      const c = cv?.getContext('2d');
      if (!cv || !c) return;
      this.panes.push(new Pane<S>(sideOf(index), cell, cv, c, this.css));
    });
    this.ro = new ResizeObserver(() => this.resize());
    for (const p of this.panes) this.ro.observe(p.cell);
    this.io = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (!entry) return;
      this.visible = entry.isIntersecting;
      this.schedule();
    });
    this.io.observe(host);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  get running(): boolean {
    return this.raf !== null;
  }

  resize(): void {
    if (!this.alive) return;
    const u = parseFloat(this.css('--u')) || 3;
    for (const p of this.panes) {
      const W = Math.floor(p.cell.clientWidth / u);
      const H = Math.floor(p.cell.clientHeight / u);
      if (W < MIN_W || H < MIN_H) {
        p.W = 0;
        p.H = 0;
        p.cv.hidden = true;
        continue;
      }
      if (W !== p.W || H !== p.H || p.sys === null) {
        p.W = W;
        p.H = H;
        p.cv.width = W;
        p.cv.height = H;
        p.cv.style.width = `${W * u}px`;
        p.cv.style.height = `${H * u}px`;
        p.c.imageSmoothingEnabled = false;
        if (p.sys === null) p.sys = this.scene.init(p);
        else this.scene.fit(p.sys, p);
      }
      p.cv.hidden = false;
    }
    this.paint();
    this.schedule();
  }

  setMood(m: Mood, first: boolean): void {
    if (m === this.mood) return;
    const t = this.seconds();
    const kind = first ? null : beatKind(this.mood, m);
    this.beat = kind && !this.reduced ? { kind, t0: t } : null;
    this.mood = m;
    this.since = t;
    if (!this.running) this.paint();
  }

  setInfo(i: BackdropInfo, first: boolean): void {
    const t = this.seconds();
    if (first) {
      this.bidT = -1e9;
      this.extT = -1e9;
    } else {
      if (this.price !== null && i.price !== this.price) this.bidT = t;
      if (this.left !== null && i.left !== null && i.left > this.left + 5) this.extT = t;
    }
    this.left = i.left;
    this.price = i.price;
    this.bids = i.bids;
    this.item = i.item;
    this.list = i.list;
    if (!this.running && this.reduced) this.paint();
  }

  destroy(): void {
    this.alive = false;
    this.ro.disconnect();
    this.io.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.stop();
  }

  private seconds(): number {
    return this.now() / 1000;
  }

  private env(t: number): SceneEnv {
    return {
      mood: this.mood,
      since: this.since,
      beat: this.beatAt(t),
      still: this.reduced,
      left: this.left,
      price: this.price,
      bids: this.bids,
      bidT: this.bidT,
      extT: this.extT,
      item: this.item,
      list: this.list,
    };
  }

  private beatAt(t: number): SceneEnv['beat'] {
    if (this.reduced || !this.beat) return null;
    const k = (t - this.beat.t0) / BEAT[this.beat.kind];
    if (k < 1) return { kind: this.beat.kind, k };
    this.beat = null;
    return null;
  }

  private paint(): void {
    if (!this.alive) return;
    const t = this.seconds();
    const dt = Math.min(0.1, this.last === null ? 0 : t - this.last);
    this.last = t;
    const e = this.env(t);
    for (const p of this.panes) {
      if (!p.W || p.sys === null) continue;
      if (this.reduced) this.scene.draw(p.c, p, p.sys, this.since + 5, e, 0);
      else this.scene.draw(p.c, p, p.sys, t, e, dt);
    }
  }

  private wanted(): boolean {
    return (
      this.alive &&
      !this.reduced &&
      this.visible &&
      !document.hidden &&
      this.panes.some((p) => p.W > 0)
    );
  }

  private readonly frame = (stamp: number): void => {
    this.raf = null;
    if (!this.wanted()) return;
    if (stamp - this.drawn >= 1000 / this.scene.fps - 2) {
      this.drawn = stamp;
      this.paint();
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  private schedule(): void {
    if (!this.wanted()) {
      this.stop();
      return;
    }
    if (this.raf !== null) return;
    this.last = null;
    this.raf = requestAnimationFrame(this.frame);
  }

  private stop(): void {
    if (this.raf === null) return;
    cancelAnimationFrame(this.raf);
    this.raf = null;
  }

  private readonly onVisibility = (): void => this.schedule();
}
