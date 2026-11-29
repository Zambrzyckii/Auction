import type { DeskWallet } from './desk-watch';
import type * as Art from './desk-art';
import type * as Kit from './desk-kit';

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

const digest = (c: readonly (string | null | undefined)[]) => {
  let h = 0x811c9dc5;
  for (const ch of c.map((v) => v ?? '.').join(',')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
};

const WALLETS: Record<string, DeskWallet | null> = {
  setup: null,
  broke: { availableFunds: 12, lockedFunds: 0, lifetimeTurnover: 2350 },
  fresh: { availableFunds: 300, lockedFunds: 0, lifetimeTurnover: 0 },
  roll: { availableFunds: 4820, lockedFunds: 1350, lifetimeTurnover: 48200 },
  fat: { availableFunds: 1284500, lockedFunds: 62000, lifetimeTurnover: 9870000 },
  moth: { availableFunds: 0, lockedFunds: 0, lifetimeTurnover: 950 },
  wad: { availableFunds: 240000, lockedFunds: 12500, lifetimeTurnover: 610000 },
  top: { availableFunds: 1412000, lockedFunds: 0, lifetimeTurnover: 10240000 },
};

const WIDE_467 = {
  setup: {
    room: '551f0e2c',
    tape: '6c5566b',
    machine: '5bdba32e',
    box: '2a6052e0',
    cash: '58c3ca32',
  },
  broke: {
    room: '551f0e2c',
    tape: 'e73b6f6b',
    machine: '83699b02',
    box: 'f4df5114',
    cash: '733afc55',
  },
  fresh: {
    room: '551f0e2c',
    tape: 'c3fc7309',
    machine: '38048602',
    box: 'f4df5114',
    cash: 'a438f249',
  },
  roll: {
    room: '551f0e2c',
    tape: 'e367e307',
    machine: '2b8ff512',
    box: '7a5a9756',
    cash: 'db466715',
  },
  fat: {
    room: '875818b7',
    tape: '94e86913',
    machine: '32df7434',
    box: '7a5a9756',
    cash: '8fc55270',
  },
  moth: {
    room: '551f0e2c',
    tape: '61d733c2',
    machine: 'b85334f2',
    box: 'f4df5114',
    cash: 'f4d4e4e3',
  },
  wad: {
    room: '7e896288',
    tape: '95f2385',
    machine: '972f771c',
    box: '7a5a9756',
    cash: '785c2c09',
  },
  top: {
    room: '875818b7',
    tape: '9eb9fff4',
    machine: '5757a5d6',
    box: 'f4df5114',
    cash: '8fc55270',
  },
};

const NARROW_182 = {
  setup: {
    room: '4e5ed61c',
    tape: '16a0be6b',
    machine: '39b3d6d8',
    box: '9a5c2e4c',
    cash: '7eca1959',
  },
  broke: {
    room: '4e5ed61c',
    tape: 'b33e8fab',
    machine: '5c421a8f',
    box: 'afe996e3',
    cash: 'f7ee7306',
  },
  fresh: {
    room: '4e5ed61c',
    tape: 'a2f876c3',
    machine: '7874b2bb',
    box: 'afe996e3',
    cash: '34bb84ce',
  },
  roll: {
    room: '4e5ed61c',
    tape: '33ce8e40',
    machine: '49050be0',
    box: '51b046f',
    cash: '2911a5e4',
  },
  fat: {
    room: 'ca637574',
    tape: 'ee5e1c4e',
    machine: '73c46d0f',
    box: '51b046f',
    cash: 'a2ec1fe1',
  },
  moth: {
    room: '4e5ed61c',
    tape: '859bb6c2',
    machine: '5fe92ea8',
    box: 'afe996e3',
    cash: '6ba489c4',
  },
  wad: {
    room: 'c7336be5',
    tape: 'bee922d0',
    machine: '881339fb',
    box: '51b046f',
    cash: 'a6f12589',
  },
  top: {
    room: 'ca637574',
    tape: 'da64fbf5',
    machine: 'eefe176c',
    box: 'afe996e3',
    cash: 'a2ec1fe1',
  },
};

describe('wallet desk art', () => {
  let art: typeof Art;
  let kit: typeof Kit;

  beforeAll(async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => looseContext() as never,
    );
    vi.resetModules();
    art = await import('./desk-art');
    kit = await import('./desk-kit');
  });

  afterAll(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  describe('deskLayout', () => {
    it('places the wide desk in three columns', () => {
      const L = kit.deskLayout(467, 'wide');
      expect(L).toEqual({
        W: 467,
        H: 184,
        mode: 'wide',
        wallBottom: 106,
        lipY: 150,
        apronY: 155,
        cash: { x: 89, y: 146 },
        box: { x: 243, y: 143 },
        mach: { x: 388, y: 147 },
        win: { x: 159, y: 10, w: 168, h: 82 },
        lamp: { x: 89, y: 30 },
      });
    });

    it('stacks the narrow desk with the machine at the back', () => {
      const L = kit.deskLayout(182, 'narrow');
      expect(L).toEqual({
        W: 182,
        H: 420,
        mode: 'narrow',
        wallBottom: 100,
        lipY: 400,
        apronY: 405,
        mach: { x: 91, y: 158 },
        box: { x: 91, y: 250 },
        cash: { x: 91, y: 366 },
        win: { x: 6, y: 8, w: 76, h: 70 },
        lamp: { x: 170, y: 6 },
      });
    });
  });

  describe('paintDesk', () => {
    it('returns five layers of the layout size', () => {
      const wide = art.paintDesk(467, 'wide', null);
      expect(Object.keys(wide.layers)).toEqual(['room', 'tape', 'machine', 'box', 'cash']);
      for (const s of Object.values(wide.layers)) expect([s.w, s.h]).toEqual([467, 184]);
      const narrow = art.paintDesk(182, 'narrow', null);
      for (const s of Object.values(narrow.layers)) expect([s.w, s.h]).toEqual([182, 420]);
    });

    it('leaves the tape layer empty while the wallet is being set up', () => {
      const { layers } = art.paintDesk(467, 'wide', null);
      expect(layers.tape.c.every((v) => v === null)).toBe(true);
    });

    describe.each([
      ['wide 467', 467, 'wide' as const, WIDE_467],
      ['narrow 182', 182, 'narrow' as const, NARROW_182],
    ])('%s', (_name, width, mode, expected) => {
      it.each(Object.keys(WALLETS))('paints the %s wallet like the mockup', (key) => {
        const { layers } = art.paintDesk(width, mode, WALLETS[key]);
        const got = {
          room: digest(layers.room.c),
          tape: digest(layers.tape.c),
          machine: digest(layers.machine.c),
          box: digest(layers.box.c),
          cash: digest(layers.cash.c),
        };
        expect(got).toEqual(expected[key as keyof typeof expected]);
      });
    });
  });
});
