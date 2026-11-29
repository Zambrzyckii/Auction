import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type * as CardArtModule from './card-art';
import { LVUP_MS, PlayerCard, REPRINT_MS, SLEEVE_OUT_MS, sheenOf } from './player-card';
import type * as PlayerCardModule from './player-card';

interface Inputs {
  readonly username: string;
  readonly level: number | null;
  readonly memberSince: string | null;
  readonly userId: string;
  readonly avatarUrl: string | null;
  readonly sealed: boolean;
}

const DEFAULTS: Inputs = {
  username: 'probe1',
  level: 12,
  memberSince: '2026-03-14T12:00:00Z',
  userId: 'b6f0a0de-0000-4000-8000-000000000001',
  avatarUrl: null,
  sealed: false,
};

@Component({
  imports: [PlayerCard],
  template: `
    <app-player-card
      [username]="state().username"
      [level]="state().level"
      [memberSince]="state().memberSince"
      [userId]="state().userId"
      [avatarUrl]="state().avatarUrl"
      [sealed]="state().sealed"
    >
      <img class="avatar" alt="Avatar" src="/a.png" />
    </app-player-card>
  `,
})
class Host {
  readonly state = signal<Inputs>(DEFAULTS);
}

describe('PlayerCard', () => {
  let fixture: ComponentFixture<Host>;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function render(init: Partial<Inputs> = {}): void {
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.state.set({ ...DEFAULTS, ...init });
    fixture.detectChanges();
  }

  function change(patch: Partial<Inputs>): void {
    fixture.componentInstance.state.update((s) => ({ ...s, ...patch }));
    fixture.detectChanges();
  }

  function advance(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  const root = () => fixture.nativeElement as HTMLElement;
  const host = () => root().querySelector('app-player-card') as HTMLElement;
  const card = () => root().querySelector('.pc-card') as HTMLElement;
  const sleeve = () => root().querySelector('.pc-sleeve') as HTMLElement;

  describe('structure', () => {
    it('stands the card and the sleeve on one stage', () => {
      render();
      expect(root().querySelector('.pc-stage > .pc-card')).not.toBeNull();
      expect(
        root().querySelector('.pc-stage > .pc-sleeve > .pc-sticker[data-text="Private"]'),
      ).not.toBeNull();
    });

    it('keeps the card children in the spec order', () => {
      render({ level: 77 });
      const parts = Array.from(card().children).map(
        (c) => `${c.tagName.toLowerCase()}.${c.className}`,
      );
      expect(parts).toEqual([
        'canvas.pc-base',
        'div.pc-photo',
        'canvas.pc-top',
        'span.pc-name',
        'span.pc-lv',
        'div.pc-fx',
        'div.pc-ring',
        'div.pc-fx pc-once',
        'div.pc-flash',
        'span.pc-stamp',
      ]);
    });

    it('sizes both canvases to the art', () => {
      render();
      for (const cls of ['.pc-base', '.pc-top']) {
        const cv = card().querySelector(cls) as HTMLCanvasElement;
        expect(cv.width).toBe(104);
        expect(cv.height).toBe(146);
      }
    });

    it('projects the avatar into the photo window', () => {
      render();
      const img = card().querySelector('.pc-photo img.avatar') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe('/a.png');
    });

    it('stands the pixel photo after the projected avatar', () => {
      render();
      const photo = card().querySelector('.pc-photo') as HTMLElement;
      const parts = Array.from(photo.children).map((c) => c.tagName.toLowerCase());
      expect(parts).toEqual(['img', 'app-pixel-photo']);
      expect(photo.querySelector(':scope > app-pixel-photo > canvas')).not.toBeNull();
    });
  });

  describe('printed parts', () => {
    it('prints the name, the level, the tier word and the tier', () => {
      render({ username: 'probe1', level: 12 });
      const name = card().querySelector('.pc-name') as HTMLElement;
      expect(name.getAttribute('data-text')).toBe('probe1');
      expect(name.hasAttribute('data-long')).toBe(false);
      const lv = card().querySelector('.pc-lv') as HTMLElement;
      expect(lv.getAttribute('data-digits')).toBe('2');
      expect(lv.querySelector(':scope > b')?.getAttribute('data-text')).toBe('12');
      expect(card().querySelector('.pc-stamp')?.getAttribute('data-text')).toBe('RARE');
      expect(card().getAttribute('data-tier')).toBe('rare');
    });

    it('marks a 13 character name as long and a 12 character one as not', () => {
      render({ username: 'abcdefghijklm' });
      expect(card().querySelector('.pc-name')?.hasAttribute('data-long')).toBe(true);
      change({ username: 'abcdefghijkl' });
      expect(card().querySelector('.pc-name')?.hasAttribute('data-long')).toBe(false);
    });

    it('counts three digits at level 100', () => {
      render({ level: 100 });
      expect(card().querySelector('.pc-lv')?.getAttribute('data-digits')).toBe('3');
    });

    it('prints a question mark and common for a null level', () => {
      render({ level: null });
      expect(card().querySelector('.pc-lv > b')?.getAttribute('data-text')).toBe('?');
      expect(card().querySelector('.pc-lv')?.getAttribute('data-digits')).toBe('1');
      expect(card().getAttribute('data-tier')).toBe('common');
    });
  });

  describe('bands', () => {
    const plain = () => card().querySelector('.pc-fx:not(.pc-once)') as HTMLElement;
    const ring = () => card().querySelector('.pc-ring');

    it('has no band and no ring at level 4', () => {
      render({ level: 4 });
      expect(plain().children).toHaveLength(0);
      expect(ring()).toBeNull();
    });

    it('has the glint ring only at level 12', () => {
      render({ level: 12 });
      expect(plain().children).toHaveLength(0);
      expect(card().querySelectorAll('.pc-ring > .pc-band.glint')).toHaveLength(1);
      expect(ring()?.children).toHaveLength(1);
    });

    it('has the holo band and no ring at level 42', () => {
      render({ level: 42 });
      expect(card().querySelectorAll('.pc-fx:not(.pc-once) > .pc-band.holo')).toHaveLength(1);
      expect(ring()).toBeNull();
    });

    it('has the foil band and the ring glint at level 77', () => {
      render({ level: 77 });
      expect(card().querySelectorAll('.pc-fx:not(.pc-once) > .pc-band.foil')).toHaveLength(1);
      expect(card().querySelectorAll('.pc-ring > .pc-band.glint')).toHaveLength(1);
    });

    it('always keeps the one-shot holo band', () => {
      for (const level of [4, 12, 42, 77]) {
        render({ level });
        expect(card().querySelectorAll('.pc-once > .pc-band.holo')).toHaveLength(1);
        fixture.destroy();
      }
    });
  });

  describe('accessibility', () => {
    it('hides the printed parts and leaves the host and the avatar visible', () => {
      render();
      for (const sel of ['.pc-base', '.pc-top', '.pc-name', '.pc-lv', '.pc-stamp', '.pc-sleeve']) {
        expect(root().querySelector(sel)?.getAttribute('aria-hidden')).toBe('true');
      }
      expect(host().hasAttribute('aria-hidden')).toBe(false);
      const img = card().querySelector('img.avatar') as HTMLImageElement;
      expect(img.closest('[aria-hidden]')).toBeNull();
    });

    it('adds no text to the page', () => {
      render({ sealed: true });
      expect(host().textContent).toBe('');
    });
  });

  describe('first render', () => {
    it('plays nothing', () => {
      render();
      for (const attr of ['data-lvup', 'data-reprint']) {
        expect(card().hasAttribute(attr)).toBe(false);
      }
      expect(sleeve().classList.contains('in')).toBe(false);
      expect(sleeve().classList.contains('out')).toBe(false);
      expect(host().hasAttribute('data-sealed')).toBe(false);
    });

    it('shows a sealed card without the slide', () => {
      render({ sealed: true });
      expect(host().hasAttribute('data-sealed')).toBe(true);
      expect(sleeve().classList.contains('in')).toBe(false);
    });
  });

  describe('level up', () => {
    it('pops the level and reprints when the tier changes', () => {
      render({ level: 9 });
      change({ level: 10 });
      expect(card().getAttribute('data-lvup')).toBe('a');
      expect(card().getAttribute('data-reprint')).toBe('a');
      expect(card().querySelector('.pc-stamp')?.getAttribute('data-text')).toBe('RARE');
      advance(LVUP_MS - 1);
      expect(card().hasAttribute('data-lvup')).toBe(true);
      advance(1);
      expect(card().hasAttribute('data-lvup')).toBe(false);
      expect(card().hasAttribute('data-reprint')).toBe(true);
      advance(REPRINT_MS - LVUP_MS);
      expect(card().hasAttribute('data-reprint')).toBe(false);
    });

    it('does not reprint inside one tier', () => {
      render({ level: 10 });
      change({ level: 11 });
      expect(card().hasAttribute('data-lvup')).toBe(true);
      expect(card().hasAttribute('data-reprint')).toBe(false);
    });

    it('alternates the value so a second level up restarts the animation', () => {
      render({ level: 9 });
      change({ level: 10 });
      advance(300);
      change({ level: 11 });
      expect(card().getAttribute('data-lvup')).toBe('b');
      advance(LVUP_MS - 1);
      expect(card().hasAttribute('data-lvup')).toBe(true);
      advance(1);
      expect(card().hasAttribute('data-lvup')).toBe(false);
    });

    it.each([
      [11, 11],
      [11, 10],
      [null, 5],
      [5, null],
    ])('plays nothing from %s to %s', (from, to) => {
      render({ level: from });
      change({ level: to });
      expect(card().hasAttribute('data-lvup')).toBe(false);
      expect(card().hasAttribute('data-reprint')).toBe(false);
    });

    it('plays nothing under reduced motion', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      render({ level: 9 });
      change({ level: 10 });
      expect(card().hasAttribute('data-lvup')).toBe(false);
      expect(card().hasAttribute('data-reprint')).toBe(false);
    });
  });

  describe('sealing', () => {
    it('slides the sleeve in when the card is sealed', () => {
      render();
      change({ sealed: true });
      expect(host().hasAttribute('data-sealed')).toBe(true);
      expect(sleeve().classList.contains('in')).toBe(true);
    });

    it('slides the sleeve out and removes it after its time', () => {
      render({ sealed: true });
      change({ sealed: false });
      expect(sleeve().classList.contains('out')).toBe(true);
      advance(SLEEVE_OUT_MS - 1);
      expect(host().hasAttribute('data-sealed')).toBe(true);
      advance(1);
      expect(host().hasAttribute('data-sealed')).toBe(false);
      expect(sleeve().classList.contains('out')).toBe(false);
    });

    it('survives sealing again while the sleeve slides out', () => {
      render({ sealed: true });
      change({ sealed: false });
      advance(200);
      change({ sealed: true });
      expect(host().hasAttribute('data-sealed')).toBe(true);
      expect(sleeve().classList.contains('in')).toBe(true);
      expect(sleeve().classList.contains('out')).toBe(false);
      advance(SLEEVE_OUT_MS);
      expect(host().hasAttribute('data-sealed')).toBe(true);
      expect(sleeve().classList.contains('in')).toBe(true);
    });

    it('seals without a slide and unseals at once under reduced motion', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      render();
      change({ sealed: true });
      expect(host().hasAttribute('data-sealed')).toBe(true);
      expect(sleeve().classList.contains('in')).toBe(false);
      change({ sealed: false });
      expect(host().hasAttribute('data-sealed')).toBe(false);
      expect(sleeve().classList.contains('out')).toBe(false);
    });
  });

  describe('sheenOf', () => {
    it('maps the pointer to whole art px', () => {
      expect(sheenOf(156, 0, 312)).toBe(52);
      expect(sheenOf(310, 0, 312)).toBe(103);
    });

    it('clamps to the card', () => {
      expect(sheenOf(400, 0, 312)).toBe(104);
      expect(sheenOf(-5, 0, 312)).toBe(0);
    });

    it('gives null for a card without width', () => {
      expect(sheenOf(10, 0, 0)).toBeNull();
    });
  });

  describe('pointer', () => {
    function move(clientX: number): void {
      root()
        .querySelector('.pc-stage')
        ?.dispatchEvent(new MouseEvent('pointermove', { clientX, bubbles: true }));
      fixture.detectChanges();
    }

    function stubBox(): void {
      vi.spyOn(card(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 312, 438));
    }

    it('sets the sheen and clears it on leave', () => {
      render();
      stubBox();
      move(156);
      expect(card().classList.contains('sheen')).toBe(true);
      expect(card().style.getPropertyValue('--sheen')).toBe('52');
      root().querySelector('.pc-stage')?.dispatchEvent(new MouseEvent('pointerleave'));
      fixture.detectChanges();
      expect(card().classList.contains('sheen')).toBe(false);
      expect(card().style.getPropertyValue('--sheen')).toBe('');
    });

    it('sets nothing under reduced motion', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      render();
      stubBox();
      move(156);
      expect(card().classList.contains('sheen')).toBe(false);
      expect(card().style.getPropertyValue('--sheen')).toBe('');
    });
  });

  describe('lifecycle', () => {
    it('never asks for a canvas context in jsdom', async () => {
      const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
      render();
      await vi.advanceTimersByTimeAsync(0);
      expect(spy).not.toHaveBeenCalled();
    });

    it('leaves no timer behind when destroyed mid moment', () => {
      render({ level: 9 });
      change({ level: 10 });
      fixture.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('leaves no timer behind when destroyed mid slide', () => {
      render({ sealed: true });
      change({ sealed: false });
      fixture.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe('PlayerCard on a guarded run', () => {
  let Card: typeof PlayerCardModule.PlayerCard;
  let fixture: ComponentFixture<PlayerCardModule.PlayerCard>;
  let base: ReturnType<typeof vi.spyOn>;
  let top: ReturnType<typeof vi.spyOn>;

  const looseContext = () => {
    const target: Record<string | symbol, unknown> = {};
    return new Proxy(target, {
      get: (t, prop) => (prop in t ? t[prop] : () => undefined),
      set: (t, prop, value) => {
        t[prop] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  };

  beforeAll(() => {
    vi.resetModules();
  });

  afterAll(() => {
    vi.resetModules();
  });

  beforeEach(async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(looseContext() as never);
    const art: typeof CardArtModule = await import('./card-art');
    base = vi.spyOn(art, 'paintCardBase');
    top = vi.spyOn(art, 'paintCardTop');
    ({ PlayerCard: Card } = await import('./player-card'));
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function render(level: number | null): Promise<void> {
    fixture = TestBed.createComponent(Card);
    fixture.componentRef.setInput('username', DEFAULTS.username);
    fixture.componentRef.setInput('level', level);
    fixture.componentRef.setInput('memberSince', DEFAULTS.memberSince);
    fixture.componentRef.setInput('userId', DEFAULTS.userId);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(base).toHaveBeenCalledTimes(1);
    });
  }

  function change(name: string, value: unknown): void {
    fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  it('paints the base and the top once after boot', async () => {
    await render(9);
    expect(base).toHaveBeenCalledTimes(1);
    expect(top).toHaveBeenCalledTimes(1);
  });

  it('repaints neither when the inputs change but the face stays', async () => {
    await render(9);
    change('level', 5);
    change('memberSince', '2026-03-20T12:00:00Z');
    expect(base).toHaveBeenCalledTimes(1);
    expect(top).toHaveBeenCalledTimes(1);
  });

  it('repaints only the base when the face changes inside a tier', async () => {
    await render(9);
    change('memberSince', '2025-01-02T12:00:00Z');
    expect(base).toHaveBeenCalledTimes(2);
    expect(top).toHaveBeenCalledTimes(1);
  });

  it('repaints both when the level crosses a tier', async () => {
    await render(9);
    change('level', 10);
    expect(base).toHaveBeenCalledTimes(2);
    expect(top).toHaveBeenCalledTimes(2);
  });
});
