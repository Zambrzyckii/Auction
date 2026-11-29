import { ComponentFixture, TestBed } from '@angular/core/testing';
import { XP_SEGMENTS, XpBar, xpLabel } from './xp-bar';

describe('XpBar', () => {
  let fixture: ComponentFixture<XpBar>;

  function render(share: number, turnover: number, nextAt: number): HTMLElement {
    fixture = TestBed.createComponent(XpBar);
    fixture.componentRef.setInput('share', share);
    fixture.componentRef.setInput('turnover', turnover);
    fixture.componentRef.setInput('nextAt', nextAt);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function seg(host: HTMLElement): string | undefined {
    return (host.querySelector('.xp-bar > i') as HTMLElement).style.getPropertyValue('--seg');
  }

  it('draws the key, the segments, the progress and the label', () => {
    const host = render(0.336, 152400, 169000);
    expect(host.querySelector('.xp-k')?.textContent).toBe('XP');
    expect(seg(host)).toBe('8');
    const bar = host.querySelector('.xp-bar');
    expect(bar?.getAttribute('role')).toBe('progressbar');
    expect(bar?.getAttribute('aria-valuenow')).toBe('34');
    expect(bar?.getAttribute('aria-label')).toBe('Progress to the next level');
    expect(host.querySelector('.xp-v')?.textContent).toBe('152,400 / 169,000');
  });

  it('lights no segment at share 0 and all of them at share 1', () => {
    expect(seg(render(0, 0, 100))).toBe('0');
    fixture.destroy();
    expect(XP_SEGMENTS).toBe(23);
    expect(seg(render(1, 100, 100))).toBe(String(XP_SEGMENTS));
  });

  it('groups digits and keeps decimals in the label', () => {
    expect(xpLabel(8999.5, 9000)).toBe('8,999.5 / 9,000');
  });
});
