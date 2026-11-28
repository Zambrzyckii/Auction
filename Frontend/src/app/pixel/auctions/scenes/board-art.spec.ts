import type { ScenePane } from '../backdrop-engine';
import type * as ArtModule from './board-art';
import type * as LayoutModule from './board-layout';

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

const TOKENS = [
  'ink',
  'slat',
  'slat-lo',
  'slat-edge',
  'green',
  'felt',
  'taxi',
  'taxi-hi',
  'taxi-lo',
  'paper',
  'mute',
  'red',
  'red-hi',
  'red-lo',
  'lamp',
  'rare',
  'pink',
  'legend',
];
const tokenMap = new Map(
  TOKENS.map((t, i) => ['--m-' + t, '#' + (0x102030 + i * 0x0b0d0f).toString(16).padStart(6, '0')]),
);

const pane = (side: 0 | 1, W: number, H: number): ScenePane => ({
  side,
  W,
  H,
  css: (name) => tokenMap.get(name) ?? '',
});

describe('board art', () => {
  let art: typeof ArtModule;
  let lay: typeof LayoutModule;

  beforeAll(async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => looseContext() as never,
    );
    vi.resetModules();
    art = await import('./board-art');
    lay = await import('./board-layout');
    art.ensureArt(pane(0, 193, 301));
  });

  afterAll(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  describe('palette and sprites', () => {
    it('reads the ink and the wall edge from the tokens', () => {
      expect(art.P.ink).toBe(tokenMap.get('--m-ink'));
      expect(art.P.wall[1]).toBe(tokenMap.get('--m-slat-edge'));
    });

    it('builds six frames per gear and fan, and an 11x10 bell', () => {
      for (const key of ['gearBig', 'gearMid', 'gearSmall', 'gearClock', 'fan', 'wheel'] as const) {
        expect(art.SPR[key]).toHaveLength(6);
      }
      expect([art.SPR.bell.width, art.SPR.bell.height]).toEqual([11, 10]);
    });

    it('builds the palette and the sprites once', () => {
      const p = art.P,
        s = art.SPR;
      art.ensureArt(pane(1, 100, 100));
      expect(art.P).toBe(p);
      expect(art.SPR).toBe(s);
    });
  });

  describe('colour helpers', () => {
    it('mixes halfway between black and white', () => {
      expect(art.mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    });

    it('parses hex and falls back to black on anything else', () => {
      expect(art.hex('#1a2b3c')).toEqual([26, 43, 60]);
      expect(art.hex('rgb(0 0 0)')).toEqual([0, 0, 0]);
    });
  });

  describe('painters', () => {
    it('paints the left pane and records what the live layer needs', () => {
      const L = lay.layout(0, 193, 301);
      art.paintLeft(looseContext(), looseContext(), 193, 301, L);
      expect(L.odo.dx0).toBe(62);
      expect(L.low?.leds).toHaveLength(81);
      expect(L.low?.fan).toEqual({ x: 15, y: 184 });
      expect(L.low?.dial).toEqual({ x: 22, y: 210 });
      expect(L.books).toHaveLength(3);
      expect([L.board.cv8?.width, L.board.cv8?.height]).toEqual([173, 89]);
      expect([L.board.cv4?.width, L.board.cv4?.height]).toEqual([173, 89]);
    });

    it('paints the right pane and records what the live layer needs', () => {
      const L = lay.layout(1, 193, 301);
      art.paintRight(looseContext(), looseContext(), 193, 301, L);
      expect(L.boiler?.glass).toEqual({ x: 161, y: 147, h: 80 });
      expect(L.boiler?.vent).toEqual({ x: 155, y: 133 });
      expect(L.books).toHaveLength(4);
    });
  });

  describe('halo cache', () => {
    it('returns the same canvas for the same key', () => {
      expect(art.halo('#ff0000', 5, 1)).toBe(art.halo('#ff0000', 5, 1));
    });

    it('evicts the oldest entry after 160 other keys', () => {
      const first = art.halo('#00ff00', 3, 1);
      expect(art.halo('#00ff00', 3, 1)).toBe(first);
      for (let r = 1; r <= 160; r++) art.halo('#0000ff', r, 2);
      expect(art.halo('#00ff00', 3, 1)).not.toBe(first);
    });

    it('keeps an entry while fewer than 160 others follow', () => {
      const first = art.halo('#abcdef', 3, 1);
      for (let r = 1; r <= 159; r++) art.halo('#fedcba', r, 3);
      expect(art.halo('#abcdef', 3, 1)).toBe(first);
    });
  });

  describe('tone thresholds', () => {
    it('ballTone', () => {
      const edge = 10 - 0.7;
      expect(art.ballTone(edge, 10, 1)).toBe(3);
      expect(art.ballTone(edge + 1e-9, 10, 1)).toBe(0);
      expect([0.55, 0.5500001].map((k) => art.ballTone(5, 10, k))).toEqual([2, 3]);
      expect([0.25, 0.2500001].map((k) => art.ballTone(5, 10, k))).toEqual([1, 2]);
      expect([-0.1, -0.0999999].map((k) => art.ballTone(5, 10, k))).toEqual([0, 1]);
    });

    it('hubTone', () => {
      const { ink, brass } = art.P;
      expect(art.hubTone(1.19, 1)).toBe(ink);
      expect(art.hubTone(1.2, 1)).toBe(brass[3]);
      expect([0.1, 0.1000001].map((l) => art.hubTone(2, l))).toEqual([brass[2], brass[3]]);
      expect([-0.15, -0.1499999].map((l) => art.hubTone(2, l))).toEqual([brass[1], brass[2]]);
    });

    it('gearTone', () => {
      const ramp = ['a', 'b', 'c', 'd'];
      expect([0.4, 0.4000001].map((v) => art.gearTone(v, ramp))).toEqual(['c', 'd']);
      expect([0, 0.0000001].map((v) => art.gearTone(v, ramp))).toEqual(['b', 'c']);
      expect([-0.4, -0.3999999].map((v) => art.gearTone(v, ramp))).toEqual(['a', 'b']);
    });

    it('bezelOuterTone', () => {
      expect([0.45, 0.4500001].map(art.bezelOuterTone)).toEqual([2, 3]);
      expect([-0.05, -0.0499999].map(art.bezelOuterTone)).toEqual([1, 2]);
      expect([-0.55, -0.5499999].map(art.bezelOuterTone)).toEqual([0, 1]);
    });

    it('bezelInnerTone', () => {
      expect([-0.45, -0.4500001].map(art.bezelInnerTone)).toEqual([2, 3]);
      expect([0.05, 0.0499999].map(art.bezelInnerTone)).toEqual([1, 2]);
      expect([0.55, 0.5499999].map(art.bezelInnerTone)).toEqual([0, 1]);
    });

    it('gaugeZone', () => {
      const { steel, greenR, amber, redR } = art.P;
      expect([0.2999999, 0.3].map(art.gaugeZone)).toEqual([steel[3], greenR[2]]);
      expect([0.6199999, 0.62].map(art.gaugeZone)).toEqual([greenR[2], amber[2]]);
      expect([0.8199999, 0.82].map(art.gaugeZone)).toEqual([amber[2], redR[2]]);
    });

    it('copperTone', () => {
      expect([0.1199999, 0.12].map(art.copperTone)).toEqual([2, 3]);
      expect([0.3199999, 0.32].map(art.copperTone)).toEqual([3, 2]);
      expect([0.5799999, 0.58].map(art.copperTone)).toEqual([2, 1]);
      expect([0.8199999, 0.82].map(art.copperTone)).toEqual([1, 0]);
    });

    it('reedTone', () => {
      expect([0.2199999, 0.22].map(art.reedTone)).toEqual([3, 2]);
      expect([0.6999999, 0.7].map(art.reedTone)).toEqual([2, 1]);
    });

    it('coilTone', () => {
      const { paper, paperR } = art.P;
      expect([0.55, 0.4000001, 0.4].map((d) => art.coilTone(d, 3))).toEqual([
        paperR[1],
        paperR[1],
        paperR[0],
      ]);
      expect(art.coilTone(0.5500001, 3)).toBe(paper);
      expect(art.coilTone(0.5500001, 4)).toBe(paperR[2]);
    });
  });
});
