import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Wallet } from '../../core/api/models';
import { HudData } from '../hub/hud-data';
import { ProfileXp } from './profile-xp';

describe('ProfileXp', () => {
  let fixture: ComponentFixture<ProfileXp>;
  let wallet: ReturnType<typeof signal<Wallet | null>>;

  function walletWith(lifetimeTurnover: number): Wallet {
    return { availableFunds: 0, lockedFunds: 0, lifetimeTurnover };
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function seg(): string {
    return (host().querySelector('.xp-bar > i') as HTMLElement).style.getPropertyValue('--seg');
  }

  beforeEach(async () => {
    wallet = signal<Wallet | null>(null);
    await TestBed.configureTestingModule({
      imports: [ProfileXp],
      providers: [{ provide: HudData, useValue: { wallet } }],
    }).compileComponents();
    fixture = TestBed.createComponent(ProfileXp);
    fixture.componentRef.setInput('level', 12);
    fixture.detectChanges();
  });

  it('renders no bar until the wallet is known', () => {
    expect(host().querySelector('app-xp-bar')).toBeNull();
  });

  it('shows the turnover against the next level threshold', () => {
    wallet.set(walletWith(152400));
    fixture.detectChanges();
    expect(host().querySelector('.xp-v')?.textContent).toBe('152,400 / 169,000');
    expect(seg()).toBe('8');
  });

  it('follows a change of the turnover', () => {
    wallet.set(walletWith(152400));
    fixture.detectChanges();
    wallet.set(walletWith(160000));
    fixture.detectChanges();
    expect(host().querySelector('.xp-v')?.textContent).toBe('160,000 / 169,000');
    expect(seg()).toBe('15');
  });

  it('clamps a turnover below the start of the level to no segments', () => {
    wallet.set(walletWith(100));
    fixture.detectChanges();
    expect(seg()).toBe('0');
  });
});
