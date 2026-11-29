import { Sprite } from '../street/pix';
import { cashTier } from './cash-tier';
import { BOX_W, lockbox } from './desk-box';
import { cash, cashFloor } from './desk-cash';
import { deskLayout } from './desk-kit';
import type { DeskLayout } from './desk-kit';
import { MW, machine, tape } from './desk-machine';
import {
  coffeeRing,
  contactShadow,
  desk,
  lamp,
  lampLight,
  nightFall,
  wall,
  windowBlinds,
} from './desk-room';
import type { DeskLayer, DeskMode, DeskWallet } from './desk-watch';

export interface DeskPaint {
  readonly L: DeskLayout;
  readonly layers: Readonly<Record<DeskLayer, Sprite>>;
}

function ringSpot(L: DeskLayout) {
  if (L.mode === 'wide') return { x: L.box.x + 66, y: L.lipY - 8 };
  return { x: L.W - 26, y: L.box.y + 8 };
}

// wallet: null paints the room with the furniture shut.
export function paintDesk(W: number, mode: DeskMode, wallet: DeskWallet | null): DeskPaint {
  const L = deskLayout(W, mode),
    mk = () => new Sprite(L.W, L.H);
  const room = mk(),
    tapeL = mk(),
    mach = mk(),
    boxL = mk(),
    cashL = mk();
  wall(room, L);
  windowBlinds(room, L);
  desk(room, L);
  const ring = ringSpot(L);
  coffeeRing(room, ring.x, ring.y);
  lamp(room, L);
  const tier = wallet ? cashTier(wallet.availableFunds) : null;
  contactShadow(room, L.cash.x - 70, L.cash.x + 72, L.cash.y + 3, 4, 8);
  contactShadow(room, L.box.x - BOX_W / 2, L.box.x + BOX_W / 2 + 7, L.box.y + 2, 4, 8);
  contactShadow(room, L.mach.x - MW / 2, L.mach.x + MW / 2 + 9, L.mach.y + 3, 4, 8);
  if (tier) cashFloor(room, L.cash.x, L.cash.y, tier);
  cash(cashL, L.cash.x, L.cash.y, tier ?? 'shut');
  lockbox(boxL, L.box.x, L.box.y, wallet !== null && wallet.lockedFunds === 0, wallet !== null);
  const m = machine(
    mach,
    L.mach.x,
    L.mach.y,
    wallet ? wallet.lifetimeTurnover : null,
    wallet !== null,
  );
  if (wallet) tape(tapeL, L.mach.x, m.slotY, wallet.lifetimeTurnover);
  for (const l of [cashL, boxL, mach]) l.outline();
  tapeL.outline({ selective: false });
  for (const l of [room, tapeL, mach, boxL, cashL]) {
    lampLight(l, L);
    nightFall(l, L);
  }
  return { L, layers: { room, tape: tapeL, machine: mach, box: boxL, cash: cashL } };
}
