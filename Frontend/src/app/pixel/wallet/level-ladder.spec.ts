import { levelLadder, levelReward, levelTurnover, MAX_LEVEL } from './level-ladder';

describe('level rule', () => {
  it('caps at level 100', () => {
    expect(MAX_LEVEL).toBe(100);
  });

  it('needs 1000 * n * n turnover and pays 10 * n * n', () => {
    expect(levelTurnover(7)).toBe(49000);
    expect(levelReward(7)).toBe(490);
    expect(levelTurnover(100)).toBe(10000000);
    expect(levelReward(100)).toBe(100000);
  });
});

describe('levelLadder', () => {
  it('starts at level 0 with level 1 next', () => {
    expect(levelLadder(0)).toEqual({
      level: 0,
      reachedAt: 0,
      next: { level: 1, at: 1000, reward: 10, toGo: 1000, share: 0 },
    });
  });

  it('reaches level 1 at exactly 1000', () => {
    expect(levelLadder(999).level).toBe(0);
    expect(levelLadder(1000).level).toBe(1);
  });

  it('reads the share and distance to the next level', () => {
    expect(levelLadder(2350)).toEqual({
      level: 1,
      reachedAt: 1000,
      next: { level: 2, at: 4000, reward: 40, toGo: 1650, share: 0.45 },
    });
  });

  it('keeps the exact ratio near the next level', () => {
    const ladder = levelLadder(48200);
    expect(ladder.level).toBe(6);
    expect(ladder.reachedAt).toBe(36000);
    expect(ladder.next?.level).toBe(7);
    expect(ladder.next?.at).toBe(49000);
    expect(ladder.next?.reward).toBe(490);
    expect(ladder.next?.toGo).toBe(800);
    expect(ladder.next?.share).toBeCloseTo(0.9385, 4);
  });

  it('points at level 100 from level 99', () => {
    const ladder = levelLadder(9870000);
    expect(ladder.level).toBe(99);
    expect(ladder.reachedAt).toBe(9801000);
    expect(ladder.next?.level).toBe(100);
    expect(ladder.next?.at).toBe(10000000);
    expect(ladder.next?.reward).toBe(100000);
    expect(ladder.next?.toGo).toBe(130000);
    expect(ladder.next?.share).toBeCloseTo(0.3467, 4);
  });

  it('has no next level at the cap and above it', () => {
    for (const turnover of [10000000, 10240000, 1e9]) {
      expect(levelLadder(turnover)).toEqual({ level: 100, reachedAt: 10000000, next: null });
    }
  });
});
