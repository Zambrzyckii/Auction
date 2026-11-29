export const MAX_LEVEL = 100;

export interface NextLevel {
  readonly level: number;
  readonly at: number;
  readonly reward: number;
  readonly toGo: number;
  readonly share: number;
}

export interface LevelLadder {
  readonly level: number;
  readonly reachedAt: number;
  readonly next: NextLevel | null;
}

export function levelTurnover(level: number): number {
  return 1000 * level * level;
}

export function levelReward(level: number): number {
  return 10 * level * level;
}

export function levelLadder(turnover: number): LevelLadder {
  let level = 0;
  while (level < MAX_LEVEL && turnover >= levelTurnover(level + 1)) level++;
  const reachedAt = levelTurnover(level);
  if (level === MAX_LEVEL) return { level, reachedAt, next: null };
  const at = levelTurnover(level + 1);
  const share = Math.min(1, Math.max(0, (turnover - reachedAt) / (at - reachedAt)));
  return {
    level,
    reachedAt,
    next: { level: level + 1, at, reward: levelReward(level + 1), toGo: at - turnover, share },
  };
}
