import type { Tint } from './daycycle';
import {
  BANNERS,
  CYCLE_S,
  MOON_AT,
  SKY_GAP,
  SKY_RUN,
  cycleAt,
  isNight,
  litCount,
  moonAlpha,
  nextSky,
  phaseAt,
  pickSky,
  skyDue,
  skyDuration,
  starField,
  tintAt,
} from './daycycle';
import { MAX_LINE_W, lineWidth } from './dialogue';

const blank = (): Tint => ({ r: 0, g: 0, b: 0, sky: 0, street: 0, night: 0 });
const at = (seconds: number): Tint => tintAt(seconds, blank());

describe('day cycle', () => {
  it('lasts eight minutes and starts at dusk with no tint', () => {
    const start = at(0);

    expect(CYCLE_S).toBe(480);
    expect(phaseAt(0)).toBe('dusk');
    expect(start.sky).toBe(0);
    expect(start.street).toBe(0);
    expect(start.night).toBe(0);
  });

  it('runs dusk, night, dawn and back to dusk', () => {
    expect([0, 30, 60, 200, 340, 350, 420, 450, 479].map(phaseAt)).toEqual([
      'dusk',
      'dusk',
      'night',
      'night',
      'night',
      'night',
      'dawn',
      'dawn',
      'dusk',
    ]);
  });

  it('repeats every cycle', () => {
    expect(cycleAt(CYCLE_S + 12)).toBeCloseTo(cycleAt(12));
    expect(phaseAt(CYCLE_S * 3 + 200)).toBe('night');
    const later = at(CYCLE_S + 100),
      first = at(100);

    for (const key of Object.keys(first) as (keyof Tint)[])
      expect(later[key]).toBeCloseTo(first[key]);
  });

  it('keeps every tint value in range and the street lighter than the sky', () => {
    for (let s = 0; s <= CYCLE_S; s += 5) {
      const t = at(s);

      for (const channel of [t.r, t.g, t.b]) {
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(255);
      }
      for (const amount of [t.sky, t.street, t.night]) {
        expect(amount).toBeGreaterThanOrEqual(0);
        expect(amount).toBeLessThanOrEqual(1);
      }
      expect(t.street, `${s}`).toBeLessThanOrEqual(t.sky);
    }
  });

  it('is darkest and fully night in the middle of the night, and never too heavy to read', () => {
    const mid = at(CYCLE_S * 0.4);

    expect(mid.night).toBe(1);
    expect(mid.sky).toBeLessThanOrEqual(0.5);
    expect(mid.street).toBeLessThanOrEqual(0.3);
    expect(isNight(mid.night)).toBe(true);
    expect(isNight(at(0).night)).toBe(false);
  });

  it('turns the night up through the dusk and down through the dawn', () => {
    const night = (s: number) => at(s).night;

    expect(night(20)).toBeGreaterThan(night(0));
    expect(night(50)).toBeGreaterThan(night(20));
    expect(night(380)).toBeGreaterThan(night(420));
    expect(night(420)).toBeGreaterThan(night(460));
  });

  it('lights windows one by one as the night comes and puts them out in reverse', () => {
    const total = 100;

    expect(litCount(total, 0)).toBe(0);
    expect(litCount(total, 0.5)).toBe(50);
    expect(litCount(total, 1)).toBe(total);
    expect(litCount(total, 1.5)).toBe(total);
    expect(litCount(total, -1)).toBe(0);
    let last = 0;
    for (let s = 0; s <= 120; s += 2) {
      const lit = litCount(total, at(s).night);

      expect(lit).toBeGreaterThanOrEqual(last);
      last = lit;
    }
  });
});

describe('sky events', () => {
  it('waits 45 to 120 s between events', () => {
    expect(SKY_GAP).toEqual({ min: 45, max: 120 });
    expect(nextSky(10, 0)).toBe(55);
    expect(nextSky(10, 1)).toBe(130);
  });

  it('starts one only when none is running and the time has come', () => {
    expect(skyDue(false, 60, 60)).toBe(true);
    expect(skyDue(false, 59, 60)).toBe(false);
    expect(skyDue(true, 600, 60)).toBe(false);
  });

  it('flies a shooting star only at night', () => {
    const rolls = Array.from({ length: 100 }, (_, k) => k / 100);

    expect(rolls.map((roll) => pickSky(0, roll))).not.toContain('star');
    expect(rolls.map((roll) => pickSky(0.59, roll))).not.toContain('star');
    expect(rolls.map((roll) => pickSky(1, roll))).toContain('star');
    expect(pickSky(1, 0.99999)).toBe('star');
  });

  it('picks the plane, the helicopter, the blimp and the birds by day', () => {
    const picks = new Set(Array.from({ length: 100 }, (_, k) => pickSky(0, k / 100)));

    expect(picks).toEqual(new Set(['plane', 'heli', 'blimp', 'birds']));
  });

  it('crosses the view in a few seconds, and a star in about one', () => {
    for (const kind of ['plane', 'heli', 'birds'] as const) {
      expect(skyDuration(kind, 476), kind).toBeGreaterThan(5);
      expect(skyDuration(kind, 476), kind).toBeLessThan(30);
    }
    expect(skyDuration('blimp', 476)).toBeCloseTo((476 + SKY_RUN.blimp.length + 20) / 12);
    expect(skyDuration('star', 476)).toBeLessThan(2);
  });

  it('runs a banner plane until its trailing edge has left the view', () => {
    expect(skyDuration('plane', 476, 70)).toBeCloseTo(
      skyDuration('plane', 476) + 70 / SKY_RUN.plane.speed,
    );
    expect(skyDuration('star', 476, 70)).toBe(skyDuration('star', 476));
  });

  it('keeps the flights above the street roofs', () => {
    for (const run of Object.values(SKY_RUN)) expect(run.y).toBeLessThan(20);
  });

  it('flies banners that fit the bubble width limit', () => {
    expect(BANNERS.length).toBeGreaterThanOrEqual(3);
    for (const line of BANNERS) expect(lineWidth(line), line).toBeLessThanOrEqual(MAX_LINE_W);
  });
});

describe('moon', () => {
  it('stays out until the night is well on, and is solid at full night', () => {
    expect(moonAlpha(0)).toBe(0);
    expect(moonAlpha(0.5)).toBe(0);
    expect(moonAlpha(0.75)).toBeCloseTo(0.5);
    expect(moonAlpha(1)).toBe(1);
    expect(moonAlpha(at(27).night)).toBe(0);
    expect(moonAlpha(at(420).night)).toBe(0);
  });
});

describe('star field', () => {
  it('is the same every time and keeps clear of the moon', () => {
    const stars = starField(60, 640, 66);

    expect(stars).toHaveLength(60);
    expect(starField(60, 640, 66)).toEqual(stars);
    for (const [x, y] of stars) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(640);
      expect(y).toBeLessThan(68);
      expect(Math.hypot(x - MOON_AT.x - 7, y - MOON_AT.y - 7)).toBeGreaterThanOrEqual(14);
    }
  });
});
