import { TAPE_COLS, tapeLines } from './tape-lines';

describe('tapeLines', () => {
  it('uses 13 columns', () => {
    expect(TAPE_COLS).toBe(13);
  });

  it('lists level 0 with every row beside its label', () => {
    expect(tapeLines(0)).toEqual([
      { kind: 'text', a: 'LV 0', b: '0', ink: 'grey' },
      { kind: 'rule' },
      { kind: 'text', a: 'NEXT LV 1', b: null, ink: 'ink' },
      { kind: 'text', a: '', b: '1,000', ink: 'ink' },
      { kind: 'text', a: 'TO GO', b: '1,000', ink: 'ink' },
      { kind: 'text', a: 'PAYS', b: '+10', ink: 'red' },
      { kind: 'bar', share: 0, pct: '0%' },
    ]);
  });

  it('lists level 1 with its grey reached row', () => {
    expect(tapeLines(2350)).toEqual([
      { kind: 'text', a: 'LV 1', b: '1,000', ink: 'grey' },
      { kind: 'rule' },
      { kind: 'text', a: 'NEXT LV 2', b: null, ink: 'ink' },
      { kind: 'text', a: '', b: '4,000', ink: 'ink' },
      { kind: 'text', a: 'TO GO', b: '1,650', ink: 'ink' },
      { kind: 'text', a: 'PAYS', b: '+40', ink: 'red' },
      { kind: 'bar', share: 0.45, pct: '45%' },
    ]);
  });

  it('rounds the bar share to a whole percent', () => {
    const lines = tapeLines(48200);
    expect(lines.slice(0, 6)).toEqual([
      { kind: 'text', a: 'LV 6', b: '36,000', ink: 'grey' },
      { kind: 'rule' },
      { kind: 'text', a: 'NEXT LV 7', b: null, ink: 'ink' },
      { kind: 'text', a: '', b: '49,000', ink: 'ink' },
      { kind: 'text', a: 'TO GO', b: '800', ink: 'ink' },
      { kind: 'text', a: 'PAYS', b: '+490', ink: 'red' },
    ]);
    const bar = lines[6];
    expect(bar.kind).toBe('bar');
    if (bar.kind === 'bar') {
      expect(bar.pct).toBe('94%');
      expect(bar.share).toBeCloseTo(0.9385, 4);
    }
  });

  it('moves a value that does not fit beside its label to its own line', () => {
    const lines = tapeLines(9870000);
    expect(lines.slice(0, 3)).toEqual([
      { kind: 'text', a: 'LV 99', b: null, ink: 'grey' },
      { kind: 'text', a: '', b: '9,801,000', ink: 'grey' },
      { kind: 'rule' },
    ]);
    expect(lines.slice(3, 7)).toEqual([
      { kind: 'text', a: 'NEXT LV 100', b: null, ink: 'ink' },
      { kind: 'text', a: '', b: '10,000,000', ink: 'ink' },
      { kind: 'text', a: 'TO GO', b: '130,000', ink: 'ink' },
      { kind: 'text', a: 'PAYS', b: '+100,000', ink: 'red' },
    ]);
    const bar = lines[7];
    expect(bar.kind).toBe('bar');
    if (bar.kind === 'bar') {
      expect(bar.pct).toBe('35%');
      expect(bar.share).toBeCloseTo(0.3467, 4);
    }
    expect(lines).toHaveLength(8);
  });

  it('ends with TOP LEVEL and no bar at the cap', () => {
    for (const turnover of [10000000, 10240000]) {
      expect(tapeLines(turnover)).toEqual([
        { kind: 'text', a: 'LV 100', b: null, ink: 'grey' },
        { kind: 'text', a: '', b: '10,000,000', ink: 'grey' },
        { kind: 'rule' },
        { kind: 'text', a: 'TOP LEVEL', b: null, ink: 'red' },
      ]);
    }
  });

  it('keeps decimals of the distance', () => {
    const toGo = tapeLines(1650.5).find((line) => line.kind === 'text' && line.a === 'TO GO');
    expect(toGo).toEqual({ kind: 'text', a: 'TO GO', b: '2,349.5', ink: 'ink' });
  });
});
