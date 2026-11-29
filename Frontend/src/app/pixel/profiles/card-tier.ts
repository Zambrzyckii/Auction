export type CardTier = 'common' | 'rare' | 'epic' | 'legend';

export const TIER_WORD: Readonly<Record<CardTier, string>> = {
  common: 'COMMON',
  rare: 'RARE',
  epic: 'EPIC',
  legend: 'LEGEND',
};

export function tierOf(level: number | null): CardTier {
  if (level === null) return 'common';
  if (level >= 60) return 'legend';
  if (level >= 30) return 'epic';
  if (level >= 10) return 'rare';
  return 'common';
}

export function sweepBandOf(tier: CardTier): 'holo' | 'foil' | null {
  switch (tier) {
    case 'epic':
      return 'holo';
    case 'legend':
      return 'foil';
    default:
      return null;
  }
}

export function hasRingGlint(tier: CardTier): boolean {
  return tier === 'rare' || tier === 'legend';
}
