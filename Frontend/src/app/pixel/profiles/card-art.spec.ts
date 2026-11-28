import type * as ArtModule from './card-art';
import type { CardTier } from './card-tier';

interface Call {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly fillStyle: unknown;
}

const TOKEN_HEX: Readonly<Record<string, string>> = {
  '--m-ink': '#17121c',
  '--m-panel': '#25212c',
  '--m-panel2': '#302b38',
  '--m-panel-hi': '#4a4452',
  '--m-paper': '#ece4d0',
  '--m-paper2': '#d2c7b0',
  '--m-paper3': '#a89d8a',
  '--m-mute': '#aaa2ab',
  '--m-slat': '#5d5666',
  '--m-slat-lo': '#2c2735',
  '--m-field-lo': '#0d0b12',
  '--m-red-hi': '#d9644a',
  '--m-red-lo': '#7a2034',
  '--m-common': '#a39aa3',
  '--m-rare': '#6f9ee8',
  '--m-epic': '#b98ae8',
  '--m-legend': '#f5b52e',
};

const TIERS: readonly CardTier[] = ['common', 'rare', 'epic', 'legend'];

const recordingContext = (calls: Call[], sets: Map<string, unknown>) => {
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get: (t, prop) => {
      if (prop in t) return t[prop];
      return (...args: unknown[]) => {
        calls.push({ name: String(prop), args, fillStyle: t['fillStyle'] });
        return undefined;
      };
    },
    set: (t, prop, value) => {
      t[prop] = value;
      sets.set(String(prop), value);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
};

describe('card-art', () => {
  let mod: typeof ArtModule;
  let pal: ArtModule.CardPalette;
  const calls: Call[] = [];
  let sets = new Map<string, unknown>();
  let available = true;
  let getContextSpy: { mockRestore(): void } | undefined;

  beforeAll(async () => {
    getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => (available ? (recordingContext(calls, sets) as never) : null));
    vi.resetModules();
    mod = await import('./card-art');
    pal = mod.paletteFrom((token) => TOKEN_HEX[token] ?? '');
  });

  afterAll(() => {
    getContextSpy?.mockRestore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  beforeEach(() => {
    calls.length = 0;
    sets = new Map();
    available = true;
  });

  const fills = () => calls.filter((c) => c.name === 'fillRect');
  const face = (over: Partial<ArtModule.CardFace> = {}): ArtModule.CardFace => ({
    tier: 'common',
    noPhoto: false,
    since: 'NOV 2026',
    set: 'ST93',
    number: '020/300',
    ...over,
  });

  describe('rampOf', () => {
    it('keeps the literal tones and takes mid from the palette', () => {
      expect(mod.rampOf(pal, 'legend')).toEqual({
        hi: '#fff0b8',
        mid: pal.legend,
        lo: '#b77a12',
        dk: '#6c420a',
      });
      expect(mod.rampOf(pal, 'common')).toEqual({
        hi: '#d6d0d4',
        mid: pal.common,
        lo: '#6e6672',
        dk: '#4a4452',
      });
      expect(mod.rampOf(pal, 'rare')).toEqual({
        hi: '#dce8fc',
        mid: pal.rare,
        lo: '#3f63a6',
        dk: '#25385f',
      });
      expect(mod.rampOf(pal, 'epic')).toEqual({
        hi: '#ead8fb',
        mid: pal.epic,
        lo: '#7c50b2',
        dk: '#482b70',
      });
    });
  });

  describe('paletteFrom', () => {
    it('maps every key through PALETTE_TOKENS', () => {
      const seen: string[] = [];
      const made = mod.paletteFrom((token) => {
        seen.push(token);
        return 'v' + token;
      });
      const tokens = Object.entries(mod.PALETTE_TOKENS);
      expect(tokens.length).toBe(17);
      expect(Object.keys(made).length).toBe(17);
      expect(Object.entries(made)).toEqual(tokens.map(([key, token]) => [key, 'v' + token]));
      expect(new Set(seen).size).toBe(17);
    });

    it('names the street theme tokens', () => {
      expect(mod.PALETTE_TOKENS.panelHi).toBe('--m-panel-hi');
      expect(mod.PALETTE_TOKENS.panel2).toBe('--m-panel2');
      expect(mod.PALETTE_TOKENS.paper2).toBe('--m-paper2');
      expect(mod.PALETTE_TOKENS.paper3).toBe('--m-paper3');
      expect(mod.PALETTE_TOKENS.slatLo).toBe('--m-slat-lo');
      expect(mod.PALETTE_TOKENS.fieldLo).toBe('--m-field-lo');
      expect(mod.PALETTE_TOKENS.redHi).toBe('--m-red-hi');
      expect(mod.PALETTE_TOKENS.redLo).toBe('--m-red-lo');
    });
  });

  describe('tone helpers', () => {
    const r = { hi: 'HI', mid: 'MID', lo: 'LO', dk: 'DK' };

    it('chromeTone follows the reflection bands', () => {
      const ks = [0, 8, 9, 19, 20, 22, 23, 24, 25, 28, 29, 40, 41, 45];
      const want = [
        'HI',
        'HI',
        'MID',
        'MID',
        'LO',
        'LO',
        'DK',
        'DK',
        'LO',
        'LO',
        'MID',
        'MID',
        'HI',
        'HI',
      ];
      expect(ks.map((k) => mod.chromeTone(r, k))).toEqual(want);
    });

    it('holoTone cycles on x + y', () => {
      expect(mod.holoTone(r, 0, 0)).toBe('HI');
      expect(mod.holoTone(r, 7, 0)).toBe('HI');
      expect(mod.holoTone(r, 1, 2)).toBe('LO');
      expect(mod.holoTone(r, 5, 5)).toBe('LO');
      expect(mod.holoTone(r, 2, 2)).toBe('MID');
    });

    it('foilTone cycles on x + 2y', () => {
      expect(mod.foilTone(r, 0, 0)).toBe('HI');
      expect(mod.foilTone(r, 2, 2)).toBe('HI');
      expect(mod.foilTone(r, 3, 0)).toBe('LO');
      expect(mod.foilTone(r, 1, 1)).toBe('LO');
      expect(mod.foilTone(r, 1, 0)).toBe('MID');
    });

    it('borderTone is flat for common', () => {
      expect(mod.borderTone(r, 'common', 0, 0)).toBe('MID');
      expect(mod.borderTone(r, 'common', 50, 70)).toBe('MID');
    });

    it('borderTone for rare reads y on the side edges and x elsewhere', () => {
      expect(mod.borderTone(r, 'rare', 3, 9)).toBe('MID');
      expect(mod.borderTone(r, 'rare', 50, 2)).toBe('HI');
      expect(mod.borderTone(r, 'rare', 97, 20)).toBe('LO');
    });

    it('borderTone delegates epic and legend', () => {
      for (const [x, y] of [
        [0, 0],
        [1, 2],
        [2, 2],
        [3, 0],
        [40, 9],
      ] as const) {
        expect(mod.borderTone(r, 'epic', x, y)).toBe(mod.holoTone(r, x, y));
        expect(mod.borderTone(r, 'legend', x, y)).toBe(mod.foilTone(r, x, y));
      }
    });

    it('gemTone shades by row', () => {
      expect([0, 1, 2, 3, 4].map((row) => mod.gemTone(r, row))).toEqual([
        'HI',
        'HI',
        'MID',
        'MID',
        'LO',
      ]);
    });

    it('ledTone lights by count and lit', () => {
      expect(mod.ledTone(pal, 0, false)).toBe(pal.redLo);
      expect(mod.ledTone(pal, 0, true)).toBe(pal.redLo);
      expect(mod.ledTone(pal, 3, true)).toBe('#ffb0a0');
      expect(mod.ledTone(pal, 3, false)).toBe(pal.redHi);
    });
  });

  describe('text', () => {
    it('measures the print width', () => {
      expect(mod.textW('SINCE NOV 2026')).toBe(55);
      expect(mod.textW('LV')).toBe(7);
    });

    it('fills one rect per lit pixel of a glyph', () => {
      const c = recordingContext(calls, sets);
      mod.text(c, '#', 0, 0, '#123456');
      expect(fills().length).toBe(11);
      calls.length = 0;
      mod.text(c, '?', 0, 0, '#123456');
      expect(fills().length).toBe(5);
    });

    it('falls back to the question mark glyph and uppercases', () => {
      const c = recordingContext(calls, sets);
      mod.text(c, '~', 0, 0, '#123456');
      const fallback = fills().map((f) => f.args);
      calls.length = 0;
      mod.text(c, '?', 0, 0, '#123456');
      expect(fallback).toEqual(fills().map((f) => f.args));
      calls.length = 0;
      mod.text(c, 'ab', 0, 0, '#123456');
      const lower = fills().map((f) => f.args);
      calls.length = 0;
      mod.text(c, 'AB', 0, 0, '#123456');
      expect(lower).toEqual(fills().map((f) => f.args));
    });

    it('advances four pixels per character in the given colour', () => {
      const c = recordingContext(calls, sets);
      mod.text(c, ' #', 10, 20, '#abcdef');
      const xs = fills().map((f) => f.args[0]);
      expect(Math.min(...xs.map(Number))).toBeGreaterThanOrEqual(14);
      expect(fills().every((f) => f.fillStyle === '#abcdef')).toBe(true);
    });
  });

  describe('painters', () => {
    it('exports the sizes', () => {
      expect([mod.CARD_W, mod.CARD_H, mod.PHOTO_PX, mod.PAGER_W, mod.PAGER_H]).toEqual([
        104, 146, 40, 34, 20,
      ]);
    });

    it('paintCardBase sizes the canvas for every tier and face', () => {
      for (const tier of TIERS) {
        for (const noPhoto of [true, false]) {
          for (const since of ['NOV 2026', null]) {
            const cv = document.createElement('canvas');
            expect(() => mod.paintCardBase(cv, pal, face({ tier, noPhoto, since }))).not.toThrow();
            expect([cv.width, cv.height]).toEqual([104, 146]);
          }
        }
      }
    });

    it('paintCardBase draws the star glints only for legend', () => {
      const count = (tier: CardTier) => {
        calls.length = 0;
        mod.paintCardBase(document.createElement('canvas'), pal, face({ tier }));
        return fills().filter((f) => f.fillStyle === '#ffffff').length;
      };
      expect(count('common')).toBe(0);
      expect(count('legend')).toBe(8);
    });

    it('paintCardBase draws the NO PHOTO print only without a photo', () => {
      const withText = (noPhoto: boolean) => {
        calls.length = 0;
        mod.paintCardBase(document.createElement('canvas'), pal, face({ noPhoto }));
        return fills().filter((f) => f.fillStyle === pal.mute).length;
      };
      expect(withText(true)).toBeGreaterThan(0);
      expect(withText(false)).toBe(0);
    });

    it('paintCardBase starts with the cut-corner ink box and clears first', () => {
      mod.paintCardBase(document.createElement('canvas'), pal, face());
      expect(calls[0]?.name).toBe('clearRect');
      expect(calls[0]?.args).toEqual([0, 0, 104, 146]);
      expect(fills()[0]?.args).toEqual([1, 0, 102, 146]);
      expect(fills()[0]?.fillStyle).toBe(pal.ink);
      expect(sets.get('imageSmoothingEnabled')).toBe(false);
    });

    it('paintCardTop sizes the canvas for every tier', () => {
      for (const tier of TIERS) {
        const cv = document.createElement('canvas');
        expect(() => mod.paintCardTop(cv, pal, { tier })).not.toThrow();
        expect([cv.width, cv.height]).toEqual([104, 146]);
        expect(fills().length).toBeGreaterThan(0);
      }
    });

    it('paintPager sizes the canvas and lights the LCD', () => {
      const cv = document.createElement('canvas');
      mod.paintPager(cv, pal, 3, false);
      expect([cv.width, cv.height]).toEqual([34, 20]);
      expect(fills()[0]?.args).toEqual([1, 2, 32, 18]);
      expect(fills().some((f) => f.fillStyle === '#a7c47f')).toBe(true);
      calls.length = 0;
      mod.paintPager(cv, pal, 120, true);
      expect(fills().some((f) => f.fillStyle === '#e2f4bf')).toBe(true);
      expect(fills().some((f) => f.fillStyle === '#ffb0a0')).toBe(true);
    });

    it('pixelPhoto crops the centre square with smoothing on', () => {
      const cv = document.createElement('canvas');
      const img = document.createElement('img');
      Object.defineProperty(img, 'naturalWidth', { value: 300 });
      Object.defineProperty(img, 'naturalHeight', { value: 200 });
      mod.pixelPhoto(cv, img);
      expect([cv.width, cv.height]).toEqual([40, 40]);
      const draws = calls.filter((c) => c.name === 'drawImage');
      expect(draws.length).toBe(1);
      expect(draws[0]?.args).toEqual([img, 50, 0, 200, 200, 0, 0, 40, 40]);
      expect(sets.get('imageSmoothingEnabled')).toBe(true);
      expect(sets.get('imageSmoothingQuality')).toBe('high');
    });

    it('every painter returns quietly without a 2d context', () => {
      available = false;
      const cv = document.createElement('canvas');
      const img = document.createElement('img');
      expect(() => {
        mod.paintCardBase(cv, pal, face());
        mod.paintCardTop(cv, pal, { tier: 'epic' });
        mod.paintPager(cv, pal, 2, true);
        mod.pixelPhoto(cv, img);
      }).not.toThrow();
      expect(calls.length).toBe(0);
    });
  });
});
