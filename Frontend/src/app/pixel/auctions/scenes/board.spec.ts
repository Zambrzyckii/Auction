import type { BoardRow } from '../mood';
import type { ScenePane, SceneEnv } from '../backdrop-engine';
import type * as ArtModule from './board-art';
import type * as BoardModule from './board';
import type * as LiveModule from './board-live';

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

const recordingContext = () => {
  const calls: unknown[][] = [];
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, prop) => {
      if (prop in t) return t[prop];
      return (...args: unknown[]) => {
        calls.push([prop, ...args]);
      };
    },
    set: (t, prop, value) => {
      t[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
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

const LIST: BoardRow[] = [
  { who: 'You', amount: 1300, me: true, lead: true },
  { who: 'alice', amount: 1250, me: false, lead: false },
  { who: 'cafebabe', amount: 1200, me: false, lead: false },
  { who: 'You', amount: 1150, me: true, lead: false },
  { who: 'rocco_77', amount: 1100, me: false, lead: false },
  { who: 'tina', amount: 1050, me: false, lead: false },
  { who: 'You', amount: 1000, me: true, lead: false },
  { who: 'dawn', amount: 950, me: false, lead: false },
];

const ITEM = { name: 'Knockoff Gold Chain', rarity: 'Legendary' };

const env = (over: Partial<SceneEnv> = {}): SceneEnv => ({
  mood: 'idle',
  since: 0,
  beat: null,
  still: false,
  left: 47.5,
  price: 1300,
  bids: 11,
  bidT: -1e9,
  extT: -1e9,
  item: ITEM,
  list: LIST,
  ...over,
});

const MOODS = ['idle', 'lead', 'outbid', 'won', 'lost', 'ended'] as const;
const SIZES: [number, number][] = [
  [193, 301],
  [122, 301],
  [40, 216],
  [28, 301],
];

describe('trading floor scene', () => {
  let art: typeof ArtModule;
  let board: typeof BoardModule;
  let live: typeof LiveModule;

  beforeAll(async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => looseContext() as never,
    );
    vi.resetModules();
    art = await import('./board-art');
    board = await import('./board');
    live = await import('./board-live');
    board.BOARD.init(pane(0, 193, 301));
  });

  afterAll(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  describe('smoke', () => {
    for (const [W, H] of SIZES) {
      it(`draws every mood on both sides at ${W}x${H}`, () => {
        let frames = 0;
        for (const side of [0, 1] as const) {
          for (const mood of MOODS) {
            for (const list of [[], LIST]) {
              for (const still of [false, true]) {
                const p = pane(side, W, H);
                const s = board.BOARD.init(p);
                const e = env({
                  mood,
                  still,
                  list,
                  bids: list.length,
                  item: list.length ? ITEM : null,
                  left: list.length ? 12.4 : null,
                });
                for (let i = 0; i < 3; i++) {
                  board.BOARD.draw(looseContext(), p, s, 1 + i / 30, e, 1 / 30);
                  frames++;
                }
              }
            }
          }
        }
        expect(frames).toBe(2 * MOODS.length * 2 * 2 * 3);
      });
    }
  });

  describe('scene object', () => {
    it('runs at 30 frames per second', () => {
      expect(board.BOARD.fps).toBe(30);
    });

    it('seeds the generator from the side', () => {
      const left = board.BOARD.init(pane(0, 193, 301));
      const right = board.BOARD.init(pane(1, 193, 301));
      expect(left.rnd()).toBe(art.rng(7)());
      expect(right.rnd()).toBe(art.rng(38)());
    });

    it('lays the left pane out with 216 flap cells', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      expect(s.W).toBe(193);
      expect(s.cells?.N).toBe(27);
      expect(s.cells?.c).toHaveLength(216);
    });

    it('builds the basket and the rail on the right pane', () => {
      const s = board.BOARD.init(pane(1, 193, 301));
      expect(s.rail).toBeTruthy();
      expect(s.basket?.back).toBeTruthy();
      expect(s.basket?.front).toBeTruthy();
    });

    it('relays the pane out when its size changes before a draw', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      board.BOARD.draw(looseContext(), pane(0, 122, 301), s, 1, env(), 1 / 30);
      expect([s.W, s.H, s.L.U]).toEqual([122, 301, 108]);
    });

    it('paints the cached wall first on both sides', () => {
      for (const side of [0, 1] as const) {
        const p = pane(side, 193, 301);
        const s = board.BOARD.init(p);
        const { ctx, calls } = recordingContext();
        board.BOARD.draw(ctx, p, s, 1, env(), 1 / 30);
        expect(calls[0]).toEqual(['drawImage', s.bg, 0, 0]);
      }
    });

    it('shakes the pane on a hit beat and puts the transform back', () => {
      const p = pane(0, 193, 301);
      const s = board.BOARD.init(p);
      const { ctx, calls } = recordingContext();
      board.BOARD.draw(ctx, p, s, 1, env({ beat: { kind: 'hit', k: 0 } }), 1 / 30);
      const transforms = calls.filter((c) => c[0] === 'setTransform');
      expect(transforms).toEqual([
        ['setTransform', 1, 0, 0, 1, 2, 0],
        ['setTransform', 1, 0, 0, 1, 0, 0],
      ]);
    });

    it('sets no transform without a beat', () => {
      const p = pane(1, 193, 301);
      const s = board.BOARD.init(p);
      const { ctx, calls } = recordingContext();
      board.BOARD.draw(ctx, p, s, 1, env(), 1 / 30);
      expect(calls.some((c) => c[0] === 'setTransform')).toBe(false);
    });
  });

  describe('rowsFor', () => {
    const N = 27;
    const nameL = N - 6;

    it('writes the sold card on a won lot with eight rows', () => {
      const { rows, meta } = live.rowsFor(env({ mood: 'won' }), N, 'won', 8);
      expect(rows).toHaveLength(8);
      expect(rows[0].trim()).toBe('* SOLD *');
      expect(rows[0].indexOf('*')).toBe((N - 8) >> 1);
      expect(rows[1].trim()).toBe('TO YOU');
      expect(rows[2]).toBe('FOR'.padEnd(nameL) + ' ' + '$1300'.padStart(5));
      expect(rows[3]).toBe(' '.repeat(N));
      expect(rows[4]).toBe('YOU'.padEnd(nameL) + ' ' + '1300'.padStart(5));
      expect(rows[7]).toBe('YOU'.padEnd(nameL) + ' ' + '1150'.padStart(5));
      expect(meta).toEqual(['sold', 'sold', 'sold', '', 'me', '', '', 'me']);
    });

    it('keeps only the sold card on four rows', () => {
      const { rows, meta } = live.rowsFor(env({ mood: 'won' }), N, 'won', 4);
      expect(rows).toHaveLength(4);
      expect(rows[3]).toBe(' '.repeat(N));
      expect(meta).toEqual(['sold', 'sold', 'sold', '']);
    });

    it('shows a pending lot when there are no bids and no item', () => {
      const { rows, meta } = live.rowsFor(env({ list: [], item: null, price: 50 }), N, 'idle', 4);
      expect(rows.map((r) => r.trim())).toEqual(['LOT', 'PENDING', '', 'OPENS SOON']);
      expect(rows[0].indexOf('L')).toBe((N - 3) >> 1);
      expect(meta).toEqual(['dim', 'dim', '', 'dim']);
    });

    it('shows the start price when there are no bids and an item', () => {
      const { rows, meta } = live.rowsFor(env({ list: [], price: 15 }), N, 'idle', 4);
      expect(rows[0].trim()).toBe('NO BIDS');
      expect(rows[1]).toBe(' '.repeat(N));
      expect(rows[2]).toBe('START'.padEnd(nameL) + ' ' + '15'.padStart(5));
      expect(rows[3]).toBe(' '.repeat(N));
      expect(meta).toEqual(['dim', '', 'dim', '']);
    });

    it('marks my row, the lead row and both', () => {
      const list: BoardRow[] = [
        { who: 'a', amount: 4, me: true, lead: true },
        { who: 'b', amount: 3, me: true, lead: false },
        { who: 'c', amount: 2, me: false, lead: true },
        { who: 'd', amount: 1, me: false, lead: false },
      ];
      expect(live.rowsFor(env({ list }), N, 'idle', 4).meta).toEqual(['melead', 'me', 'lead', '']);
    });

    it('upper-cases names, strips odd characters and cuts them to N - 6', () => {
      const list: BoardRow[] = [
        { who: 'ro,cco_77 x', amount: 123456, me: false, lead: false },
        { who: 'a$+-.,b', amount: 12, me: false, lead: false },
      ];
      const { rows } = live.rowsFor(env({ list }), 12, 'lead', 4);
      expect(rows[0]).toBe('ROCCO7 23456');
      expect(rows[1]).toBe('A$+-.B    12');
    });

    it('cuts to R rows and pads short lists with blanks', () => {
      expect(live.rowsFor(env(), N, 'idle', 4).rows).toHaveLength(4);
      const two = live.rowsFor(env({ list: LIST.slice(0, 2) }), N, 'idle', 8);
      expect(two.rows).toHaveLength(8);
      expect(two.rows[2]).toBe(' '.repeat(N));
    });
  });

  describe('helper boundaries', () => {
    it('rowMeta', () => {
      expect(live.rowMeta({ who: '', amount: 0, me: true, lead: true })).toBe('melead');
      expect(live.rowMeta({ who: '', amount: 0, me: true, lead: false })).toBe('me');
      expect(live.rowMeta({ who: '', amount: 0, me: false, lead: true })).toBe('lead');
      expect(live.rowMeta({ who: '', amount: 0, me: false, lead: false })).toBe('');
    });

    it('steamLook', () => {
      const { paper, paperR, steel } = art.P;
      expect([0.3999999, 0.4].map(live.steamLook)).toEqual([paper, paperR[1]]);
      expect([0.7499999, 0.75].map(live.steamLook)).toEqual([paperR[1], steel[3]]);
    });

    it('digitColour', () => {
      const { glow, thi, rhi, paper } = art.P;
      expect(live.digitColour('lead')).toBe(glow.green);
      expect(live.digitColour('won')).toBe(thi);
      expect(live.digitColour('outbid')).toBe(rhi);
      expect(['idle', 'lost', 'ended'].map((m) => live.digitColour(m as 'idle'))).toEqual([
        paper,
        paper,
        paper,
      ]);
    });

    it('odoTag', () => {
      expect(live.odoTag('won', null, false)).toBe('SOLD');
      expect(live.odoTag('idle', null, false)).toBe('WAIT');
      expect(live.odoTag('lead', ITEM, true)).toBe('LAST');
      expect(live.odoTag('outbid', ITEM, false)).toBe('OPEN');
      expect(live.odoTag('idle', ITEM, false)).toBe('OPEN');
      expect(live.odoTag('lost', ITEM, false)).toBe('SHUT');
      expect(live.odoTag('ended', ITEM, true)).toBe('SHUT');
    });

    it('marqueeText', () => {
      expect(live.marqueeText('won', 'chain', 1300, 4, false)).toBe('SOLD TO YOU * $1300 * ');
      expect(live.marqueeText('lost', 'chain', 1300, 4, true)).toBe('CLOSED * ');
      expect(live.marqueeText('ended', 'chain', 1300, 4, true)).toBe('CLOSED * CHAIN * ');
      expect(live.marqueeText('lead', 'chain', 1300, 4, true)).toBe('FINAL SECONDS * HIGH 1300 * ');
      expect(live.marqueeText('idle', 'chain', 1300, 4, false)).toBe(
        'CHAIN * HIGH 1300 * BIDS 4 * ',
      );
      expect(live.marqueeText('idle', 'chain', 1300, 0, false)).toBe(
        'CHAIN * HIGH 1300 * BIDS 0 * ',
      );
    });

    it('marqueeColour', () => {
      const { thi, rhi, glow, amber } = art.P;
      expect(live.marqueeColour('won', true)).toBe(thi);
      expect(live.marqueeColour('lead', true)).toBe(rhi);
      expect(live.marqueeColour('outbid', false)).toBe(rhi);
      expect(live.marqueeColour('lead', false)).toBe(glow.green);
      expect(live.marqueeColour('idle', false)).toBe(amber[2]);
      expect(live.marqueeColour('lost', false)).toBe(amber[2]);
    });

    it('ledColour', () => {
      const { glow, amber, rhi, thi } = art.P;
      expect([0, 1, 3].map((i) => live.ledColour('lead', i))).toEqual([
        amber[2],
        glow.green,
        amber[2],
      ]);
      expect([0, 1, 3].map((i) => live.ledColour('outbid', i))).toEqual([amber[2], rhi, amber[2]]);
      expect([0, 5].map((i) => live.ledColour('won', i))).toEqual([thi, thi]);
      expect([0, 1, 4].map((i) => live.ledColour('idle', i))).toEqual([
        glow.green,
        amber[2],
        glow.green,
      ]);
    });

    it('ledCount', () => {
      expect(live.ledCount('idle', 81, 9, 0)).toBe(81);
      expect(live.ledCount('ended', 81, 9, 0)).toBe(0);
      expect(live.ledCount('lost', 81, 1, 0)).toBe(75);
      expect(live.ledCount('lost', 81, 1.1666, 0)).toBe(75);
      expect(live.ledCount('lost', 81, 1.1667, 0)).toBe(74);
      expect(live.ledCount('lost', 81, 30, 0)).toBe(0);
    });

    it('boardTitle', () => {
      expect(live.boardTitle('won')).toBe('SOLD');
      expect(live.boardTitle('lost')).toBe('CLOSED');
      expect(live.boardTitle('ended')).toBe('CLOSED');
      expect(live.boardTitle('idle')).toBe('BIDS');
      expect(live.boardTitle('lead')).toBe('BIDS');
    });

    it('lotClock', () => {
      expect(live.lotClock(null, 'won', null)).toBe('SOLD');
      expect(live.lotClock(null, 'ended', ITEM)).toBe('CLOSED');
      expect(live.lotClock(null, 'idle', null)).toBe('--:--');
      expect(live.lotClock(59, 'lead', ITEM)).toBe('0:59');
      expect(live.lotClock(60, 'lead', ITEM)).toBe('1:00');
      expect(live.lotClock(605, 'lead', ITEM)).toBe('10:05');
      expect(live.lotClock(0, 'won', null)).toBe('0:00');
    });

    it('lotClockColour', () => {
      const { rhi, thi, glow } = art.P;
      expect(live.lotClockColour(true, 'won')).toBe(rhi);
      expect(live.lotClockColour(false, 'won')).toBe(thi);
      expect(live.lotClockColour(false, 'lead')).toBe(glow.green);
    });

    it('amt', () => {
      expect([0, 9999, 10000, 999999, 1e6].map(live.amt)).toEqual([
        '0',
        '9999',
        '10K',
        '999K',
        'MAX',
      ]);
      expect(live.amt(9999.4)).toBe('9999');
      expect(live.amt(9999.5)).toBe('10K');
    });

    it('lostPower', () => {
      expect(live.lostPower(true, 9, null)).toBe(0.45);
      expect(live.lostPower(false, 0, null)).toBe(1);
      expect(live.lostPower(false, 2.5, null)).toBeCloseTo(0.45, 12);
      expect(live.lostPower(false, 9, null)).toBeCloseTo(0.45, 12);
      const hit = live.lostPower(false, 0, { kind: 'fade', k: 1 / 6 });
      expect(hit).toBeCloseTo(0.75, 12);
      expect(live.lostPower(false, 0, { kind: 'hit', k: 1 / 6 })).toBe(1);
    });

    it('gearSpeed', () => {
      expect(live.gearSpeed(true, 1, 2, 0.1)).toBe(0);
      expect(live.gearSpeed(false, 1, 2, 0.1)).toBeCloseTo(1.3, 12);
      expect(live.gearSpeed(false, 1, 0, 0.1)).toBeCloseTo(0.84, 12);
      expect(live.gearSpeed(false, 1, 0, 1)).toBe(0);
    });

    it('clockLeft and lotLeft', () => {
      expect(live.clockLeft(null, false, 5, 0)).toBe(0);
      expect(live.clockLeft(40, true, 5, 0)).toBe(40);
      expect(live.clockLeft(40, false, 5, 0)).toBe(35);
      expect(live.clockLeft(3, false, 5, 0)).toBe(0);
      expect(live.lotLeft(null, false, 5, 0)).toBeNull();
      expect(live.lotLeft(47.5, true, 5, 0)).toBe(47);
      expect(live.lotLeft(47.5, false, 5, 0)).toBe(42);
      expect(live.lotLeft(3, false, 5, 0)).toBe(0);
    });

    it('tintAlpha', () => {
      expect(live.tintAlpha('lead', false, 1)).toBe(0.18);
      expect(live.tintAlpha('melead', true, 1)).toBe(0.22);
      expect(live.tintAlpha('melead', false, 0)).toBe(0.22);
      expect(live.tintAlpha('melead', false, Math.PI / 4.8)).toBeCloseTo(0.28, 12);
    });

    it('beaconWidth', () => {
      expect([0, 1, 2, 3, 4].map(live.beaconWidth)).toEqual([1, 2, 2, 3, 3]);
    });

    it('bellRing', () => {
      expect(live.bellRing(0)).toBe(1);
      expect(live.bellRing(1.2)).toBeCloseTo(0.5, 12);
      expect(live.bellRing(2)).toBe(0);
      expect(live.bellRing(5.5)).toBe(0.6);
      expect(live.bellRing(5.7)).toBe(0);
      expect(live.bellRing(10.5)).toBe(0.6);
    });

    it('steamRate', () => {
      expect(live.steamRate('outbid', true, 9, 0)).toBe(6);
      expect(live.steamRate('lead', true, 9, 0)).toBe(4);
      expect(live.steamRate('lost', false, 2.99, 0)).toBe(1);
      expect(live.steamRate('lost', false, 3, 0)).toBe(0);
      expect(live.steamRate('ended', false, 3, 0)).toBe(0);
      expect(live.steamRate('idle', false, 3, 0)).toBe(1.4);
    });

    it('tapeFall', () => {
      expect(live.tapeFall(false, false, 5, 6)).toBe(0);
      expect(live.tapeFall(true, false, 5, 6)).toBe(1);
      expect(live.tapeFall(true, true, 5, 6)).toBe(99);
      expect(live.tapeFall(true, false, -9, 6)).toBe(99);
    });

    it('tapeSway', () => {
      expect(live.tapeSway(true, Math.PI / 2 / 0.83)).toBe(0);
      expect(live.tapeSway(false, 0)).toBe(0);
      expect(live.tapeSway(false, Math.PI / 2 / 0.83)).toBe(1);
      expect(live.tapeSway(false, (3 * Math.PI) / 2 / 0.83)).toBe(0);
    });
  });

  describe('update on a fresh state', () => {
    const small: BoardRow[] = [
      { who: 'a', amount: 150, me: false, lead: true },
      { who: 'b', amount: 100, me: true, lead: false },
    ];

    it('seeds the tape from the list with OPEN when every bid fits', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ list: small, bids: 2, price: 150 }), 1 / 30);
      const { dim, green, red } = art.P.tape;
      expect(s.tape?.lines.map((l) => l.txt)).toEqual(['OPEN', '100', '+50', '150']);
      expect(s.tape?.lines.map((l) => l.col)).toEqual([dim, green, dim, red]);
      expect(s.tape?.lines.map((l) => l.pos)).toEqual([0, 7, 14, 21]);
      expect(s.tape?.target).toBe(28);
      expect(s.tapeLast).toBe(150);
    });

    it('leaves out OPEN when there are more bids than rows', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ list: small, bids: 5, price: 150 }), 1 / 30);
      expect(s.tape?.lines.map((l) => l.txt)).toEqual(['100', '+50', '150']);
    });

    it('prints the start price when there are no bids but an item', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ list: [], bids: 0, price: 15 }), 1 / 30);
      expect(s.tape?.lines.map((l) => l.txt)).toEqual(['15']);
    });

    it('ends a won tape with SOLD', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ mood: 'won', list: small, bids: 2, price: 150 }), 1 / 30);
      expect(s.tape?.lines.at(-1)).toMatchObject({ txt: 'SOLD', col: art.P.tape.gold });
    });

    it('queues the delta and the price on a later bid', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ list: small, bids: 2, price: 150 }), 1 / 30);
      const next: BoardRow[] = [{ who: 'c', amount: 200, me: false, lead: true }, ...small];
      live.update(s, 2, env({ list: next, bids: 3, price: 200, bidT: 2 }), 1 / 30);
      expect(s.tape?.queue.map((l) => l.txt)).toEqual(['+50', '200']);
      expect(s.tape?.queue.map((l) => l.col)).toEqual([art.P.tape.dim, art.P.tape.red]);
      expect(s.tapeLast).toBe(200);
      expect(s.caps).toHaveLength(1);
      expect(s.odo).toEqual({ from: 150, to: 200, t0: 2 });
    });

    it('queues every bid above the last printed price, oldest first', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ list: small, bids: 2, price: 150 }), 1 / 30);
      const next: BoardRow[] = [
        { who: 'd', amount: 260, me: false, lead: true },
        { who: 'c', amount: 200, me: false, lead: false },
        ...small,
      ];
      live.update(s, 2, env({ list: next, bids: 4, price: 260, bidT: 2 }), 1 / 30);
      expect(s.tape?.queue.map((l) => l.txt)).toEqual(['+50', '200', '+60', '260']);
    });

    it('reseeds when the price drops', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ list: small, bids: 2, price: 150 }), 1 / 30);
      const next: BoardRow[] = [{ who: 'a', amount: 120, me: false, lead: true }];
      live.update(s, 2, env({ list: next, bids: 1, price: 120, bidT: 2 }), 1 / 30);
      expect(s.tape?.queue).toEqual([]);
      expect(s.tape?.lines.map((l) => l.txt)).toEqual(['OPEN', '120']);
      expect(s.tapeLast).toBe(120);
    });

    it('rebuilds the tape on every still frame', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      live.update(s, 1, env({ list: small, bids: 2, price: 150, still: true }), 0);
      live.update(s, 1, env({ list: small.slice(0, 1), bids: 1, price: 150, still: true }), 0);
      expect(s.tape?.lines.map((l) => l.txt)).toEqual(['OPEN', '150']);
    });
  });

  describe('heatTarget', () => {
    it('follows the mood and the pressure of recent bids', () => {
      const s = board.BOARD.init(pane(0, 193, 301));
      expect(live.heatTarget(s, 0, env({ mood: 'won' }))).toBe(1);
      expect(live.heatTarget(s, 0, env({ mood: 'lost' }))).toBe(0.02);
      expect(live.heatTarget(s, 0, env({ mood: 'ended' }))).toBe(0.04);
      expect(live.heatTarget(s, 0, env({ mood: 'idle', left: null }))).toBe(0.12);
      expect(live.heatTarget(s, 0, env({ mood: 'lead', left: 120 }))).toBe(0.42);
      s.bidTimes = [1, 2, 3];
      expect(live.heatTarget(s, 0, env({ mood: 'lead', left: 0 }))).toBeCloseTo(0.42 + 0.14, 12);
      expect(live.heatTarget(s, 0, env({ mood: 'outbid', left: 120 }))).toBeCloseTo(
        0.86 + 0.09 * 0.5,
        12,
      );
    });
  });
});
