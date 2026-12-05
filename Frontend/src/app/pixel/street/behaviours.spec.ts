import type { BehaviourKind, Situation } from './behaviours';
import {
  BRAKE,
  LENGTH,
  START_GAP,
  TAXI_HOLD,
  TAXI_RAMP,
  WINDOW_TEXT,
  crouching,
  due,
  fits,
  hailTime,
  nextStart,
  pickBehaviour,
  poseOf,
  taxiFactor,
  taxiReleased,
} from './behaviours';
import { MAX_LINE_W, lineWidth } from './dialogue';

const KINDS = Object.keys(LENGTH) as BehaviourKind[];

const situation = (over: Partial<Situation> = {}): Situation => ({
  reduced: false,
  talkers: false,
  prop: undefined,
  shop: null,
  partner: false,
  taxi: false,
  pigeons: false,
  hydrant: false,
  ...over,
});

const fitting = (s: Situation) => KINDS.filter((kind) => fits(kind, s));

describe('walker behaviours', () => {
  it('has at least six behaviours, each a few seconds long', () => {
    expect(KINDS.length).toBeGreaterThanOrEqual(6);
    for (const kind of KINDS) {
      expect(LENGTH[kind], kind).toBeGreaterThanOrEqual(3);
      expect(LENGTH[kind], kind).toBeLessThanOrEqual(kind === 'hail' ? 20 : 12);
    }
  });

  describe('which behaviours fit a situation', () => {
    it('lets a free walker in the open watch the time, tie a shoe or drop a coin', () => {
      expect(fitting(situation())).toEqual(['watch', 'tie', 'coin']);
    });

    it('adds the window only in front of a shop', () => {
      expect(fitting(situation({ shop: 'bank' }))).toContain('window');
      expect(fitting(situation())).not.toContain('window');
    });

    it('adds the wave only with a partner, the hail only with a taxi and the shoo only at pigeons', () => {
      expect(fitting(situation({ partner: true }))).toContain('wave');
      expect(fitting(situation({ taxi: true }))).toContain('hail');
      expect(fitting(situation({ pigeons: true }))).toContain('shoo');
      expect(fitting(situation())).not.toEqual(expect.arrayContaining(['wave', 'hail', 'shoo']));
    });

    it('lets only a dog walker at the hydrant sniff, and nothing else', () => {
      expect(fitting(situation({ prop: 'dog', hydrant: true }))).toEqual(['sniff']);
      expect(fitting(situation({ prop: 'dog' }))).toEqual([]);
      expect(fitting(situation({ hydrant: true }))).not.toContain('sniff');
    });

    it('keeps walkers with a cart or a stroller walking', () => {
      for (const prop of ['cart', 'stroller'] as const)
        expect(fitting(situation({ prop, shop: 'bank', taxi: true }))).toEqual([]);
    });

    it('starts nothing under reduced motion or beside the two talkers', () => {
      const all = { shop: 'bank', partner: true, taxi: true, pigeons: true };

      expect(fitting(situation({ ...all, reduced: true }))).toEqual([]);
      expect(fitting(situation({ ...all, talkers: true }))).toEqual([]);
      expect(pickBehaviour(situation({ ...all, reduced: true }), 0.5)).toBeNull();
    });
  });

  describe('pickBehaviour', () => {
    it('returns only fitting behaviours and null when none fits', () => {
      const s = situation({ shop: 'casino', taxi: true });

      for (let k = 0; k < 20; k++) expect(fits(pickBehaviour(s, k / 20)!, s)).toBe(true);
      expect(pickBehaviour(situation({ prop: 'cart' }), 0.5)).toBeNull();
    });

    it('prefers a behaviour that needs the place over a generic one', () => {
      const s = situation({ taxi: true });
      const picks = Array.from({ length: 100 }, (_, k) => pickBehaviour(s, k / 100));

      expect(picks.filter((kind) => kind === 'hail').length).toBeGreaterThan(
        picks.filter((kind) => kind === 'watch').length,
      );
      expect(pickBehaviour(s, 0.99999)).toBe('hail');
      expect(pickBehaviour(s, 0)).toBe('watch');
    });
  });

  describe('timing', () => {
    it('schedules the next start 15 to 40 s ahead', () => {
      expect(START_GAP).toEqual({ min: 15, max: 40 });
      expect(nextStart(100, 0)).toBe(115);
      expect(nextStart(100, 1)).toBe(140);
      expect(nextStart(100, 0.5)).toBeCloseTo(127.5);
    });

    it('starts only when idle and the time has come', () => {
      expect(due(false, 20, 20)).toBe(true);
      expect(due(false, 19.9, 20)).toBe(false);
      expect(due(true, 99, 20)).toBe(false);
    });

    it('crouches for the shoe and the coin only inside their window', () => {
      expect(crouching('tie', 0.2)).toBe(false);
      expect(crouching('tie', 1)).toBe(true);
      expect(crouching('tie', LENGTH.tie - 0.1)).toBe(false);
      expect(crouching('coin', 2)).toBe(true);
      expect(crouching('coin', 3.5)).toBe(false);
      expect(crouching('watch', 1)).toBe(false);
    });

    it('gives every behaviour a pose', () => {
      expect(KINDS.map(poseOf)).toEqual([
        'watch',
        'idle',
        'idle',
        'gesture',
        'idle',
        'gesture',
        'gesture',
        'walk',
      ]);
    });
  });

  describe('taxi stop', () => {
    it('slows down while it nears the kerb and never below a crawl', () => {
      expect(taxiFactor(BRAKE * 2, -1, 0)).toBe(1);
      expect(taxiFactor(BRAKE / 2, -1, 0)).toBeCloseTo(0.5);
      expect(taxiFactor(0.2, -1, 0)).toBeCloseTo(0.15);
    });

    it('holds still, then speeds up again and is released', () => {
      expect(taxiFactor(0, 10, 10 + TAXI_HOLD - 0.1)).toBe(0);
      expect(taxiFactor(0, 10, 10 + TAXI_HOLD + TAXI_RAMP / 2)).toBeCloseTo(0.5);
      expect(taxiFactor(0, 10, 10 + TAXI_HOLD + TAXI_RAMP)).toBeCloseTo(1);
      expect(taxiReleased(-1, 99)).toBe(false);
      expect(taxiReleased(10, 10 + TAXI_HOLD)).toBe(false);
      expect(taxiReleased(10, 10 + TAXI_HOLD + TAXI_RAMP + 0.01)).toBe(true);
    });
  });

  describe('the hail time budget', () => {
    const simulate = (gap: number, speed: number) => {
      const dt = 0.005;
      let remaining = gap,
        now = 0,
        stoppedAt = -1;
      while (!taxiReleased(stoppedAt, now)) {
        if (stoppedAt < 0 && remaining <= 0.6) stoppedAt = now;
        remaining -= speed * taxiFactor(remaining, stoppedAt, now) * dt;
        now += dt;
      }
      return now;
    };

    it('matches the time the taxi takes to stop, wait and pull away', () => {
      for (const [gap, speed] of [
        [150, 32],
        [100, 28],
        [40, 32],
        [60, 40],
      ])
        expect(hailTime(gap, speed), `${gap} at ${speed}`).toBeCloseTo(simulate(gap, speed), 0);
    });

    it('fits the longest hail the scene allows, so the act never ends before the taxi is released', () => {
      for (const speed of [28, 32, 36, 40]) expect(hailTime(150, speed)).toBeLessThan(LENGTH.hail);
      expect(hailTime(150, 32)).toBeGreaterThan(8);
    });

    it('takes longer from further away', () => {
      expect(hailTime(150, 32)).toBeGreaterThan(hailTime(60, 32));
    });
  });

  it('keeps the shop thoughts inside the bubble width limit', () => {
    for (const lines of Object.values(WINDOW_TEXT))
      for (const line of lines) expect(lineWidth(line), line).toBeLessThanOrEqual(MAX_LINE_W);
  });
});
