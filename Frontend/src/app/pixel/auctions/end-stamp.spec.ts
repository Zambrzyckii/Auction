import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EndStamp, endStampOf } from './end-stamp';

type Status = 'Pending' | 'Active' | 'Closed' | 'Cancelled';

@Component({
  imports: [EndStamp],
  template: '<app-end-stamp [status]="status()" [winner]="winner()" />',
})
class Host {
  readonly status = signal<Status>('Active');
  readonly winner = signal<string | null>(null);
}

describe('endStampOf', () => {
  it('calls a closed auction with a winner sold', () => {
    expect(endStampOf('Closed', 'someone')).toEqual({ kind: 'sold', text: 'SOLD' });
  });

  it('calls a closed auction without a winner no sale', () => {
    expect(endStampOf('Closed', null)).toEqual({ kind: 'nosale', text: 'NO SALE' });
  });

  it('calls a cancelled auction withdrawn', () => {
    expect(endStampOf('Cancelled', null)).toEqual({ kind: 'withdrawn', text: 'WITHDRAWN' });
  });

  it('gives a pending auction the dots and an active one nothing', () => {
    expect(endStampOf('Pending', null)).toEqual({ kind: 'dots' });
    expect(endStampOf('Active', null)).toBeNull();
  });
});

describe('EndStamp', () => {
  let fixture: ComponentFixture<Host>;

  function mount(status: Status, winner: string | null = null): void {
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.status.set(status);
    fixture.componentInstance.winner.set(winner);
    fixture.detectChanges();
  }

  function change(status: Status, winner: string | null = null): void {
    fixture.componentInstance.status.set(status);
    fixture.componentInstance.winner.set(winner);
    fixture.detectChanges();
  }

  const host = () => fixture.nativeElement.querySelector('app-end-stamp') as HTMLElement;
  const stamp = () => host().querySelector('span.stamp') as HTMLElement | null;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
  });

  it('is hidden from assistive tech and keeps its text empty', () => {
    mount('Closed', 'someone');
    expect(host().getAttribute('aria-hidden')).toBe('true');
    expect(host().textContent).toBe('');
  });

  it('shows the stamp without the slam when the auction was already closed', () => {
    mount('Closed', 'someone');
    expect(stamp()?.getAttribute('data-end')).toBe('sold');
    expect(stamp()?.getAttribute('data-text')).toBe('SOLD');
    expect(stamp()?.classList.contains('in')).toBe(false);
  });

  it('slams the stamp in when it sees an active auction close', () => {
    mount('Active');
    expect(stamp()).toBeNull();
    change('Closed');
    expect(stamp()?.getAttribute('data-end')).toBe('nosale');
    expect(stamp()?.classList.contains('in')).toBe(true);
    expect(host().textContent).toBe('');
  });

  it('slams the withdrawn stamp in when a pending auction is cancelled', () => {
    mount('Pending');
    change('Cancelled');
    expect(stamp()?.getAttribute('data-end')).toBe('withdrawn');
    expect(stamp()?.classList.contains('in')).toBe(true);
  });

  it('shows three dots for a pending auction and no stamp', () => {
    mount('Pending');
    expect(host().querySelectorAll('span.dots > i')).toHaveLength(3);
    expect(stamp()).toBeNull();
  });

  it('shows nothing for an active auction', () => {
    mount('Active');
    expect(host().children).toHaveLength(0);
  });
});
