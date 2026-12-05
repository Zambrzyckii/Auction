import { CAR_POOL, WALKER_POOL, pickLook, propOf } from './crowd';

const stubContext = () => ({
  measureText: (str: string) => ({ width: str.length * 5 }),
  getImageData: (_x: number, _y: number, w: number, h: number) => ({
    data: new Uint8ClampedArray(w * h * 4),
    width: w,
    height: h,
  }),
  createImageData: (w: number, h: number) => ({
    data: new Uint8ClampedArray(w * h * 4),
    width: w,
    height: h,
  }),
});

const looseContext = () =>
  new Proxy(stubContext() as Record<string | symbol, unknown>, {
    get: (t, prop) => (prop in t ? t[prop] : () => undefined),
    set: (t, prop, value) => {
      t[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

describe('street crowd pools', () => {
  it('holds the four original cars and at least four new ones', () => {
    expect(CAR_POOL).toEqual(expect.arrayContaining(['taxi', 'wagon', 'sedan', 'van']));
    expect(CAR_POOL.length).toBeGreaterThanOrEqual(8);
    expect(new Set(CAR_POOL).size).toBe(CAR_POOL.length);
  });

  it('holds the original looks and at least six new ones', () => {
    const original = ['boombox', 'suit', 'hoodie', 'jogger', 'shopper', 'grandpa', 'courier'];

    expect(WALKER_POOL).toEqual(expect.arrayContaining([...original, 'clerk']));
    expect(WALKER_POOL.length).toBeGreaterThanOrEqual(8 + 6);
    expect(new Set(WALKER_POOL).size).toBe(WALKER_POOL.length);
  });

  it('gives the stroller and the dog to their walkers only', () => {
    expect(propOf('parent')).toBe('stroller');
    expect(propOf('dogwalker')).toBe('dog');
    expect(propOf('picker')).toBe('cart');
    expect(propOf('suit')).toBeUndefined();
  });

  describe('pickLook', () => {
    it('never repeats a look that is in use while the pool has a free one', () => {
      const inUse = WALKER_POOL.slice(0, WALKER_POOL.length - 1);

      for (const roll of [0, 0.3, 0.7, 0.999999]) {
        expect(pickLook(WALKER_POOL, inUse, roll)).toBe(WALKER_POOL[WALKER_POOL.length - 1]);
      }
    });

    it('can reach every free look', () => {
      const reached = new Set<string>();
      for (let k = 0; k < 100; k++) reached.add(pickLook(WALKER_POOL, ['suit', 'punk'], k / 100));

      expect(reached.size).toBe(WALKER_POOL.length - 2);
      expect(reached.has('suit')).toBe(false);
    });

    it('falls back to the whole pool when every look is in use', () => {
      expect(CAR_POOL).toContain(pickLook(CAR_POOL, CAR_POOL, 0.5));
    });
  });

  describe('sprites', () => {
    let actors: typeof import('./actors');
    let scene: typeof import('./scene');

    beforeAll(async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () => looseContext() as never,
      );
      vi.resetModules();
      actors = await import('./actors');
      scene = await import('./scene');
    });

    afterAll(() => {
      vi.restoreAllMocks();
    });

    it('has a drawn look for every walker in the pool', () => {
      for (const look of WALKER_POOL) expect(scene.PEOPLE[look], look).toBeDefined();
    });

    it('renders every walker look in all four walk frames', () => {
      for (const look of WALKER_POOL)
        for (let f = 0; f < 4; f++)
          expect(() => actors.person(scene.PEOPLE[look], f), `${look} ${f}`).not.toThrow();
    });

    it('renders every car in all four wheel frames, both ways', () => {
      for (const kind of CAR_POOL)
        for (let f = 0; f < 4; f++) {
          expect(() => actors.car(kind, f), `${kind} ${f}`).not.toThrow();
          expect(() => actors.car(kind, f, true), `${kind} ${f} left`).not.toThrow();
        }
    });

    it('renders the props in all four frames', () => {
      for (let f = 0; f < 4; f++) {
        expect(() => actors.stroller(f)).not.toThrow();
        expect(() => actors.dog(f)).not.toThrow();
      }
      expect(() => actors.cart()).not.toThrow();
    });
  });
});
