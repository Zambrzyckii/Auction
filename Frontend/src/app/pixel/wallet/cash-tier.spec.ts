import { cashTier } from './cash-tier';

describe('cashTier', () => {
  it('gives empty for zero and below', () => {
    expect([-5, 0].map(cashTier)).toEqual(['empty', 'empty']);
  });

  it('gives crumbs above zero and under 300', () => {
    expect([0.01, 1, 299, 299.99].map(cashTier)).toEqual(['crumbs', 'crumbs', 'crumbs', 'crumbs']);
  });

  it('gives start from 300 and under 3000', () => {
    expect([300, 2999, 2999.99].map(cashTier)).toEqual(['start', 'start', 'start']);
  });

  it('gives fat from 3000 and under 100000', () => {
    expect([3000, 99999].map(cashTier)).toEqual(['fat', 'fat']);
  });

  it('gives wad from 100000 and under 1000000', () => {
    expect([100000, 999999].map(cashTier)).toEqual(['wad', 'wad']);
  });

  it('gives brick from 1000000', () => {
    expect(cashTier(1000000)).toBe('brick');
  });
});
