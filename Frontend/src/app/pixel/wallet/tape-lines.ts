import { levelLadder } from './level-ladder';

export const TAPE_COLS = 13;

export type TapeInk = 'ink' | 'grey' | 'red';

export type TapeLine =
  | { readonly kind: 'text'; readonly a: string; readonly b: string | null; readonly ink: TapeInk }
  | { readonly kind: 'rule' }
  | { readonly kind: 'bar'; readonly share: number; readonly pct: string };

const numbers = new Intl.NumberFormat('en-US');

function pair(out: TapeLine[], a: string, b: string, ink: TapeInk): void {
  if (a.length + 1 + b.length <= TAPE_COLS) {
    out.push({ kind: 'text', a, b, ink });
    return;
  }
  out.push({ kind: 'text', a, b: null, ink });
  out.push({ kind: 'text', a: '', b, ink });
}

export function tapeLines(turnover: number): readonly TapeLine[] {
  const ladder = levelLadder(turnover);
  const out: TapeLine[] = [];
  pair(out, 'LV ' + ladder.level, numbers.format(ladder.reachedAt), 'grey');
  out.push({ kind: 'rule' });
  const next = ladder.next;
  if (next === null) {
    out.push({ kind: 'text', a: 'TOP LEVEL', b: null, ink: 'red' });
    return out;
  }
  out.push({ kind: 'text', a: 'NEXT LV ' + next.level, b: null, ink: 'ink' });
  out.push({ kind: 'text', a: '', b: numbers.format(next.at), ink: 'ink' });
  pair(out, 'TO GO', numbers.format(next.toGo), 'ink');
  pair(out, 'PAYS', '+' + numbers.format(next.reward), 'red');
  out.push({ kind: 'bar', share: next.share, pct: Math.round(next.share * 100) + '%' });
  return out;
}
