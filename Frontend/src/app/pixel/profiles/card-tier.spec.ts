import { hasRingGlint, sweepBandOf, TIER_WORD, tierOf } from './card-tier';
import type { CardTier } from './card-tier';

describe('tierOf', () => {
  it.each([
    [null, 'common'],
    [-1, 'common'],
    [0, 'common'],
    [9, 'common'],
    [10, 'rare'],
    [29, 'rare'],
    [30, 'epic'],
    [59, 'epic'],
    [60, 'legend'],
    [100, 'legend'],
  ] as const)('maps level %s to %s', (level, tier) => {
    expect(tierOf(level)).toBe(tier);
  });
});

describe('sweepBandOf', () => {
  it.each([
    ['common', null],
    ['rare', null],
    ['epic', 'holo'],
    ['legend', 'foil'],
  ] as const)('gives the %s tier the band %s', (tier, band) => {
    expect(sweepBandOf(tier)).toBe(band);
  });
});

describe('hasRingGlint', () => {
  it.each([
    ['common', false],
    ['rare', true],
    ['epic', false],
    ['legend', true],
  ] as const)('is %s for %s', (tier: CardTier, glint: boolean) => {
    expect(hasRingGlint(tier)).toBe(glint);
  });
});

describe('TIER_WORD', () => {
  it('prints LEGEND for the legend tier', () => {
    expect(TIER_WORD.legend).toBe('LEGEND');
  });

  it('has one upper-case word per tier', () => {
    expect(TIER_WORD).toEqual({
      common: 'COMMON',
      rare: 'RARE',
      epic: 'EPIC',
      legend: 'LEGEND',
    });
  });
});
