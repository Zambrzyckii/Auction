export const SIGN_MARGIN = 2;

export const MARQUEE = { w: 82, h: 22, rim: 3, lineY: [5, 11] as const };
export const BLADE = { w: 12, h: 56, rim: 2, firstY: 8, pitch: 6, word: 'AUCTION' };
export const PAWN_SIGN = {
  text: 'PAWN & LOAN',
  textY: 7,
  closed: { y: 5, h: 9, padX: 2 },
  open: { y: 4, h: 11, padX: 3 },
};
export const BANK_SCREEN = { y: 4, h: 23, rim: 1, lineY: 7, pitch: 6 };
export const BANK_PLATE = { y: 27, h: 11, textY: 30 };
export const LEASE_PLATE = { x: 7, y: 4, w: 48, h: 17, rim: 1, textY: [3, 9] as const };
export const SUBWAY_PLATE = { h: 11, rim: 1, padX: 4, textY: 3 };

export interface SignFit {
  sign: string;
  line: string;
  font: 'tiny' | 'micro';
  inkW: number;
  inkH: number;
  innerW: number;
  innerH: number;
  x: number;
  y: number;
}

export interface SignMargins {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function signMargins(f: SignFit): SignMargins {
  return {
    left: f.x,
    right: f.innerW - f.x - f.inkW,
    top: f.y,
    bottom: f.innerH - f.y - f.inkH,
  };
}

const centred = (plateW: number, adv: number, rim: number) => Math.floor((plateW - adv) / 2) - rim;

const BANK_W = 58;

export const SIGN_FITS: readonly SignFit[] = [
  {
    sign: 'marquee',
    line: 'AUCTION TONITE',
    font: 'tiny',
    inkW: 57,
    inkH: 5,
    innerW: MARQUEE.w - 2 * MARQUEE.rim,
    innerH: MARQUEE.h - 2 * MARQUEE.rim,
    x: centred(MARQUEE.w, 58, MARQUEE.rim),
    y: MARQUEE.lineY[0] - MARQUEE.rim,
  },
  {
    sign: 'marquee',
    line: 'LOTS FROM $10',
    font: 'tiny',
    inkW: 55,
    inkH: 6,
    innerW: MARQUEE.w - 2 * MARQUEE.rim,
    innerH: MARQUEE.h - 2 * MARQUEE.rim,
    x: centred(MARQUEE.w, 56, MARQUEE.rim),
    y: MARQUEE.lineY[1] - MARQUEE.rim,
  },
  {
    sign: 'blade',
    line: 'A',
    font: 'tiny',
    inkW: 4,
    inkH: 5,
    innerW: BLADE.w - 2 * BLADE.rim,
    innerH: BLADE.h - 2 * BLADE.rim,
    x: Math.floor((BLADE.w - 4) / 2) - BLADE.rim,
    y: BLADE.firstY - BLADE.rim,
  },
  {
    sign: 'blade',
    line: 'N',
    font: 'tiny',
    inkW: 4,
    inkH: 5,
    innerW: BLADE.w - 2 * BLADE.rim,
    innerH: BLADE.h - 2 * BLADE.rim,
    x: Math.floor((BLADE.w - 4) / 2) - BLADE.rim,
    y: BLADE.firstY + (BLADE.word.length - 1) * BLADE.pitch - BLADE.rim,
  },
  {
    sign: 'pawn closed',
    line: PAWN_SIGN.text,
    font: 'tiny',
    inkW: 49,
    inkH: 5,
    innerW: 50 + 2 * PAWN_SIGN.closed.padX,
    innerH: PAWN_SIGN.closed.h,
    x: PAWN_SIGN.closed.padX,
    y: PAWN_SIGN.textY - PAWN_SIGN.closed.y,
  },
  {
    sign: 'pawn open',
    line: PAWN_SIGN.text,
    font: 'tiny',
    inkW: 49,
    inkH: 5,
    innerW: 50 + 2 * PAWN_SIGN.open.padX - 2,
    innerH: PAWN_SIGN.open.h - 2,
    x: PAWN_SIGN.open.padX - 1,
    y: PAWN_SIGN.textY - PAWN_SIGN.open.y - 1,
  },
  ...(
    [
      ['QUICK $200', 40, 39],
      ['STD $1,000', 38, 37],
      ['LONG $5,000', 44, 43],
    ] as const
  ).map(([line, adv, inkW], k): SignFit => ({
    sign: 'bank rates',
    line,
    font: 'tiny',
    inkW,
    inkH: 6,
    innerW: BANK_W - 2 * 3,
    innerH: BANK_SCREEN.h - BANK_SCREEN.rim,
    x: centred(BANK_W, adv, 3),
    y: BANK_SCREEN.lineY + k * BANK_SCREEN.pitch - BANK_SCREEN.y - BANK_SCREEN.rim,
  })),
  {
    sign: 'bank plate',
    line: 'CHECKS CASHED',
    font: 'micro',
    inkW: 47,
    inkH: 5,
    innerW: BANK_W - 4,
    innerH: BANK_PLATE.h - 2,
    x: centred(BANK_W, 48, 2),
    y: BANK_PLATE.textY - BANK_PLATE.y - 1,
  },
  ...leaseFits(),
  ...subwayFits(),
];

function leaseFits(): SignFit[] {
  const { w, h, rim, textY } = LEASE_PLATE;
  const fit = (
    line: string,
    font: 'tiny' | 'micro',
    adv: number,
    inkW: number,
    row: 0 | 1,
  ): SignFit => ({
    sign: 'pawn lease',
    line,
    font,
    inkW,
    inkH: 5,
    innerW: w - 2 * rim,
    innerH: h - 2 * rim,
    x: w / 2 - Math.floor(adv / 2) - rim,
    y: textY[row] - rim,
  });
  return [fit('FOR LEASE', 'tiny', 42, 41, 0), fit('555-0142', 'micro', 31, 30, 1)];
}

function subwayFits(): SignFit[] {
  const { h, rim, padX, textY } = SUBWAY_PLATE;
  const fit = (
    sign: string,
    line: string,
    inkW: number,
    plateW: number,
    textX: number,
  ): SignFit => ({
    sign,
    line,
    font: 'tiny',
    inkW,
    inkH: 5,
    innerW: plateW - 2 * rim,
    innerH: h - 2 * rim,
    x: textX - rim,
    y: textY - rim,
  });
  const single = (sign: string, line: string, adv: number, inkW: number) =>
    fit(sign, line, inkW, adv + 2 * padX, padX);
  const posters = [
    ['STORAGE WARS SAT', 73, 72],
    ['CASH FOR JUNK', 58, 57],
    ['LOANS 24H', 40, 39],
    ['BID LATE WIN BIG', 62, 61],
  ] as const;
  const plateW = Math.max(...posters.map(([, adv]) => adv)) + 2 * padX;
  return [
    single('subway name', 'PAWN ST', 32, 31),
    single('subway gap', 'MIND THE GAP', 51, 50),
    ...posters.map(([line, adv, inkW]) =>
      fit('subway poster', line, inkW, plateW, Math.round((plateW - adv) / 2)),
    ),
  ];
}
