import { SIGN_FITS, SIGN_MARGIN, signMargins } from './signs';

describe('street sign fit', () => {
  it.each(SIGN_FITS.map((f) => [f.sign, f.line, f] as const))(
    '%s line %s keeps the margin on every side of its plate',
    (_sign, _line, fit) => {
      const m = signMargins(fit);

      expect(m.left).toBeGreaterThanOrEqual(SIGN_MARGIN);
      expect(m.right).toBeGreaterThanOrEqual(SIGN_MARGIN);
      expect(m.top).toBeGreaterThanOrEqual(SIGN_MARGIN);
      expect(m.bottom).toBeGreaterThanOrEqual(SIGN_MARGIN);
    },
  );

  it('measures the margins from the plate inner edge', () => {
    const m = signMargins({
      sign: 'toy',
      line: 'X',
      font: 'tiny',
      inkW: 10,
      inkH: 5,
      innerW: 20,
      innerH: 9,
      x: 4,
      y: 1,
    });

    expect(m).toEqual({ left: 4, right: 6, top: 1, bottom: 3 });
  });

  it('covers the auction hall, the pawnshop, the bank and the subway plates', () => {
    const signs = new Set(SIGN_FITS.map((f) => f.sign));

    expect(signs).toEqual(
      new Set([
        'marquee',
        'blade',
        'pawn closed',
        'pawn open',
        'pawn lease',
        'bank rates',
        'bank plate',
        'subway name',
        'subway gap',
        'subway poster',
      ]),
    );
  });
});
