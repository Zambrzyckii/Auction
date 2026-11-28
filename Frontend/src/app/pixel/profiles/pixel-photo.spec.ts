import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PixelPhoto } from './pixel-photo';
import type * as PixelPhotoModule from './pixel-photo';

const A = '/api/profiles/u1/avatar?v=aaaaaaaaaaaa';
const B = '/api/profiles/u1/avatar?v=bbbbbbbbbbbb';

describe('PixelPhoto on plain jsdom', () => {
  let fixture: ComponentFixture<PixelPhoto>;

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function render(url: string | null): Promise<void> {
    fixture = TestBed.createComponent(PixelPhoto);
    fixture.componentRef.setInput('avatarUrl', url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('renders one 40 by 40 canvas under an aria-hidden host', async () => {
    await render(A);
    const host = fixture.nativeElement as HTMLElement;
    const canvases = host.querySelectorAll('canvas');
    expect(canvases).toHaveLength(1);
    expect(canvases[0].width).toBe(40);
    expect(canvases[0].height).toBe(40);
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['a url', A],
    ['null', null],
  ])('asks for no context and builds no image with %s', async (_name, url) => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const image = vi.fn();
    vi.stubGlobal('Image', image);
    await render(url);
    expect(getContext).not.toHaveBeenCalled();
    expect(image).not.toHaveBeenCalled();
  });
});

const looseContext = () => {
  const target: Record<string | symbol, unknown> = {
    drawImage: vi.fn(),
    clearRect: vi.fn(),
  };
  return new Proxy(target, {
    get: (t, prop) => (prop in t ? t[prop] : () => undefined),
    set: (t, prop, value) => {
      t[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
};

class FakeImage {
  static all: FakeImage[] = [];
  naturalWidth = 80;
  naturalHeight = 60;
  src = '';
  private done!: { resolve(): void; reject(): void };
  private readonly settled = new Promise<void>((resolve, reject) => {
    this.done = { resolve, reject: () => reject(new Error('decode failed')) };
  });

  constructor() {
    FakeImage.all.push(this);
  }

  decode(): Promise<void> {
    return this.settled;
  }

  resolve(): void {
    this.done.resolve();
  }

  reject(): void {
    this.done.reject();
  }
}

describe('PixelPhoto on a guarded run', () => {
  let Component: typeof PixelPhotoModule.PixelPhoto;
  let fixture: ComponentFixture<PixelPhotoModule.PixelPhoto>;
  let ctx: CanvasRenderingContext2D;
  let widthSet: ReturnType<typeof vi.spyOn>;

  const drawImage = () => ctx.drawImage as unknown as ReturnType<typeof vi.fn>;

  beforeAll(() => {
    vi.resetModules();
  });

  afterAll(() => {
    vi.resetModules();
  });

  beforeEach(async () => {
    FakeImage.all = [];
    ctx = looseContext();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    vi.stubGlobal('Image', FakeImage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    widthSet = vi.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
    ({ PixelPhoto: Component } = await import('./pixel-photo'));
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function render(url: string | null): Promise<void> {
    fixture = TestBed.createComponent(Component);
    fixture.componentRef.setInput('avatarUrl', url);
    fixture.detectChanges();
    if (url) await booted(1);
  }

  async function booted(images: number): Promise<void> {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(FakeImage.all).toHaveLength(images);
    });
  }

  function change(url: string | null): void {
    fixture.componentRef.setInput('avatarUrl', url);
    fixture.detectChanges();
  }

  const quiet = () => new Promise<void>((done) => setTimeout(done, 0));

  async function drawnA(): Promise<void> {
    await render(A);
    FakeImage.all[0].resolve();
    await vi.waitFor(() => expect(drawImage()).toHaveBeenCalledTimes(1));
  }

  it('draws a url once into 40 by 40 after the decode resolves', async () => {
    await render(A);
    expect(FakeImage.all[0].src).toBe(A);
    expect(drawImage()).not.toHaveBeenCalled();
    FakeImage.all[0].resolve();
    await vi.waitFor(() => expect(drawImage()).toHaveBeenCalledTimes(1));
    expect(drawImage()).toHaveBeenCalledWith(FakeImage.all[0], 10, 0, 60, 60, 0, 0, 40, 40);
  });

  it('starts no second decode for the same url', async () => {
    await drawnA();
    change(A);
    await quiet();
    expect(FakeImage.all).toHaveLength(1);
    expect(drawImage()).toHaveBeenCalledTimes(1);
  });

  it('clears the canvas on a new url before its decode resolves', async () => {
    await drawnA();
    const resets = widthSet.mock.calls.length;
    change(B);
    expect(widthSet.mock.calls.length).toBe(resets + 1);
    expect(FakeImage.all).toHaveLength(2);
    expect(drawImage()).toHaveBeenCalledTimes(1);
    FakeImage.all[1].resolve();
    await vi.waitFor(() => expect(drawImage()).toHaveBeenCalledTimes(2));
    expect(drawImage().mock.calls[1][0]).toBe(FakeImage.all[1]);
  });

  it('draws nothing when an older decode settles after a newer url', async () => {
    await render(A);
    change(B);
    expect(FakeImage.all).toHaveLength(2);
    FakeImage.all[0].resolve();
    await quiet();
    expect(drawImage()).not.toHaveBeenCalled();
    FakeImage.all[1].resolve();
    await vi.waitFor(() => expect(drawImage()).toHaveBeenCalledTimes(1));
    expect(drawImage().mock.calls[0][0]).toBe(FakeImage.all[1]);
  });

  it('draws nothing and throws nothing when the decode rejects', async () => {
    await render(A);
    FakeImage.all[0].reject();
    await quiet();
    expect(drawImage()).not.toHaveBeenCalled();
  });

  it('clears the canvas on null and starts no decode', async () => {
    await drawnA();
    const resets = widthSet.mock.calls.length;
    change(null);
    expect(widthSet.mock.calls.length).toBe(resets + 1);
    await quiet();
    expect(FakeImage.all).toHaveLength(1);
    expect(drawImage()).toHaveBeenCalledTimes(1);
  });

  it('draws nothing when destroyed before the decode resolves', async () => {
    await render(A);
    fixture.destroy();
    FakeImage.all[0].resolve();
    await quiet();
    expect(drawImage()).not.toHaveBeenCalled();
  });
});
