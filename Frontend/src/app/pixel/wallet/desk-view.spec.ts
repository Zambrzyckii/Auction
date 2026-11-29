import type { DeskLayer, DeskWallet } from './desk-watch';
import type * as View from './desk-view';

const looseContext = () => {
  const target: Record<string | symbol, unknown> = {
    measureText: () => ({ width: 0 }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(255),
      width: w,
      height: h,
    }),
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
  };
  return new Proxy(target, {
    get: (t, prop) => (prop in t ? t[prop] : () => undefined),
    set: (t, prop, value) => {
      t[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
};

const LAYERS: readonly DeskLayer[] = ['room', 'tape', 'machine', 'box', 'cash'];
const WALLET: DeskWallet = { availableFunds: 4820, lockedFunds: 1350, lifetimeTurnover: 48200 };

describe('DeskView', () => {
  let view: typeof View;
  let vars: Record<string, string>;

  beforeAll(async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => looseContext() as never,
    );
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () => ({ getPropertyValue: (n: string) => vars[n] ?? '' }) as never,
    );
    vi.resetModules();
    view = await import('./desk-view');
  });

  afterAll(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  beforeEach(() => {
    vars = { '--wpx': '4', '--w-layout': 'wide' };
  });

  const build = (wallet: DeskWallet | null = null) => {
    const host = document.createElement('div');
    const stage = document.createElement('div');
    const canvases = Object.fromEntries(
      LAYERS.map((l) => [l, document.createElement('canvas')]),
    ) as Record<DeskLayer, HTMLCanvasElement>;
    const onLayout = vi.fn();
    const desk = new view.DeskView({ host, stage, layers: canvases, wallet, onLayout });
    return { desk, stage, canvases, onLayout };
  };

  it('paints nothing before the first resize', () => {
    const { desk } = build(WALLET);
    expect(desk.paints).toBe(0);
    expect(desk.size).toEqual({ scale: 1, width: 0, height: 0 });
  });

  it('paints the wide desk at scale 4', () => {
    const { desk, stage, canvases, onLayout } = build();
    desk.resize(1870);
    expect(desk.paints).toBe(1);
    for (const l of LAYERS) expect([canvases[l].width, canvases[l].height]).toEqual([467, 184]);
    expect([stage.style.width, stage.style.height]).toEqual(['1868px', '736px']);
    expect(desk.size).toEqual({ scale: 4, width: 1868, height: 736 });
    expect(onLayout).toHaveBeenCalledWith('wide');
  });

  it('does not repaint for a width that gives the same art width', () => {
    const { desk } = build();
    desk.resize(1870);
    desk.resize(1870);
    desk.resize(1871);
    expect(desk.paints).toBe(1);
  });

  it('paints the narrow desk at scale 2', () => {
    vars = { '--wpx': '2', '--w-layout': 'narrow' };
    const { desk, stage, canvases, onLayout } = build();
    desk.resize(364);
    for (const l of LAYERS) expect([canvases[l].width, canvases[l].height]).toEqual([182, 420]);
    expect([stage.style.width, stage.style.height]).toEqual(['364px', '840px']);
    expect(onLayout).toHaveBeenCalledWith('narrow');
  });

  it('keeps the last paint when the width is too small', () => {
    vars = { '--wpx': '2', '--w-layout': 'narrow' };
    const { desk } = build();
    desk.resize(364);
    desk.resize(70);
    expect(desk.paints).toBe(1);
    expect(desk.size).toEqual({ scale: 2, width: 364, height: 840 });
  });

  it('paints the wallet from the options only at the first resize', () => {
    const { desk } = build(WALLET);
    desk.resize(1870);
    desk.resize(1870);
    expect(desk.paints).toBe(1);
  });

  it('repaints only when the wallet numbers change', () => {
    const { desk } = build(WALLET);
    desk.resize(1870);
    desk.setWallet({ ...WALLET });
    expect(desk.paints).toBe(1);
    desk.setWallet({ ...WALLET, lockedFunds: 0 });
    expect(desk.paints).toBe(2);
    desk.setWallet(null);
    expect(desk.paints).toBe(3);
  });

  it('paints nothing when the wallet arrives before the first resize', () => {
    const { desk } = build();
    desk.setWallet(WALLET);
    expect(desk.paints).toBe(0);
    desk.resize(1870);
    expect(desk.paints).toBe(1);
  });

  it('does nothing after destroy', () => {
    const { desk } = build();
    desk.resize(1870);
    desk.destroy();
    desk.resize(1000);
    desk.setWallet(WALLET);
    expect(desk.paints).toBe(1);
  });

  it('has no loop and no focus offset', () => {
    const { desk } = build();
    expect(desk.focusX).toBe(0);
    expect(() => {
      desk.pause();
      desk.resume();
    }).not.toThrow();
  });
});
