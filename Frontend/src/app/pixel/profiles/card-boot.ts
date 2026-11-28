import { canRunScene, SceneHandle, StreetBootDeps } from '../street/street-boot';
import type { CardPalette } from './card-art';

export type CardArt = typeof import('./card-art');

export interface CardArtHandle extends SceneHandle {
  readonly art: CardArt;
}

export function cardArtDeps(): StreetBootDeps<null, CardArtHandle> {
  return {
    canRun: (canvas) => canRunScene(window, canvas),
    fontsReady: () => Promise.resolve(),
    loadScene: () => import('./card-art').then((art) => () => ({ art, resize() {}, destroy() {} })),
  };
}

export function readPalette(art: CardArt, el: Element): CardPalette {
  const style = getComputedStyle(el);
  return art.paletteFrom((token) => style.getPropertyValue(token).trim());
}
