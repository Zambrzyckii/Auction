import {
  cashState,
  changedLayers,
  DESK_LAYERS,
  deskFit,
  DeskWallet,
  MIN_ART_WIDTH,
  nextFlip,
  openState,
  sameWallet,
} from './desk-watch';

function style(props: Record<string, string>) {
  return { getPropertyValue: (name: string) => props[name] ?? '' };
}

const w: DeskWallet = { availableFunds: 100, lockedFunds: 20, lifetimeTurnover: 3000 };

describe('deskFit', () => {
  it('reads a wide layout', () => {
    expect(deskFit(style({ '--wpx': '4', '--w-layout': 'wide' }), 1870)).toEqual({
      px: 4,
      mode: 'wide',
      width: 467,
    });
  });

  it('reads a narrow layout', () => {
    expect(deskFit(style({ '--wpx': '2', '--w-layout': 'narrow' }), 364)).toEqual({
      px: 2,
      mode: 'narrow',
      width: 182,
    });
  });

  it('falls back to scale 2 and narrow on empty values', () => {
    expect(deskFit(style({}), 364)).toEqual({ px: 2, mode: 'narrow', width: 182 });
  });

  it('trims the custom property values', () => {
    expect(deskFit(style({ '--wpx': ' 3', '--w-layout': ' wide ' }), 1500)).toEqual({
      px: 3,
      mode: 'wide',
      width: 500,
    });
  });

  it('allows scale 1', () => {
    expect(deskFit(style({ '--wpx': '1' }), 329)?.width).toBe(329);
  });

  it('falls back to scale 2 for zero', () => {
    expect(deskFit(style({ '--wpx': '0' }), 364)?.px).toBe(2);
  });

  it('gives null under the minimum art width', () => {
    expect(MIN_ART_WIDTH).toBe(40);
    expect(deskFit(style({ '--wpx': '2' }), 79)).toBeNull();
    expect(deskFit(style({ '--wpx': '2' }), 80)?.width).toBe(40);
  });
});

describe('sameWallet', () => {
  it('is true for two nulls and false for one', () => {
    expect(sameWallet(null, null)).toBe(true);
    expect(sameWallet(null, w)).toBe(false);
    expect(sameWallet(w, null)).toBe(false);
  });

  it('is true for a copy', () => {
    expect(sameWallet(w, { ...w })).toBe(true);
  });

  it('is false when any one field differs', () => {
    expect(sameWallet(w, { ...w, availableFunds: 101 })).toBe(false);
    expect(sameWallet(w, { ...w, lockedFunds: 21 })).toBe(false);
    expect(sameWallet(w, { ...w, lifetimeTurnover: 3001 })).toBe(false);
  });
});

describe('changedLayers', () => {
  it('names nothing when either side is null', () => {
    expect(changedLayers(null, w)).toEqual([]);
    expect(changedLayers(w, null)).toEqual([]);
  });

  it('names nothing for a copy', () => {
    expect(changedLayers(w, { ...w })).toEqual([]);
  });

  it('names the layer of each changed field', () => {
    expect(changedLayers(w, { ...w, availableFunds: 1 })).toEqual(['cash']);
    expect(changedLayers(w, { ...w, lockedFunds: 1 })).toEqual(['box']);
    expect(changedLayers(w, { ...w, lifetimeTurnover: 1 })).toEqual(['tape']);
  });

  it('lists all three in order', () => {
    expect(changedLayers(w, { availableFunds: 1, lockedFunds: 1, lifetimeTurnover: 1 })).toEqual([
      'cash',
      'box',
      'tape',
    ]);
  });
});

describe('nextFlip', () => {
  it('alternates and starts at a', () => {
    expect(nextFlip(null)).toBe('a');
    expect(nextFlip('a')).toBe('b');
    expect(nextFlip('b')).toBe('a');
  });
});

describe('cashState and openState', () => {
  it('gives empty only for exactly zero available funds', () => {
    expect(cashState({ ...w, availableFunds: 0 })).toBe('empty');
    expect(cashState({ ...w, availableFunds: 0.01 })).toBeNull();
    expect(cashState(null)).toBeNull();
  });

  it('gives an empty open state only for exactly zero locked funds', () => {
    expect(openState({ ...w, lockedFunds: 0 })).toBe('');
    expect(openState({ ...w, lockedFunds: 5 })).toBeNull();
    expect(openState(null)).toBeNull();
  });
});

describe('DESK_LAYERS', () => {
  it('stacks bottom first', () => {
    expect(DESK_LAYERS).toEqual(['room', 'tape', 'machine', 'box', 'cash']);
  });
});
