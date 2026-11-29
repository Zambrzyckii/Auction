import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WalletDesk } from './wallet-desk';
import { DESK_LAYERS } from './desk-watch';
import type { DeskWallet } from './desk-watch';

@Component({
  imports: [WalletDesk],
  template: '<app-wallet-desk [wallet]="wallet()" />',
})
class HostComponent {
  readonly wallet = signal<DeskWallet | null>(null);
}

const BASE: DeskWallet = { availableFunds: 100, lockedFunds: 50, lifetimeTurnover: 1000 };

describe('WalletDesk', () => {
  let fixture: ComponentFixture<HostComponent>;
  let desk: HTMLElement;

  const canvas = (layer: string) =>
    desk.querySelector<HTMLCanvasElement>(`canvas[data-layer="${layer}"]`)!;
  const marks = () => DESK_LAYERS.map((l) => canvas(l).getAttribute('data-m'));
  const set = (wallet: DeskWallet | null) => {
    fixture.componentInstance.wallet.set(wallet);
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    desk = fixture.nativeElement.querySelector('app-wallet-desk');
  });

  it('renders five layers in order inside a hidden, empty host', () => {
    expect(desk.getAttribute('aria-hidden')).toBe('true');
    const layers = Array.from(desk.querySelectorAll('div.stage > canvas[data-layer]'));
    expect(layers.map((c) => c.getAttribute('data-layer'))).toEqual([...DESK_LAYERS]);
    expect(desk.textContent).toBe('');
  });

  it('has no state attributes without a wallet', () => {
    for (const name of ['data-cash', 'data-open', 'data-layout', 'data-m']) {
      expect(desk.hasAttribute(name)).toBe(false);
    }
    expect(marks()).toEqual([null, null, null, null, null]);
  });

  it('marks an open box and no empty cash for a fresh wallet', () => {
    set({ availableFunds: 300, lockedFunds: 0, lifetimeTurnover: 0 });
    expect(desk.getAttribute('data-open')).toBe('');
    expect(desk.hasAttribute('data-cash')).toBe(false);
    expect(marks()).toEqual([null, null, null, null, null]);
  });

  it('marks empty cash and a shut box for a broke wallet', () => {
    set({ availableFunds: 0, lockedFunds: 5, lifetimeTurnover: 0 });
    expect(desk.getAttribute('data-cash')).toBe('empty');
    expect(desk.hasAttribute('data-open')).toBe(false);
  });

  it('alternates the flip on the cash canvas', () => {
    set(BASE);
    set({ ...BASE, availableFunds: 101 });
    expect(marks()).toEqual([null, null, null, null, 'a']);
    set({ ...BASE, availableFunds: 102 });
    expect(canvas('cash').getAttribute('data-m')).toBe('b');
    set({ ...BASE, availableFunds: 103 });
    expect(canvas('cash').getAttribute('data-m')).toBe('a');
  });

  it('flips only the box for locked funds', () => {
    set(BASE);
    set({ ...BASE, lockedFunds: 51 });
    expect(marks()).toEqual([null, null, null, 'a', null]);
  });

  it('flips only the tape for turnover', () => {
    set(BASE);
    set({ ...BASE, lifetimeTurnover: 1001 });
    expect(marks()).toEqual([null, 'a', null, null, null]);
  });

  it('flips cash, box and tape together and never the machine', () => {
    set(BASE);
    set({ availableFunds: 1, lockedFunds: 1, lifetimeTurnover: 1 });
    expect(marks()).toEqual([null, 'a', null, 'a', 'a']);
  });

  it('flips nothing for a copy with the same numbers', () => {
    set(BASE);
    set({ ...BASE });
    expect(marks()).toEqual([null, null, null, null, null]);
  });

  it('treats the first value after null as a baseline', () => {
    set(BASE);
    set(null);
    set({ availableFunds: 5, lockedFunds: 5, lifetimeTurnover: 5 });
    expect(marks()).toEqual([null, null, null, null, null]);
  });

  it('does not throw on input changes', () => {
    expect(() => {
      set(BASE);
      set(null);
      set({ ...BASE, availableFunds: 0 });
    }).not.toThrow();
  });
});
