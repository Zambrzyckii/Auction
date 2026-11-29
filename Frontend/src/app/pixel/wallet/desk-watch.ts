export type DeskMode = 'wide' | 'narrow';
export type DeskLayer = 'room' | 'tape' | 'machine' | 'box' | 'cash';
export type DeskMoment = 'cash' | 'box' | 'tape';
export type Flip = 'a' | 'b';

export interface DeskWallet {
  readonly availableFunds: number;
  readonly lockedFunds: number;
  readonly lifetimeTurnover: number;
}

export interface DeskFit {
  readonly px: number;
  readonly mode: DeskMode;
  readonly width: number;
}

export interface StyleSource {
  getPropertyValue(name: string): string;
}

export const DESK_LAYERS: readonly DeskLayer[] = ['room', 'tape', 'machine', 'box', 'cash'];
export const MIN_ART_WIDTH = 40;

export function deskFit(style: StyleSource, cssWidth: number): DeskFit | null {
  const px = Math.max(1, parseInt(style.getPropertyValue('--wpx'), 10) || 2);
  const mode: DeskMode = style.getPropertyValue('--w-layout').trim() === 'wide' ? 'wide' : 'narrow';
  const width = Math.floor(cssWidth / px);
  if (width < MIN_ART_WIDTH) return null;
  return { px, mode, width };
}

export function sameWallet(a: DeskWallet | null, b: DeskWallet | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.availableFunds === b.availableFunds &&
    a.lockedFunds === b.lockedFunds &&
    a.lifetimeTurnover === b.lifetimeTurnover
  );
}

export function changedLayers(
  before: DeskWallet | null,
  after: DeskWallet | null,
): readonly DeskMoment[] {
  if (before === null || after === null) return [];
  const changed: DeskMoment[] = [];
  if (before.availableFunds !== after.availableFunds) changed.push('cash');
  if (before.lockedFunds !== after.lockedFunds) changed.push('box');
  if (before.lifetimeTurnover !== after.lifetimeTurnover) changed.push('tape');
  return changed;
}

export function nextFlip(flip: Flip | null): Flip {
  return flip === 'a' ? 'b' : 'a';
}

export function cashState(wallet: DeskWallet | null): 'empty' | null {
  return wallet !== null && wallet.availableFunds === 0 ? 'empty' : null;
}

export function openState(wallet: DeskWallet | null): '' | null {
  return wallet !== null && wallet.lockedFunds === 0 ? '' : null;
}
