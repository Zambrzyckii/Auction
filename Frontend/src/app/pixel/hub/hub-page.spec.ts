import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StreetScene } from '../street/street-scene';
import { HubPage } from './hub-page';

describe('HubPage', () => {
  let fixture: ComponentFixture<HubPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HubPage],
      providers: [provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(HubPage);
    fixture.componentRef.setInput('links', []);
    fixture.componentRef.setInput('paths', {});
    fixture.componentRef.setInput('email', 'bob@test.local');
    fixture.componentRef.setInput('hud', null);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
  });

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('labels the street for the hub', () => {
    const label = root().querySelector('canvas[role="img"]')?.getAttribute('aria-label');
    expect(label).toMatch(/^A street at dusk\. A billboard shows your name/);
    expect(label).not.toContain('$300');
  });

  it('lets the billboard open the profile and offers a Profile link', () => {
    const scene = fixture.debugElement.query((d) => d.componentInstance instanceof StreetScene);
    const emitted = vi.fn();
    fixture.componentInstance.boardPicked.subscribe(emitted);

    (scene.componentInstance as StreetScene).boardPicked.emit();

    expect(emitted).toHaveBeenCalledTimes(1);
    expect((scene.componentInstance as StreetScene).boardTip()).toBe('Your profile');
    const link = root().querySelector('nav.sr a[href="/profile"]');
    expect(link?.textContent).toBe('Profile');
  });

  it('reads the hud values to screen readers once they are known', () => {
    expect(root().querySelector('p.sr')).toBeNull();

    fixture.componentRef.setInput('hud', {
      name: 'bob',
      cash: 2840,
      level: 3,
      share: 0.4,
      nextAt: 16000,
    });
    fixture.detectChanges();

    expect(root().querySelector('p.sr')?.textContent?.trim()).toBe(
      'bob has $2840. Level 3. Next level at $16000.',
    );

    fixture.componentRef.setInput('hud', null);
    fixture.detectChanges();

    expect(root().querySelector('p.sr')).toBeNull();
  });
});
