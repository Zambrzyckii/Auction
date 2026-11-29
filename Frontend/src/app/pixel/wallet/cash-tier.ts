export type CashTier = 'empty' | 'crumbs' | 'start' | 'fat' | 'wad' | 'brick';

export function cashTier(amount: number): CashTier {
  if (amount <= 0) return 'empty';
  if (amount < 300) return 'crumbs';
  if (amount < 3000) return 'start';
  if (amount < 100_000) return 'fat';
  if (amount < 1_000_000) return 'wad';
  return 'brick';
}
