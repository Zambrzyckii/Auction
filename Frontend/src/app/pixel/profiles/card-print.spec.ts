import { cardNumber, fnv1a, isLongName, levelText, SET_CODE, sinceText } from './card-print';

describe('SET_CODE', () => {
  it('is ST93', () => {
    expect(SET_CODE).toBe('ST93');
  });
});

describe('fnv1a', () => {
  it('returns the offset basis for an empty string', () => {
    expect(fnv1a('')).toBe(2166136261);
  });

  it('hashes a known id', () => {
    expect(fnv1a('friend-1')).toBe(20160771);
  });
});

describe('cardNumber', () => {
  it.each([
    ['26a451d4-dd74-4a58-859f-636aca258443', '020/300'],
    ['deadbeef-1111-2222-3333-444444444444', '018/300'],
  ])('prints %s as %s', (userId, number) => {
    expect(cardNumber(userId)).toBe(number);
  });
});

describe('sinceText', () => {
  it('prints the upper-case month and year in UTC', () => {
    expect(sinceText('2026-11-15T12:00:00Z')).toBe('NOV 2026');
  });

  it('is null without a member since date', () => {
    expect(sinceText(null)).toBeNull();
  });
});

describe('levelText', () => {
  it.each([
    [null, '?'],
    [7, '7'],
    [100, '100'],
  ])('prints level %s as %s', (level, text) => {
    expect(levelText(level)).toBe(text);
  });
});

describe('isLongName', () => {
  it('is false at 12 characters', () => {
    expect(isLongName('a'.repeat(12))).toBe(false);
  });

  it('is true at 13 characters', () => {
    expect(isLongName('a'.repeat(13))).toBe(true);
  });
});
