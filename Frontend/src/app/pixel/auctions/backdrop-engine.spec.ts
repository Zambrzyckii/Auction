import type { Mock, MockInstance } from 'vitest';
import type * as EngineModule from './backdrop-engine';
import type { BackdropInfo, Mood } from './mood';

const looseContext = () => {
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get: (t, prop) => (prop in t ? t[prop] : () => undefined),
    set: (t, prop, value) => {
      t[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
};

class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnect = vi.fn();
  constructor(readonly callback: () => void) {
    FakeResizeObserver.all.push(this);
  }
  observe(el: Element): void {
    this.observed.push(el);
  }
}

class FakeIntersectionObserver {
  static all: FakeIntersectionObserver[] = [];
  observed: Element[] = [];
  disconnect = vi.fn();
  constructor(readonly callback: (entries: { isIntersecting: boolean }[]) => void) {
    FakeIntersectionObserver.all.push(this);
  }
  observe(el: Element): void {
    this.observed.push(el);
  }
}

interface Scene {
  id: number;
}

interface Painted {
  side: number;
  W: number;
  H: number;
  t: number;
  dt: number;
  env: EngineModule.SceneEnv;
}

const info = (over: Partial<BackdropInfo> = {}): BackdropInfo => ({
  left: null,
  price: null,
  bids: 0,
  item: null,
  list: [],
  ...over,
});

describe('BackdropEngine', () => {
  let mod: typeof EngineModule;
  let host: HTMLElement;
  let cells: HTMLElement[];
  let canvases: HTMLCanvasElement[];
  let sizes: { w: number; h: number }[];
  let clock: number;
  let unit: string;
  let pending: Map<number, FrameRequestCallback>;
  let nextId: number;
  let requests: number;
  let cancel: Mock<(id: number) => void>;
  let painted: Painted[];
  let init: Mock<(pane: { side: number; W: number; H: number }) => void>;
  let fit: Mock<(id: number, pane: { side: number; W: number; H: number }) => void>;
  let made: EngineModule.BackdropEngine<Scene>[];
  let tabHidden: MockInstance<() => boolean>;

  const scene = (): EngineModule.BackdropScene<Scene> => ({
    fps: 30,
    init: (p) => {
      init({ side: p.side, W: p.W, H: p.H });
      return { id: p.side };
    },
    fit: (s, p) => fit(s.id, { side: p.side, W: p.W, H: p.H }),
    draw: (_c, p, _s, t, e, dt) => painted.push({ side: p.side, W: p.W, H: p.H, t, dt, env: e }),
  });

  const make = (opts: { mood?: Mood; reduced?: boolean } = {}) => {
    const engine = new mod.BackdropEngine<Scene>(host, scene(), {
      mood: opts.mood ?? 'idle',
      reduced: opts.reduced ?? false,
      now: () => clock,
      css: (name) => (name === '--u' ? unit : ''),
    });
    made.push(engine);
    return engine;
  };

  const resizeObserver = () => FakeResizeObserver.all[0];
  const intersection = () => FakeIntersectionObserver.all[0];
  const resized = () => resizeObserver().callback();
  const visible = (value: boolean) => intersection().callback([{ isIntersecting: value }]);
  const setSize = (side: number, w: number, h: number) => {
    sizes[side] = { w, h };
  };
  const frame = (stamp: number) => {
    const [id, cb] = [...pending.entries()][0];
    pending.delete(id);
    cb(stamp);
  };
  const lastEnv = () => painted[painted.length - 1].env;

  beforeAll(async () => {
    vi.resetModules();
    mod = await import('./backdrop-engine');
  });

  afterAll(() => {
    vi.resetModules();
  });

  beforeEach(() => {
    FakeResizeObserver.all = [];
    FakeIntersectionObserver.all = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    pending = new Map();
    nextId = 0;
    requests = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      requests++;
      nextId++;
      pending.set(nextId, cb);
      return nextId;
    });
    cancel = vi.fn<(id: number) => void>((id) => {
      pending.delete(id);
    });
    vi.stubGlobal('cancelAnimationFrame', cancel);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => looseContext() as never,
    );
    tabHidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    host = document.createElement('div');
    cells = [0, 1].map(() => {
      const cell = document.createElement('div');
      cell.className = 'bd-pane';
      cell.appendChild(document.createElement('canvas'));
      host.appendChild(cell);
      return cell;
    });
    canvases = cells.map((c) => c.querySelector('canvas')!);
    sizes = [
      { w: 300, h: 300 },
      { w: 300, h: 300 },
    ];
    cells.forEach((cell, i) => {
      Object.defineProperty(cell, 'clientWidth', { get: () => sizes[i].w, configurable: true });
      Object.defineProperty(cell, 'clientHeight', { get: () => sizes[i].h, configurable: true });
    });
    clock = 2000;
    unit = '3px';
    painted = [];
    init = vi.fn<(pane: { side: number; W: number; H: number }) => void>();
    fit = vi.fn<(id: number, pane: { side: number; W: number; H: number }) => void>();
    made = [];
  });

  afterEach(() => {
    for (const engine of made) engine.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('size', () => {
    it('hides and skips a cell narrower than MIN_W and starts at 84 px', () => {
      setSize(0, 83, 300);
      setSize(1, 84, 300);
      make();
      resized();
      expect(init).toHaveBeenCalledTimes(1);
      expect(init).toHaveBeenCalledWith({ side: 1, W: 28, H: 100 });
      expect(canvases[0].hidden).toBe(true);
      expect(canvases[1].hidden).toBe(false);
    });

    it('sets the width attribute only on a canvas that was sized', () => {
      setSize(0, 83, 300);
      setSize(1, 84, 300);
      make();
      expect(canvases[0].hasAttribute('width')).toBe(false);
      expect(canvases[1].hasAttribute('width')).toBe(false);
      resized();
      expect(canvases[0].hasAttribute('width')).toBe(false);
      expect(canvases[1].hasAttribute('width')).toBe(true);
    });

    it('draws nothing in a cell shorter than MIN_H and gives 60 rows at 180 px', () => {
      setSize(0, 300, 179);
      setSize(1, 300, 180);
      make();
      resized();
      expect(painted.map((p) => [p.side, p.H])).toEqual([[1, 60]]);
    });

    it('sizes the backing store to W by H and the css size to the scaled cell', () => {
      setSize(0, 301, 241);
      make();
      resized();
      expect(canvases[0].width).toBe(100);
      expect(canvases[0].height).toBe(80);
      expect(canvases[0].style.width).toBe('300px');
      expect(canvases[0].style.height).toBe('240px');
    });

    it('turns smoothing off', () => {
      make();
      resized();
      const smoothing = vi
        .mocked(HTMLCanvasElement.prototype.getContext)
        .mock.results.map(
          (r) => (r.value as { imageSmoothingEnabled: boolean }).imageSmoothingEnabled,
        );
      expect(smoothing).toEqual([false, false]);
    });

    it('divides by the --u value', () => {
      unit = '2px';
      setSize(0, 84, 300);
      make();
      resized();
      expect(init).toHaveBeenCalledWith({ side: 0, W: 42, H: 150 });
      expect(canvases[0].style.width).toBe('84px');
    });

    it('falls back to 3 when --u is not a number', () => {
      unit = '';
      setSize(0, 84, 300);
      make();
      resized();
      expect(init).toHaveBeenCalledWith({ side: 0, W: 28, H: 100 });
    });

    it('fits on a later size and never inits twice', () => {
      make();
      resized();
      setSize(0, 600, 300);
      resized();
      expect(init).toHaveBeenCalledTimes(2);
      expect(fit).toHaveBeenCalledTimes(1);
      expect(fit).toHaveBeenCalledWith(0, { side: 0, W: 200, H: 100 });
    });

    it('fits when a pane comes back from too small and does not init again', () => {
      setSize(0, 50, 300);
      make();
      resized();
      setSize(0, 300, 300);
      resized();
      setSize(0, 50, 300);
      resized();
      setSize(0, 300, 300);
      resized();
      expect(init).toHaveBeenCalledTimes(2);
      expect(fit).toHaveBeenCalledTimes(1);
    });

    it('observes both cells and the host', () => {
      make();
      expect(resizeObserver().observed).toEqual(cells);
      expect(intersection().observed).toEqual([host]);
    });
  });

  describe('reduced motion', () => {
    it('never requests a frame', () => {
      const engine = make({ reduced: true });
      resized();
      visible(true);
      engine.setMood('lead', false);
      engine.setInfo(info({ price: 5 }), false);
      expect(requests).toBe(0);
      expect(engine.running).toBe(false);
    });

    it('paints the first resize once with t = since + 5 and no motion', () => {
      make({ reduced: true });
      resized();
      expect(painted).toHaveLength(2);
      for (const p of painted) {
        expect(p.t).toBe(7);
        expect(p.dt).toBe(0);
        expect(p.env.still).toBe(true);
      }
    });

    it('paints once for a mood change with the new since and no beat', () => {
      const engine = make({ reduced: true });
      resized();
      painted = [];
      clock = 5000;
      engine.setMood('lead', false);
      expect(painted).toHaveLength(2);
      expect(painted[0].t).toBe(10);
      expect(painted[0].env.since).toBe(5);
      expect(painted[0].env.beat).toBeNull();
    });

    it('paints once for new info', () => {
      const engine = make({ reduced: true });
      resized();
      painted = [];
      engine.setInfo(info({ price: 9 }), false);
      expect(painted).toHaveLength(2);
      expect(painted[0].env.price).toBe(9);
    });
  });

  describe('loop', () => {
    it('requests no frame until the host is visible, then one', () => {
      const engine = make();
      resized();
      expect(requests).toBe(0);
      visible(true);
      expect(requests).toBe(1);
      expect(engine.running).toBe(true);
    });

    it('uses the last entry of a callback', () => {
      make();
      resized();
      intersection().callback([{ isIntersecting: false }, { isIntersecting: true }]);
      expect(requests).toBe(1);
    });

    it('paints at 30 fps with a 2 ms allowance', () => {
      make();
      resized();
      painted = [];
      visible(true);
      frame(1000);
      expect(painted).toHaveLength(2);
      frame(1016.7);
      expect(painted).toHaveLength(2);
      frame(1033.4);
      expect(painted).toHaveLength(4);
    });

    it('clamps dt to 0.1 and gives 0 on the first paint after a start', () => {
      make();
      resized();
      painted = [];
      clock = 3000;
      visible(true);
      frame(1000);
      clock = 3033;
      frame(1033.4);
      clock = 4000;
      frame(2100);
      const dts = painted.filter((p) => p.side === 0).map((p) => p.dt);
      expect(dts[0]).toBe(0);
      expect(dts[1]).toBeCloseTo(0.033, 6);
      expect(dts[2]).toBe(0.1);
    });

    it('cancels the frame when the host leaves the screen', () => {
      const engine = make();
      resized();
      visible(true);
      visible(false);
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(pending.size).toBe(0);
      expect(engine.running).toBe(false);
    });

    it('stops while the tab is hidden and resumes when it shows', () => {
      const engine = make();
      resized();
      visible(true);
      tabHidden.mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(engine.running).toBe(false);
      expect(pending.size).toBe(0);
      tabHidden.mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(engine.running).toBe(true);
      expect(pending.size).toBe(1);
    });

    it('does not run when both panes are too small', () => {
      setSize(0, 50, 300);
      setSize(1, 300, 100);
      const engine = make();
      resized();
      visible(true);
      expect(requests).toBe(0);
      expect(engine.running).toBe(false);
      expect(painted).toHaveLength(0);
    });

    it('stops without a frame request after a hidden frame', () => {
      make();
      resized();
      visible(true);
      tabHidden.mockReturnValue(true);
      frame(1000);
      expect(pending.size).toBe(0);
    });

    it('draws nothing for setInfo while paused', () => {
      const engine = make();
      resized();
      painted = [];
      engine.setInfo(info({ price: 4 }), false);
      expect(painted).toHaveLength(0);
    });

    it('draws once for setMood while paused', () => {
      const engine = make();
      resized();
      painted = [];
      engine.setMood('won', false);
      expect(painted).toHaveLength(2);
    });

    it('leaves the painting to the loop for setMood while running', () => {
      const engine = make();
      resized();
      visible(true);
      painted = [];
      engine.setMood('won', false);
      expect(painted).toHaveLength(0);
    });
  });

  describe('beats', () => {
    const beatOf = (from: Mood, to: Mood, first = false, reduced = false) => {
      const engine = make({ mood: from, reduced });
      resized();
      engine.setMood(to, first);
      return lastEnv().beat;
    };

    it('beatKind follows the transition table', () => {
      expect(mod.beatKind('idle', 'lead')).toBe('surge');
      expect(mod.beatKind('outbid', 'lead')).toBe('surge');
      expect(mod.beatKind('lead', 'outbid')).toBe('hit');
      expect(mod.beatKind('idle', 'outbid')).toBeNull();
      expect(mod.beatKind('lead', 'won')).toBe('cheer');
      expect(mod.beatKind('idle', 'won')).toBe('cheer');
      expect(mod.beatKind('outbid', 'lost')).toBe('fade');
      expect(mod.beatKind('idle', 'lost')).toBe('fade');
      expect(mod.beatKind('lead', 'ended')).toBeNull();
      expect(mod.beatKind('lead', 'idle')).toBeNull();
    });

    it('keeps the four durations', () => {
      expect(mod.BEAT).toEqual({ surge: 0.9, hit: 0.5, cheer: 2, fade: 1 });
    });

    it('starts a surge on entering lead with k at 0', () => {
      expect(beatOf('idle', 'lead')).toEqual({ kind: 'surge', k: 0 });
    });

    it('advances k as elapsed over the duration and ends at 0.9 s', () => {
      const engine = make();
      resized();
      engine.setMood('lead', false);
      clock = 2450;
      resized();
      expect(lastEnv().beat?.kind).toBe('surge');
      expect(lastEnv().beat?.k).toBeCloseTo(0.5, 6);
      clock = 2880;
      resized();
      expect(lastEnv().beat?.kind).toBe('surge');
      clock = 2920;
      resized();
      expect(lastEnv().beat).toBeNull();
    });

    it.each<[Mood, Mood, EngineModule.BeatKind]>([
      ['lead', 'outbid', 'hit'],
      ['lead', 'won', 'cheer'],
      ['outbid', 'won', 'cheer'],
      ['outbid', 'lost', 'fade'],
      ['idle', 'lost', 'fade'],
    ])('gives %s to %s the %s beat', (from, to, kind) => {
      expect(beatOf(from, to)?.kind).toBe(kind);
    });

    it('gives no beat for idle to outbid', () => {
      expect(beatOf('idle', 'outbid')).toBeNull();
    });

    it('gives no beat when first is set', () => {
      expect(beatOf('idle', 'lead', true)).toBeNull();
    });

    it('gives no beat under reduced motion', () => {
      expect(beatOf('idle', 'lead', false, true)).toBeNull();
    });

    it('does nothing when the mood is unchanged', () => {
      const engine = make({ mood: 'lead' });
      resized();
      painted = [];
      engine.setMood('lead', false);
      expect(painted).toHaveLength(0);
    });

    it('sets since to now on a change', () => {
      const engine = make();
      resized();
      clock = 9000;
      engine.setMood('lost', false);
      expect(lastEnv().since).toBe(9);
      expect(lastEnv().mood).toBe('lost');
    });
  });

  describe('info', () => {
    const read = () => {
      resized();
      return lastEnv();
    };

    it('starts with no recent bid or extension', () => {
      make();
      expect(read().bidT).toBe(-1e9);
      expect(read().extT).toBe(-1e9);
    });

    it('resets both moments on first', () => {
      const engine = make();
      resized();
      engine.setInfo(info({ price: 5, left: 40 }), true);
      clock = 3000;
      engine.setInfo(info({ price: 6, left: 70 }), false);
      engine.setInfo(info({ price: 7, left: 70 }), true);
      expect(read().bidT).toBe(-1e9);
      expect(read().extT).toBe(-1e9);
    });

    it('sets bidT to now in seconds on a price change', () => {
      const engine = make();
      engine.setInfo(info({ price: 5 }), true);
      clock = 3500;
      engine.setInfo(info({ price: 6 }), false);
      expect(read().bidT).toBe(3.5);
    });

    it('leaves bidT when the price is unchanged or was unknown', () => {
      const engine = make();
      engine.setInfo(info({ price: null }), true);
      clock = 3000;
      engine.setInfo(info({ price: 6 }), false);
      expect(read().bidT).toBe(-1e9);
      clock = 4000;
      engine.setInfo(info({ price: 6 }), false);
      expect(read().bidT).toBe(-1e9);
    });

    it('sets extT when left grows by more than 5', () => {
      const engine = make();
      engine.setInfo(info({ left: 40 }), true);
      clock = 3000;
      engine.setInfo(info({ left: 69 }), false);
      expect(read().extT).toBe(3);
    });

    it('leaves extT for a growth of 5 or less', () => {
      const engine = make();
      engine.setInfo(info({ left: 40 }), true);
      engine.setInfo(info({ left: 44 }), false);
      expect(read().extT).toBe(-1e9);
      engine.setInfo(info({ left: 49 }), false);
      expect(read().extT).toBe(-1e9);
    });

    it('never sets extT from a null left', () => {
      const engine = make();
      engine.setInfo(info({ left: null }), true);
      engine.setInfo(info({ left: 90 }), false);
      expect(read().extT).toBe(-1e9);
      engine.setInfo(info({ left: null }), false);
      expect(read().extT).toBe(-1e9);
    });

    it('carries exactly the eleven env fields', () => {
      const engine = make();
      const row = { who: 'ann', amount: 5, me: false, lead: true };
      const item = { name: 'Lamp', rarity: 'Rare' };
      engine.setInfo(info({ left: 12, price: 5, bids: 3, item, list: [row] }), true);
      const env = read();
      expect(Object.keys(env).sort()).toEqual(
        [
          'beat',
          'bidT',
          'bids',
          'extT',
          'item',
          'left',
          'list',
          'mood',
          'price',
          'since',
          'still',
        ].sort(),
      );
      expect(env.left).toBe(12);
      expect(env.price).toBe(5);
      expect(env.bids).toBe(3);
      expect(env.item).toEqual(item);
      expect(env.list).toEqual([row]);
      expect(env.still).toBe(false);
    });
  });

  describe('destroy', () => {
    it('disconnects both observers, removes the listener and cancels the frame', () => {
      const remove = vi.spyOn(document, 'removeEventListener');
      const engine = make();
      resized();
      visible(true);
      engine.destroy();
      expect(resizeObserver().disconnect).toHaveBeenCalledTimes(1);
      expect(intersection().disconnect).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(pending.size).toBe(0);
      expect(engine.running).toBe(false);
    });

    it('draws nothing afterwards', () => {
      const engine = make();
      resized();
      engine.destroy();
      painted = [];
      engine.setMood('won', false);
      engine.setInfo(info({ price: 3 }), false);
      engine.resize();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(painted).toHaveLength(0);
      expect(requests).toBe(0);
    });
  });
});
