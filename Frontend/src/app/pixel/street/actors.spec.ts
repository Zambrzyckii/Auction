import type { PersonSpec } from './actors';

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

describe('person sprite headroom', () => {
  let actors: typeof import('./actors');
  let pix: typeof import('./pix');

  beforeAll(async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => looseContext() as never,
    );
    vi.resetModules();
    actors = await import('./actors');
    pix = await import('./pix');
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  const HAIRS = ['short', 'long', 'cap', 'beanie', 'bald', 'mohawk', 'hardhat'] as const;
  const POSES = ['walk', 'idle', 'gesture'] as const;

  const rowFilled = (s: InstanceType<typeof pix.Sprite>, y: number) =>
    Array.from({ length: s.w }, (_, x) => s.get(x, y)).some((c) => c !== null);

  const specOf = (hair: (typeof HAIRS)[number], pose: (typeof POSES)[number]): PersonSpec => ({
    skin: pix.R.skinA,
    hair,
    hairRamp: pix.R.hair,
    capRamp: pix.R.gum,
    top: pix.R.red,
    bottom: pix.R.denim,
    pose,
  });

  it('keeps the top row empty for every hair kind, pose and frame', () => {
    for (const hair of HAIRS)
      for (const pose of POSES)
        for (let f = 0; f < 4; f++) {
          const s = actors.person(specOf(hair, pose), f);
          expect(rowFilled(s, 0), `${hair} ${pose} frame ${f}`).toBe(false);
        }
  });

  it('draws the mohawk and the beanie whole on the bob frames', () => {
    for (const hair of ['mohawk', 'beanie'] as const)
      for (const f of [0, 1, 2, 3]) {
        const s = actors.person(specOf(hair, 'walk'), f),
          top = Array.from({ length: s.h }, (_, y) => y).find((y) => rowFilled(s, y)) ?? -1;
        expect(top, `${hair} frame ${f}`).toBeGreaterThanOrEqual(1);
      }
  });

  it('keeps the feet on the ground line the scene anchors to', () => {
    expect(actors.PERSON_H - actors.PERSON_LIFT).toBe(2);
    for (let f = 0; f < 4; f++) {
      const s = actors.person(specOf('mohawk', 'walk'), f);
      expect(s.h).toBe(actors.PERSON_H);
      expect(rowFilled(s, s.h - 1)).toBe(true);
      expect(rowFilled(s, s.h - 1 - 3)).toBe(true);
    }
  });
});
