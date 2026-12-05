import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { HallNav } from './hall-nav';

@Component({ template: '' })
class Blank {}

@Component({
  imports: [HallNav],
  template: '<app-hall-nav [signedIn]="signedIn()" />',
})
class Host {
  readonly signedIn = signal(true);
}

describe('HallNav', () => {
  let fixture: ComponentFixture<Host>;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideRouter([
          { path: 'auctions', component: Blank },
          { path: 'auctions/new', component: Blank },
          { path: 'auctions/mine', component: Blank },
        ]),
      ],
    }).compileComponents();
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
  });

  function links(): HTMLAnchorElement[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('nav.hall-nav a'),
    );
  }

  async function visit(url: string): Promise<void> {
    await router.navigateByUrl(url);
    fixture.detectChanges();
  }

  it('shows the three links when signed in', () => {
    expect(links().map((a) => a.textContent)).toEqual(['Lots', 'My auctions', 'List an item']);
    expect(links().map((a) => a.getAttribute('href'))).toEqual([
      '/auctions',
      '/auctions/mine',
      '/auctions/new',
    ]);
  });

  it('hides My auctions when not signed in', () => {
    fixture.componentInstance.signedIn.set(false);
    fixture.detectChanges();

    expect(links().map((a) => a.textContent)).toEqual(['Lots', 'List an item']);
  });

  it('marks Lots on the list and not on the listing form', async () => {
    await visit('/auctions');
    expect(links()[0].getAttribute('aria-current')).toBe('page');
    expect(links()[0].classList).toContain('active');

    await visit('/auctions/new');
    expect(links()[0].getAttribute('aria-current')).toBeNull();
    expect(links()[2].getAttribute('aria-current')).toBe('page');
  });
});
