import { MONOGRAM_TONES, MonogramTonePipe } from './monogram-tone.pipe';

describe('MonogramTonePipe', () => {
  const pipe = new MonogramTonePipe();

  it('has eight tones', () => {
    expect(MONOGRAM_TONES).toBe(8);
  });

  it.each([
    ['friend-1', 3],
    ['u-2', 7],
    ['deadbeef-1111-2222-3333-444444444444', 1],
    ['', 5],
  ])('maps %j to tone %i', (userId, tone) => {
    expect(pipe.transform(userId)).toBe(tone);
  });
});
