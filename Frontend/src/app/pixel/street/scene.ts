// Street renderer. Moving sprites land on whole screen pixels (smooth motion) and every sprite
// pixel stays square. The turnover meter's effects live here too: popups over buildings, a
// spotlight, coins and sparks, a short shake and a crowd that grows with the player.
import type { FontKey } from './pix';
import { R, INK, Sprite, mix, measure, text } from './pix';
import type { Building, BuildingId } from './city';
import { boardHit, boardRect, compose, CORE, CORE_X } from './city';
import * as K from './sky-art';
import type { PersonSpec, CarKind, PropKind } from './actors';
import * as A from './actors';
import type { BehaviourKind, Situation } from './behaviours';
import {
  LENGTH,
  RETRY_GAP,
  WINDOW_TEXT,
  crouching,
  due,
  nextStart,
  pickBehaviour,
  poseOf,
  taxiFactor,
  hailTime,
  taxiReleased,
} from './behaviours';
import type { SkyKind, Star, Tint } from './daycycle';
import {
  BANNERS,
  MOON_AT,
  SKY_RUN,
  SUN_AT,
  litCount,
  moonAlpha,
  nextSky,
  pickSky,
  skyDue,
  skyDuration,
  starField,
  tintAt,
} from './daycycle';
import { CAR_POOL, WALKER_POOL, pickLook, propOf } from './crowd';
import { CHAT, nextExchange } from './dialogue';
import { deviceScale, streetFit, widthScale } from './street-fit';
import { underRows } from './subway';
import { Subway } from './subway-scene';
import type { HudState } from './hud';
import { hudKey, hudPaper, money } from './hud';

type Mode = 'smooth' | 'snap';
type PartKind = 'coin' | 'spark';
type Line = [string, FontKey, string];

interface SceneOptions {
  interactive?: boolean;
  cssWidth?: () => number;
  scaleWidth?: () => number;
  onHover?: (building: Building | null, event?: PointerEvent) => void;
  onPick?: (building: Building) => void;
  onBoardPick?: () => void;
  onBoardHover?: (event: PointerEvent) => void;
  mode?: Mode;
  scale?: number;
  fit?: boolean;
  heightBudget?: () => number;
  underground?: boolean;
  view?: { x?: number; y?: number; w?: number; h?: number };
  demo?: boolean;
}
interface Actor {
  x: number;
  d: number;
  v: number;
  dist: number;
  leaving?: boolean;
  spec?: unknown;
}
interface Act {
  kind: BehaviourKind;
  t0: number;
  face: number;
  partner?: Walker;
  taxi?: Vehicle;
  text?: string[];
  shot?: boolean;
}
interface Walker extends Actor {
  k: string;
  y: number;
  prop?: PropKind;
  act?: Act;
  nextAt?: number;
}
interface Vehicle extends Actor {
  k: CarKind;
  lane: number;
  wait: number;
  hail?: { stopX: number; stoppedAt: number };
}
interface WalkerSpec {
  k: string;
  y: number;
  v: number;
  d: number;
}
interface VehicleSpec {
  k: CarKind;
  lane: number;
  v: number;
  d: number;
}
interface Puff {
  x: number;
  y: number;
  age: number;
  life: number;
}
interface Pigeon {
  x: number;
  y: number;
  f: number;
  next: number;
  fly?: { t0: number; dx: number };
}
interface Part {
  kind: PartKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  floor: number;
  age: number;
  life: number;
}
interface Popup {
  id: BuildingId;
  img: HTMLCanvasElement;
  x: number;
  y: number;
  at: number;
  life: number;
}
interface Flash {
  id: BuildingId;
  at: number;
  life: number;
}
interface Bill {
  x: number;
  y: number;
  phase: number;
  age: number;
  life: number;
}
interface Cheer {
  w: Walker;
  at: number;
  until: number;
}
interface StreetEventFx {
  at: BuildingId;
  word: string;
  amount: number;
  part: PartKind;
  coins: number;
  bills: number;
  spotlight: boolean;
}
interface LevelUpFx {
  from: HudState;
  hud: HudState;
  reward: number;
  pending: number;
  rain: number;
  crowdStop: number;
}
interface HudAnim {
  t0: number;
  c0: number;
  c1: number;
  p0: number;
  p1: number;
  ms?: number;
  then?: () => void;
}
interface Spot {
  b: Building;
  at: number;
  life: number;
}
interface Directional {
  r: HTMLCanvasElement[];
  l: HTMLCanvasElement[];
}
interface SkyAct {
  kind: SkyKind;
  t0: number;
  dir: number;
  dur: number;
  y: number;
  x: number;
  banner?: HTMLCanvasElement;
}
interface World {
  city: ReturnType<typeof compose>;
  back: HTMLCanvasElement;
  moon: HTMLCanvasElement;
  sunCover: HTMLCanvasElement;
  pool: HTMLCanvasElement[];
  stars: Star[];
  air: { plane: Directional; heli: Directional; blimp: Directional; bird: Directional };
  bg: HTMLCanvasElement;
  fg: HTMLCanvasElement;
  frames: Record<string, Directional>;
  poses: Record<string, { idle: Directional; gest: Directional }>;
  props: Record<PropKind, Directional>;
  cars: Record<string, Directional>;
  beam: { r: HTMLCanvasElement; l: HTMLCanvasElement };
  pigeon: HTMLCanvasElement[];
  pawn: {
    boarded: HTMLCanvasElement;
    open: HTMLCanvasElement;
    neon: HTMLCanvasElement;
    boards: HTMLCanvasElement;
  };
  overlays: Record<string, Record<string, HTMLCanvasElement>>;
  loans: HTMLCanvasElement[];
  outline: Record<string, HTMLCanvasElement>;
  boardOutline: HTMLCanvasElement;
  bubbles: Map<string, HTMLCanvasElement>;
  labels: Map<string, HTMLCanvasElement>;
}

const LOANS = [400, 2000, 10000],
  PAWN_AT = 1000000;
let shared: World | null = null;

const STATION_POOL = WALKER_POOL.filter((look) => !propOf(look));
const POOL_HALF = 20;
const POOL_BANDS = [
  { rx: 18, h: 25 },
  { rx: 13, h: 20 },
  { rx: 8, h: 14 },
];
function lightPool(band: { rx: number; h: number }) {
  const s = new Sprite(POOL_HALF * 2, band.h);
  for (let j = 0; j < band.h; j++) {
    const half = Math.round(band.rx * (0.5 + (0.5 * j) / (band.h - 1)));
    s.rect(POOL_HALF - half, j, half * 2, 1, '#ffd68a');
  }
  return s;
}
function cv(sp: Sprite) {
  return sp.canvas();
}
function outlineOf(b: { s: Sprite }, col: string) {
  const s = new Sprite(b.s.w + 2, b.s.h + 2);
  b.s.each((x, y, c) => {
    if (!c) return;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      if (!b.s.get(x + dx, y + dy)) s.set(x + 1 + dx, y + 1 + dy, col);
  });
  return cv(s);
}

function boardOutlineOf(city: World['city'], col: string) {
  const r = boardRect(city.billboard),
    mask = new Sprite(r.w, r.h);
  mask.rect(0, 0, r.w, r.h, col);
  return outlineOf({ s: mask }, col);
}

export const PEOPLE: Record<string, PersonSpec> = {
  picker: {
    skin: R.skinB,
    hair: 'beanie',
    capRamp: R.green,
    top: R.olive,
    bottom: R.black,
    pose: 'push',
  },
  boombox: {
    skin: R.skinB,
    hair: 'cap',
    capRamp: R.red,
    top: R.purple,
    bottom: R.denim,
    pose: 'carry',
  },
  suit: {
    skin: R.skinC,
    hair: 'long',
    hairRamp: R.blond,
    top: R.denim,
    bottom: R.black,
    pose: 'case',
  },
  hoodie: { skin: R.skinA, hair: 'short', top: R.red, bottom: R.denim, pose: 'walk' },
  oldman: {
    skin: R.skinA,
    hair: 'cap',
    capRamp: R.grey,
    top: R.tan,
    bottom: R.wood,
    pose: 'gesture',
  },
  lady: { skin: R.skinC, hair: 'long', top: R.red, bottom: R.denim, pose: 'gesture' },
  jogger: { skin: R.skinC, hair: 'short', top: R.green, bottom: R.grey, pose: 'walk' },
  shopper: {
    skin: R.skinA,
    hair: 'long',
    hairRamp: R.hair,
    top: R.purple,
    bottom: R.denim,
    pose: 'bag',
  },
  grandpa: { skin: R.skinA, hair: 'bald', top: R.grey, bottom: R.wood, pose: 'cane' },
  courier: {
    skin: R.skinB,
    hair: 'cap',
    capRamp: R.taxi,
    top: R.taxi,
    bottom: R.black,
    pose: 'carry',
  },
  clerk: { skin: R.skinC, hair: 'short', top: R.white, bottom: R.black, pose: 'case' },
  skater: {
    skin: R.skinB,
    hair: 'cap',
    capRamp: R.red,
    top: R.green,
    bottom: R.denim,
    pose: 'board',
    shoes: R.white,
  },
  punk: {
    skin: R.skinC,
    hair: 'mohawk',
    hairRamp: R.gum,
    top: R.black,
    bottom: R.plum,
    pose: 'walk',
    stripe: R.red[3],
    shoes: R.red,
  },
  deliverer: {
    skin: R.skinA,
    hair: 'cap',
    capRamp: R.hoodie,
    top: R.hoodie,
    bottom: R.black,
    pose: 'parcel',
  },
  parent: {
    skin: R.skinB,
    hair: 'long',
    hairRamp: R.hair,
    top: R.teal,
    bottom: R.denim,
    pose: 'push',
  },
  dogwalker: {
    skin: R.skinC,
    hair: 'beanie',
    capRamp: R.purple,
    top: R.moss,
    bottom: R.grey,
    pose: 'push',
  },
  builder: {
    skin: R.skinA,
    hair: 'hardhat',
    capRamp: R.taxi,
    top: R.hoodie,
    bottom: R.coat,
    pose: 'walk',
    stripe: R.white[3],
  },
  student: { skin: R.skinB, hair: 'short', top: R.denim, bottom: R.olive, pose: 'pack' },
};
// How many people and cars the block holds at each meter stop. Index = stop.
const CROWD = { walkers: [0, 1, 2, 3, 5], cars: [0, 0, 1, 1, 2] };
const EXTRA_WALKERS: WalkerSpec[] = [
  { k: 'jogger', y: 11, v: 22, d: 1 },
  { k: 'shopper', y: 12, v: 10, d: -1 },
  { k: 'grandpa', y: 10, v: 6, d: 1 },
  { k: 'courier', y: 13, v: 15, d: -1 },
  { k: 'clerk', y: 11, v: 13, d: 1 },
];
const EXTRA_CARS: VehicleSpec[] = [
  { k: 'sedan', lane: 1, v: 28, d: 1 },
  { k: 'taxi', lane: 0, v: 32, d: -1 },
];
// [chance per frame, shortest off time, longest off time]. The R of OPEN 24 HRS stutters most.
const FLICKER: Record<string, [number, number, number]> = {
  blade: [0.004, 0.05, 0.17],
  cards: [0.004, 0.05, 0.17],
  hours: [0.004, 0.05, 0.17],
  open: [0.004, 0.05, 0.17],
  dice: [0.004, 0.05, 0.17],
  hoursR: [0.025, 0.08, 0.5],
};

function build() {
  if (shared) return shared;
  const city = compose(0);
  const frames: Record<string, Directional> = {};
  const poses: World['poses'] = {};
  const dirFrames = (o: PersonSpec, idx: number[]): Directional => ({
    r: idx.map((f) => cv(A.person(o, f))),
    l: idx.map((f) => cv(A.person(o, f).flipX())),
  });
  for (const [k, o] of Object.entries(PEOPLE)) {
    frames[k] = dirFrames(o, [0, 1, 2, 3]);
    poses[k] = {
      idle: dirFrames({ ...o, pose: 'idle' }, [0]),
      gest: dirFrames({ ...o, pose: 'gesture' }, [0, 1]),
    };
  }
  const propFrames = (make: (f: number) => Sprite): Directional => ({
    r: [0, 1, 2, 3].map((f) => cv(make(f))),
    l: [0, 1, 2, 3].map((f) => cv(make(f).flipX())),
  });
  const cars: Record<string, Directional> = {};
  for (const k of Object.keys(A.CARS) as CarKind[])
    cars[k] = {
      r: [0, 1, 2, 3].map((f) => cv(A.car(k, f))),
      l: [0, 1, 2, 3].map((f) => cv(A.car(k, f, true))),
    };
  const beamR = A.beam(),
    beamL = beamR.flipX();
  const pawn = city.buildings.find((b) => b.id === 'pawn')!;
  const boardRows = new Sprite(pawn.s.w, 28);
  pawn.s.each((x, y, c) => {
    if (c && y >= 46 && y < 74) boardRows.set(x, y - 46, c);
  });
  shared = {
    city,
    back: cv(city.back),
    moon: cv(K.moon()),
    sunCover: cv(city.sunCover),
    pool: POOL_BANDS.map((band) => cv(lightPool(band))),
    stars: starField(80, city.W, 66).filter(([x, y]) => city.openSky(x, y)),
    air: {
      plane: propFrames(K.plane),
      heli: propFrames(K.heli),
      blimp: propFrames(K.blimp),
      bird: propFrames(K.bird),
    },
    bg: cv(city.bg),
    fg: cv(city.fg),
    frames,
    poses,
    props: {
      cart: propFrames(() => A.cart()),
      stroller: propFrames(A.stroller),
      dog: propFrames(A.dog),
    },
    cars,
    beam: { r: cv(beamR), l: cv(beamL) },
    pigeon: [cv(A.pigeon(0)), cv(A.pigeon(1))],
    pawn: {
      boarded: cv(pawn.s),
      open: cv(pawn.open.s),
      neon: cv(pawn.open.fx.neon),
      boards: cv(boardRows),
    },
    overlays: Object.fromEntries(
      city.buildings.map((b) => [
        b.id,
        Object.fromEntries(
          Object.entries(b.fx)
            .filter(([, v]) => v instanceof Sprite)
            .map(([k, v]) => [k, cv(v as Sprite)]),
        ),
      ]),
    ),
    loans: city.buildings.find((b) => b.id === 'bank')!.fx.loans.map(cv),
    outline: Object.fromEntries(city.buildings.map((b) => [b.id, outlineOf(b, '#f6dc6a')])),
    boardOutline: boardOutlineOf(city, '#f6dc6a'),
    bubbles: new Map(),
    labels: new Map(),
  };
  return shared;
}

// One exchange: dots, line A, dots, line B, then a pause so the facade shows again.
const TALK = { lead: 0.3, say: 3.0, gap: 0.3, cycle: 10 };
function talkPhase(since: number): { side: number; dots?: boolean; show?: boolean } {
  const { lead, say, gap } = TALK,
    second = lead + say + gap;
  if (since < lead) return { side: 0, dots: true };
  if (since < lead + say) return { side: 0, show: true };
  if (since < second) return { side: 1, dots: true };
  if (since < second + say) return { side: 1, show: true };
  return { side: -1 };
}
const PIGEON_FLIGHT = 1.6,
  PIGEON_AWAY = 4.5;
const HUD_COUNT_MS = 900;
const LEVEL_UP_FILL_MS = 420;
const GOLD_MS = 1600;
const PLATE_CLEAR_MS = 2800;
const PAPER = '#f4ecdc',
  GOLD = '#ffd75e',
  GREEN = '#9be86a',
  REDL = '#ff8a6a';
const BILL_BODY = '#8cc063',
  BILL_EDGE = '#4f7a3a';
const signedMoney = (n: number): string => `${n >= 0 ? '+' : '-'}$${money(Math.abs(n))}`;
const plateLines = (word: string, amount: number): Line[] => [
  [word, 'tiny', PAPER],
  [signedMoney(amount), 'jersey', amount >= 0 ? GREEN : REDL],
];
const levelLines = (level: number, reward: number): Line[] => [
  ['LEVEL UP', 'tiny', PAPER],
  [`LV ${level}`, 'jersey', GOLD],
  [`+$${money(reward)}`, 'tiny', GREEN],
];
const sameHud = (a: HudState, b: HudState): boolean =>
  a.name === b.name &&
  a.cash === b.cash &&
  a.level === b.level &&
  a.share === b.share &&
  a.nextAt === b.nextAt;
const LINE_H: Record<string, number> = { tiny: 7, micro: 7, jersey: 17 };

class Scene {
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  opts: SceneOptions;
  mode: Mode;
  speed: number;
  w: World;
  city: World['city'];
  turnover: number;
  pawnOpenAt: number;
  loanAt: number[];
  hover: Building | null;
  boardHover: boolean;
  t: number;
  last: number;
  running: boolean;
  visible: boolean;
  reduced: boolean;
  frameTimes: number[];
  buf: HTMLCanvasElement;
  bctx: CanvasRenderingContext2D;
  dark: HTMLCanvasElement;
  dctx: CanvasRenderingContext2D;
  flick: Record<string, { off: number }>;
  popups: Popup[];
  parts: Part[];
  flashes: Flash[];
  bills: Bill[];
  cheers: Cheer[];
  spot: Spot | null;
  shakeUntil: number;
  walkers!: Walker[];
  cars!: Vehicle[];
  talk!: { i: number; since: number };
  puffs!: Puff[];
  puffClock!: number;
  pigeons!: Pigeon[];
  tint: Tint = { r: 0, g: 0, b: 0, sky: 0, street: 0, night: 0 };
  tintCss = '';
  tintKey = -1;
  board?: ReturnType<typeof boardRect>;
  sky: SkyAct | null = null;
  skyAt = 0;
  sit: Situation = {
    reduced: false,
    talkers: false,
    prop: undefined,
    shop: null,
    partner: false,
    taxi: false,
    pigeons: false,
    hydrant: false,
  };
  vw!: number;
  vh!: number;
  vx!: number;
  vy!: number;
  s!: number;
  ds!: number;
  skip = 0;
  private hud: HudState | null = null;
  private hudShown = { cash: 0, share: 0 };
  private hudAnim: HudAnim | null = null;
  private goldUntil = 0;
  private levelUp: LevelUpFx | null = null;
  private sweepTimer: ReturnType<typeof setTimeout> | null = null;
  private hudCacheKey = '';
  private hudImg: HTMLCanvasElement | null = null;
  private readonly observer: IntersectionObserver;
  private readonly abort = new AbortController();
  private destroyed = false;
  private frame = 0;
  private under = 0;
  private sub: Subway | null = null;

  constructor(canvas: HTMLCanvasElement, opts: SceneOptions = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.opts = opts;
    this.mode = opts.mode || 'smooth';
    this.speed = 1;
    this.w = build();
    this.city = this.w.city;
    this.turnover = 0;
    this.pawnOpenAt = -1;
    this.loanAt = [-1, -1, -1];
    this.hover = null;
    this.boardHover = false;
    this.t = 0;
    this.last = 0;
    this.running = false;
    this.visible = true;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.frameTimes = [];
    this.buf = document.createElement('canvas');
    this.bctx = this.buf.getContext('2d')!;
    this.dark = document.createElement('canvas');
    this.dctx = this.dark.getContext('2d')!;
    this.flick = {};
    this.popups = [];
    this.parts = [];
    this.flashes = [];
    this.bills = [];
    this.cheers = [];
    this.spot = null;
    this.shakeUntil = 0;
    this.initActors();
    this.resize();
    if (opts.interactive) this.bindPointer();
    this.observer = new IntersectionObserver(
      (es) => {
        this.visible = es[0].isIntersecting;
        this.kick();
      },
      { threshold: 0 },
    );
    this.observer.observe(canvas);
    document.addEventListener('visibilitychange', () => this.kick(), { signal: this.abort.signal });
    this.kick();
  }
  initActors() {
    const G = this.city.GROUND,
      demo = this.opts.demo;
    const walkers: Omit<Walker, 'dist'>[] = demo
      ? [{ k: 'hoodie', x: CORE_X + 180, y: G + 12, v: 12, d: 1 }]
      : [
          { k: 'picker', x: 120, y: G + 10, v: 7, d: 1, prop: 'cart' },
          { k: 'boombox', x: 420, y: G + 13, v: 14, d: -1 },
          { k: 'suit', x: 300, y: G + 10, v: 16, d: 1 },
          { k: 'hoodie', x: 560, y: G + 13, v: 12, d: -1 },
        ];
    this.walkers = walkers.map((w) => ({ ...w, dist: 0 }));
    if (!demo) for (const w of this.walkers) this.relook(w);
    const cars: Omit<Vehicle, 'dist' | 'wait'>[] = demo
      ? [{ k: 'taxi', x: CORE_X + 120, lane: 1, v: 18, d: 1 }]
      : [
          { k: 'taxi', x: 40, lane: 1, v: 34, d: 1 },
          { k: 'van', x: 360, lane: 1, v: 26, d: 1 },
          { k: 'wagon', x: 500, lane: 0, v: 22, d: -1 },
          { k: 'sedan', x: 160, lane: 0, v: 30, d: -1 },
        ];
    this.cars = cars.map((c) => ({ ...c, dist: 0, wait: 0 }));
    if (!demo) for (const c of this.cars) c.k = this.carFor(c);
    this.talk = { i: 0, since: 0 };
    this.skyAt = nextSky(0, Math.random());
    this.puffs = [];
    this.puffClock = 0;
    this.pigeons = demo
      ? []
      : [0, 1, 2].map((i) => ({
          x: CORE_X + 352 + i * 11,
          y: this.city.GROUND + 7 + (i % 2),
          f: 0,
          next: Math.random(),
        }));
  }
  setMode(m: Mode) {
    this.mode = m;
    this.draw();
  }
  highlight(id: BuildingId | null) {
    this.hover = id ? this.building(id) : null;
    this.draw();
  }
  setSpeed(v: number) {
    this.speed = v;
  }
  setTurnover(v: number) {
    const now = this.t,
      prev = this.turnover;
    this.turnover = v;
    LOANS.forEach((th, k) => {
      if (v >= th && prev < th) this.loanAt[k] = now;
    });
    if (v >= PAWN_AT && prev < PAWN_AT) this.pawnOpenAt = now;
    if (v < PAWN_AT) this.pawnOpenAt = -1;
    this.kick();
    this.draw();
  }
  setHud(hud: HudState | null) {
    const prev = this.hud,
      from = this.hudShown;
    if (prev && hud && sameHud(prev, hud)) return;
    if (hud && this.levelUp && sameHud(this.levelUp.hud, hud)) return;
    this.levelUp = null;
    this.hud = hud;
    this.hudAnim = null;
    this.hudCacheKey = '';
    this.hudImg = null;
    if (hud) {
      const p0 = prev && prev.level === hud.level ? from.share : 0;
      if (prev && !this.reduced && (from.cash !== hud.cash || p0 !== hud.share))
        this.hudAnim = {
          t0: performance.now(),
          c0: from.cash,
          c1: hud.cash,
          p0,
          p1: hud.share,
        };
      else this.hudShown = { cash: hud.cash, share: hud.share };
      this.setCrowd(Math.min(4, hud.level));
    }
    this.kick();
    this.draw();
  }
  hudState() {
    return { ...this.hudShown, animating: this.hudAnim !== null };
  }
  drawHud() {
    const hud = this.hud;
    if (!hud) return;
    const anim = this.hudAnim;
    if (anim) {
      const k = Math.min(1, (performance.now() - anim.t0) / (anim.ms ?? HUD_COUNT_MS)),
        e = 1 - Math.pow(1 - k, 3);
      this.hudShown = {
        cash: k >= 1 ? anim.c1 : Math.round(anim.c0 + (anim.c1 - anim.c0) * e),
        share: anim.p0 + (anim.p1 - anim.p0) * e,
      };
      if (k >= 1) {
        this.hudAnim = null;
        if (anim.then) setTimeout(anim.then, 0);
      }
    }
    const { cash, share } = this.hudShown,
      bill = this.city.billboard,
      gold = performance.now() < this.goldUntil,
      key = hudKey(hud, cash, share, gold);
    if (key !== this.hudCacheKey || !this.hudImg) {
      this.hudCacheKey = key;
      this.hudImg = hudPaper(hud, cash, share, bill.w - 4, gold).canvas();
    }
    this.blit(this.hudImg, bill.x + 3, bill.y + 6);
  }
  // Under reduced motion the loop never runs, so plates would freeze on screen. A timer clears
  // them and repaints the still frame instead.
  private sweepLater() {
    if (this.sweepTimer) clearTimeout(this.sweepTimer);
    this.sweepTimer = setTimeout(() => {
      this.sweepTimer = null;
      this.popups = [];
      this.draw();
    }, PLATE_CLEAR_MS);
  }
  private get paused() {
    return !this.reduced && !this.running;
  }
  play(fx: StreetEventFx) {
    if (this.paused) return;
    this.popup(fx.at, plateLines(fx.word, fx.amount), 2.4);
    if (this.reduced) {
      this.sweepLater();
      return;
    }
    this.flash(fx.at);
    this.burst(fx.at, fx.part, fx.coins);
    if (fx.bills > 0) this.billBurst(fx.at, fx.bills);
    if (fx.spotlight) this.spotlight(fx.at);
  }
  // Phase one tops the bar out on the old level. Phase two, after the gold frame and the rain,
  // counts the new level in from an empty bar. A setHud of the new state during the sequence is
  // absorbed. One that ran before this call already switched the labels and emptied the bar, so
  // phase one then restarts from the share of fx.from.
  playLevelUp(fx: LevelUpFx) {
    if (this.paused) {
      this.levelUp = null;
      this.hudAnim = null;
      this.hud = fx.hud;
      this.hudShown = { cash: fx.hud.cash, share: fx.hud.share };
      this.hudCacheKey = '';
      this.hudImg = null;
      this.setCrowd(fx.crowdStop);
      this.draw();
      return;
    }
    if (this.reduced) {
      this.levelUp = null;
      this.hudAnim = null;
      this.hudShown = { cash: fx.hud.cash, share: fx.hud.share };
      this.celebrate(fx);
      return;
    }
    const p0 = this.hud?.level === fx.from.level ? this.hudShown.share : fx.from.share;
    this.levelUp = fx;
    this.hud = fx.from;
    this.hudCacheKey = '';
    this.hudAnim = {
      t0: performance.now(),
      c0: this.hudShown.cash,
      c1: fx.hud.cash - fx.pending,
      p0,
      p1: 1,
      ms: LEVEL_UP_FILL_MS,
      then: () => {
        if (this.levelUp === fx) this.celebrate(fx);
      },
    };
    this.kick();
  }
  private celebrate(fx: LevelUpFx) {
    if (this.destroyed) return;
    this.levelUp = null;
    this.hud = fx.hud;
    this.hudCacheKey = '';
    this.goldUntil = performance.now() + GOLD_MS;
    this.popup('room', levelLines(fx.hud.level, fx.reward), 2.6);
    this.setCrowd(fx.crowdStop);
    if (this.reduced) this.sweepLater();
    else {
      this.coinRain(fx.rain);
      this.cheer(3);
      this.shake(0.3);
      this.hudAnim = {
        t0: performance.now(),
        c0: fx.hud.cash - fx.pending,
        c1: fx.hud.cash,
        p0: 0,
        p1: fx.hud.share,
      };
    }
    this.kick();
  }

  // ----- crowd: extra people and cars walk in from the edge and walk out again -----
  setCrowd(stop: number) {
    if (this.opts.demo) return;
    const G = this.city.GROUND;
    this.syncExtras(this.walkers, EXTRA_WALKERS, CROWD.walkers[stop], (spec) => {
      const k = this.lookFor();
      return { ...spec, k, prop: propOf(k), y: G + spec.y, dist: 0 };
    });
    this.syncExtras(this.cars, EXTRA_CARS, CROWD.cars[stop], (spec) => ({
      ...spec,
      k: this.carFor(),
      dist: 0,
      wait: 0,
    }));
  }
  lookFor(skip?: Walker) {
    const inUse = this.walkers.filter((w) => w !== skip).map((w) => w.k);
    return pickLook(WALKER_POOL, inUse, Math.random());
  }
  relook(w: Walker) {
    if (w.prop === 'cart') return;
    w.k = this.lookFor(w);
    w.prop = propOf(w.k);
  }
  carFor(skip?: Vehicle) {
    const inUse = this.cars.filter((c) => c !== skip).map((c) => c.k);
    return pickLook(CAR_POOL, inUse, Math.random());
  }
  syncExtras<S extends { d: number }, T extends Actor>(
    list: T[],
    specs: S[],
    want: number,
    make: (spec: S) => Omit<T, 'x' | 'spec'>,
  ) {
    specs.forEach((spec, k) => {
      const cur = list.find((a) => a.spec === spec);
      if (cur) {
        cur.leaving = k >= want;
        return;
      }
      if (k >= want) return;
      const a = make(spec) as T;
      a.spec = spec;
      a.x = this.entryX(a.d);
      list.push(a);
    });
  }
  entryX(d: number) {
    return d > 0 ? this.vx - 34 : this.vx + this.vw + 14;
  }
  offView(a: Actor) {
    return a.x < this.vx - 40 || a.x > this.vx + this.vw + 40;
  }

  // ----- sky events and the day cycle -----
  stepSky() {
    if (this.sky) {
      if (this.t - this.sky.t0 < this.sky.dur) return;
      this.sky = null;
      this.skyAt = nextSky(this.t, Math.random());
      return;
    }
    if (skyDue(false, this.t, this.skyAt)) this.startSky();
  }
  startSky() {
    const kind = pickSky(tintAt(this.t, this.tint).night, Math.random()),
      dir = Math.random() < 0.5 ? 1 : -1,
      banner =
        kind === 'plane'
          ? cv(K.banner(BANNERS[Math.floor(Math.random() * BANNERS.length)], dir < 0))
          : undefined,
      act: SkyAct = {
        kind,
        t0: this.t,
        dir,
        banner,
        dur: skyDuration(kind, this.vw, banner?.width ?? 0),
        y: this.vy + SKY_RUN[kind].y + (kind === 'star' ? Math.random() * 14 : 0),
        x: this.vx + 30 + Math.random() * Math.max(0, this.vw - 120),
      };
    this.sky = act;
  }
  tintColor() {
    const { r, g, b } = this.tint,
      key = (r << 16) | (g << 8) | b;
    if (key !== this.tintKey) {
      this.tintKey = key;
      this.tintCss = `rgb(${r},${g},${b})`;
    }
    return this.tintCss;
  }
  wash(alpha: number, x: number, y: number, w: number, h: number) {
    if (alpha < 0.004 || w <= 0 || h <= 0) return;
    const c = this.target();
    c.globalAlpha = alpha;
    this.px(x, y, w, h, this.tintColor());
    c.globalAlpha = 1;
  }
  washStreet(alpha: number) {
    const r = (this.board ??= boardRect(this.city.billboard)),
      { vx, vy, vw, vh } = this,
      top = Math.max(0, r.y - vy),
      bottom = Math.min(vh, r.y + r.h - vy),
      left = Math.max(0, r.x - vx),
      right = Math.min(vw, r.x + r.w - vx);
    this.wash(alpha, vx, vy, vw, top);
    this.wash(alpha, vx, vy + bottom, vw, vh - bottom);
    this.wash(alpha, vx, vy + top, left, bottom - top);
    this.wash(alpha, vx + right, vy + top, vw - right, bottom - top);
  }
  drawLights(list: { x: number; y: number; w: number; h: number }[], night: number) {
    const n = litCount(list.length, night),
      x0 = this.vx,
      x1 = this.vx + this.vw,
      y0 = this.vy,
      y1 = this.vy + this.vh;
    for (let i = 0; i < n; i++) {
      const l = list[i];
      if (l.x + l.w < x0 || l.x > x1 || l.y + l.h < y0 || l.y > y1) continue;
      this.px(l.x, l.y, l.w, l.h, l.w > 1 ? R.lit[2] : '#ffcf7a');
      if (l.w > 1) this.px(l.x, l.y, l.w, 1, R.lit[1]);
    }
  }
  drawStars(night: number) {
    const c = this.target();
    for (const [x, y, phase] of this.w.stars) {
      c.globalAlpha = night * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.t * 1.7 + phase)));
      this.px(x, y, 1, 1, '#f2eeff');
    }
    c.globalAlpha = 1;
  }
  drawSkyAct(act: SkyAct) {
    const w = this.w,
      run = SKY_RUN[act.kind],
      e = this.t - act.t0,
      side = act.dir > 0 ? 'r' : 'l',
      from = act.dir > 0 ? this.vx - run.length - 10 : this.vx + this.vw + 10,
      x = from + act.dir * run.speed * e,
      flap = Math.floor(e * 6) % 2;
    switch (act.kind) {
      case 'plane': {
        const img = w.air.plane[side][flap],
          bob = Math.round(Math.sin(e * 1.3) * 1.5);
        this.blit(img, x, act.y + bob);
        if (act.banner)
          this.blit(
            act.banner,
            act.dir > 0 ? x - act.banner.width + 2 : x + img.width - 2,
            act.y + bob + 1,
          );
        return;
      }
      case 'heli':
        this.blit(w.air.heli[side][flap], x, act.y + Math.round(Math.sin(e * 2) * 2));
        return;
      case 'blimp':
        this.blit(w.air.blimp[side][0], x, act.y + Math.round(Math.sin(e * 0.7) * 2));
        return;
      case 'birds':
        for (let k = 0; k < 5; k++)
          this.blit(
            w.air.bird[side][(flap + k) % 2],
            x - act.dir * (Math.abs(k - 2) * 6),
            act.y + Math.abs(k - 2) * 4 + Math.round(Math.sin(e * 2 + k) * 2),
          );
        return;
      case 'star': {
        const c = this.target(),
          fade = Math.max(0, 1 - e / act.dur),
          sx = act.x + act.dir * run.speed * e,
          sy = act.y + e * run.speed * 0.25;
        for (let k = 0; k < 9; k++) {
          c.globalAlpha = Math.max(0, 0.95 - k * 0.1) * fade;
          this.px(sx - act.dir * k * 1.6, sy - k * 0.7, 2, 1, '#fff4d0');
        }
        c.globalAlpha = 1;
      }
    }
  }
  drawBackLayer() {
    const w = this.w,
      t = tintAt(this.t, this.tint),
      c = this.city;
    this.layer(w.back);
    if (t.night > 0.01) this.blit(w.sunCover, SUN_AT.x - 22, SUN_AT.y - 22, 0.95 * t.night);
    this.wash(t.sky, this.vx, this.vy, this.vw, c.GROUND - this.vy);
    this.drawLights(c.lights.behind, t.night);
    if (t.night > 0.02) this.drawStars(t.night);
    if (t.night > 0.5)
      this.blit(w.moon, MOON_AT.x, MOON_AT.y - (1 - t.night) * 10, moonAlpha(t.night));
    if (this.sky) this.drawSkyAct(this.sky);
  }
  drawNight() {
    const t = this.tint,
      c = this.city,
      w = this.w;
    this.washStreet(t.street);
    if (t.night < 0.02) return;
    for (const lamp of c.lamps)
      for (const pool of w.pool) this.blit(pool, lamp.x - POOL_HALF, c.GROUND - 10, 0.1 * t.night);
  }
  layer(img: HTMLCanvasElement) {
    if (this.mode === 'snap')
      this.bctx.drawImage(img, this.vx, this.vy, this.vw, this.vh, 0, 0, this.vw, this.vh);
    else
      this.ctx.drawImage(
        img,
        this.vx,
        this.vy,
        this.vw,
        this.vh,
        0,
        0,
        this.vw * this.ds,
        this.vh * this.ds,
      );
  }

  // ----- walker behaviours: one at a time per walker, only where they fit -----
  stepAct(w: Walker) {
    w.nextAt ??= nextStart(this.t, Math.random());
    if (w.act) {
      if (!this.actAlive(w, w.act)) this.endAct(w);
      return;
    }
    if (!w.leaving) this.tryAct(w);
  }
  tryAct(w: Walker) {
    if (!due(false, this.t, w.nextAt!)) return;
    const inView = w.x > this.vx + 8 && w.x < this.vx + this.vw - 8;
    const kind = inView ? pickBehaviour(this.situationOf(w), Math.random()) : null;
    if (kind) this.startAct(w, kind);
    else w.nextAt = this.t + RETRY_GAP;
  }
  situationOf(w: Walker): Situation {
    const s = this.sit;
    s.reduced = this.reduced;
    s.talkers = this.nearTalkers(w);
    s.prop = w.prop;
    s.shop = this.shopAt(w.x);
    s.partner = this.partnerOf(w) !== null;
    s.taxi = this.taxiFor(w) !== null;
    s.pigeons = this.pigeonsAhead(w);
    s.hydrant = Math.abs(w.x - this.hydrantStop(w)) <= 6;
    return s;
  }
  nearTalkers(w: Walker) {
    return w.x > CORE_X - 20 && w.x < CORE_X + 85;
  }
  shopAt(x: number) {
    const b = this.city.buildings.find(
      (o) => o.id in WINDOW_TEXT && x > o.x + 10 && x < o.x + o.w - 10,
    );
    return b ? b.id : null;
  }
  partnerOf(w: Walker) {
    const o = this.walkers.find(
      (p) =>
        p !== w &&
        !p.act &&
        !p.leaving &&
        !p.prop &&
        !this.nearTalkers(p) &&
        Math.abs(p.x - w.x) >= 18 &&
        Math.abs(p.x - w.x) <= 70 &&
        p.x > this.vx + 8 &&
        p.x < this.vx + this.vw - 8,
    );
    return o ?? null;
  }
  taxiFor(w: Walker) {
    const half = this.w.cars['taxi'].r[0].width / 2;
    const c = this.cars.find((car) => {
      if (car.k !== 'taxi' || car.lane !== 0 || car.wait > 0 || car.hail || car.leaving)
        return false;
      const gap = (w.x - (car.x + half)) * car.d;
      return (
        gap >= 40 &&
        gap <= 150 &&
        hailTime(gap, car.v) <= LENGTH.hail - 1 &&
        car.x > this.vx &&
        car.x < this.vx + this.vw - 40
      );
    });
    return c ?? null;
  }
  pigeonsAhead(w: Walker) {
    if (this.pigeons.length < 2 || this.pigeons[0].fly) return false;
    const gap = (this.pigeons[1].x - w.x) * w.d;
    return gap >= 16 && gap <= 55;
  }
  hydrantStop(w: Walker) {
    const hx = this.city.hydrant.x;
    return w.d > 0 ? hx - 20 : hx + 21;
  }
  startAct(w: Walker, kind: BehaviourKind) {
    const act: Act = { kind, t0: this.t, face: w.d };
    w.act = act;
    if (kind === 'window') act.text = WINDOW_TEXT[this.shopAt(w.x)!];
    if (kind === 'wave') {
      const o = this.partnerOf(w)!;
      act.partner = o;
      act.face = Math.sign(o.x - w.x) || w.d;
      o.act = { kind, t0: this.t, face: -act.face, partner: w };
    }
    if (kind === 'hail') {
      const c = this.taxiFor(w)!;
      act.taxi = c;
      act.face = -c.d;
      c.hail = { stopX: w.x - this.w.cars['taxi'].r[0].width / 2, stoppedAt: -1 };
    }
  }
  actAlive(w: Walker, act: Act) {
    const elapsed = this.t - act.t0;
    if (w.leaving || elapsed >= LENGTH[act.kind]) return false;
    if (act.kind === 'wave') return act.partner?.act?.partner === w;
    if (act.kind === 'hail') return !!act.taxi?.hail && act.taxi.k === 'taxi';
    if (act.kind === 'shoo' && !act.shot && elapsed > 1) {
      act.shot = true;
      for (const p of this.pigeons) p.fly = { t0: this.t, dx: Math.sign(p.x - w.x) || 1 };
    }
    return true;
  }
  endAct(w: Walker) {
    if (w.act?.taxi) w.act.taxi.hail = undefined;
    w.act = undefined;
    w.nextAt = nextStart(this.t, Math.random());
  }
  hailFactor(c: Vehicle) {
    const h = c.hail;
    if (!h) return 1;
    const remaining = (h.stopX - c.x) * c.d;
    if (h.stoppedAt < 0 && remaining <= 0.6) h.stoppedAt = this.t;
    if (taxiReleased(h.stoppedAt, this.t)) {
      c.hail = undefined;
      return 1;
    }
    return taxiFactor(remaining, h.stoppedAt, this.t);
  }

  // ----- effects for the meter -----
  building(id: BuildingId) {
    return this.city.buildings.find((b) => b.id === id) || null;
  }
  centerOf(id: BuildingId) {
    const b = this.building(id);
    if (!b) return 0;
    return ((b.x + b.w / 2 - this.vx) * this.ds) / (window.devicePixelRatio || 1);
  }
  // A popup is a dark plate with a border in the tone of its main line, so it reads over any
  // part of the street, the billboard included.
  label(lines: Line[]) {
    const key = JSON.stringify(lines);
    if (this.w.labels.has(key)) return this.w.labels.get(key)!;
    const widths = lines.map(([t, f]) => measure(t, f)),
      w = Math.max(...widths) + 8;
    const h = lines.reduce((n, [, f]) => n + LINE_H[f], 0) + 5,
      s = new Sprite(w, h);
    const tone = mix(lines[Math.min(1, lines.length - 1)][2], INK, 0.35);
    s.rect(1, 1, w - 2, h - 2, INK);
    s.hline(1, 0, w - 2, tone);
    s.hline(1, h - 1, w - 2, tone);
    s.vline(0, 1, h - 2, tone);
    s.vline(w - 1, 1, h - 2, tone);
    let y = 3;
    lines.forEach(([t, f, col], k) => {
      text(s, t, Math.floor((w - widths[k]) / 2), y, col, f, { alignTop: true });
      y += LINE_H[f];
    });
    const img = cv(s);
    this.w.labels.set(key, img);
    return img;
  }
  // A new popup ends every older one it would cover, so two plates never stack.
  popup(id: BuildingId, lines: Line[], life = 2.2) {
    const b = this.building(id);
    if (!b) return;
    const img = this.label(lines),
      at = this.t;
    const next = {
      id,
      img,
      x: b.x + b.w / 2 - img.width / 2,
      y: Math.max(16, b.y - 4 - img.height),
      at,
      life,
    };
    const hits = (p: Popup) =>
      p.x < next.x + img.width &&
      next.x < p.x + p.img.width &&
      p.y - 10 < next.y + img.height &&
      next.y - 10 < p.y + p.img.height;
    for (const p of this.popups) if (hits(p)) p.life = Math.min(p.life, at - p.at + 0.12);
    this.popups.push(next);
    this.kick();
  }
  spotlight(id: BuildingId, life = 1.6) {
    const b = this.building(id);
    if (!b) return;
    this.spot = { b, at: this.t, life };
    this.kick();
  }
  shake(life = 0.45) {
    this.shakeUntil = this.t + life;
    this.kick();
  }
  origin(b: Building) {
    if (b.id === 'room' && b.fx.tv)
      return { x: b.x - 1 + b.fx.tv.x + 4, y: b.y - 1 + b.fx.tv.y + 5 };
    if (b.id === 'bank') return { x: b.x + b.w / 2, y: b.y + 14 };
    if (b.id === 'pawn') return { x: b.x + 31, y: b.y + 56 };
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }
  burst(id: BuildingId, kind: PartKind, n: number) {
    const b = this.building(id);
    if (!b) return;
    const o = this.origin(b),
      G = this.city.GROUND,
      rnd = (a: number, z: number) => a + Math.random() * (z - a);
    for (let k = 0; k < n; k++) {
      if (kind === 'coin')
        this.parts.push({
          kind,
          x: o.x + rnd(-4, 4),
          y: o.y,
          vx: rnd(-34, 34),
          vy: rnd(-95, -45),
          floor: G + rnd(5, 12),
          age: 0,
          life: rnd(1.4, 2.2),
        });
      else
        this.parts.push({
          kind,
          x: o.x + rnd(-24, 24),
          y: o.y + rnd(-6, 6),
          vx: rnd(-30, 30),
          vy: rnd(-50, -10),
          floor: G + 14,
          age: 0,
          life: rnd(0.35, 0.7),
        });
    }
    this.kick();
  }
  flash(id: BuildingId, life = 1.2) {
    if (this.reduced || !this.building(id)) return;
    this.flashes = this.flashes.filter((f) => f.id !== id);
    this.flashes.push({ id, at: this.t, life });
    this.kick();
  }
  billBurst(id: BuildingId, n: number) {
    const b = this.building(id);
    if (!b || this.reduced) return;
    const o = this.origin(b),
      rnd = (a: number, z: number) => a + Math.random() * (z - a);
    for (let k = 0; k < n; k++)
      this.bills.push({
        x: o.x + rnd(-10, 10),
        y: o.y + rnd(-4, 4),
        phase: rnd(0, 6),
        age: 0,
        life: rnd(1.5, 2.3),
      });
    this.kick();
  }
  coinRain(n: number) {
    if (this.reduced) return;
    const bill = this.city.billboard,
      G = this.city.GROUND,
      rnd = (a: number, z: number) => a + Math.random() * (z - a);
    for (let k = 0; k < n; k++)
      this.parts.push({
        kind: 'coin',
        x: bill.x + 4 + rnd(0, bill.w - 8),
        y: bill.y + 44,
        vx: rnd(-10, 10),
        vy: rnd(5, 45),
        floor: G + rnd(4, 12),
        age: 0,
        life: rnd(1.9, 2.7),
      });
    this.kick();
  }
  cheer(n: number) {
    if (this.reduced) return;
    const seen = this.walkers
      .filter((w) => w.x > this.vx + 8 && w.x < this.vx + this.vw - 8)
      .slice(0, n);
    for (const w of seen) this.cheers.push({ w, at: this.t, until: this.t + 1.5 });
    this.kick();
  }
  shakeOffset() {
    if (this.t >= this.shakeUntil) return 0;
    return Math.random() < 0.5 ? -1 : 1;
  }

  resize() {
    const o = this.opts,
      dpr = window.devicePixelRatio || 1;
    const cw = o.cssWidth ? o.cssWidth() : this.cv.parentElement!.clientWidth;
    const sw = o.scaleWidth ? o.scaleWidth() : cw;
    const view = o.view || {};
    let s: number;
    let skyRows = 0;
    if (o.heightBudget) {
      const fit = streetFit({
        viewportWidth: sw,
        heightBudget: o.heightBudget(),
        dpr,
        rows: this.city.H,
        worldCols: this.city.W,
      });
      s = fit.scale;
      skyRows = fit.skyRows;
    } else {
      s = o.scale || widthScale(sw);
    }
    const ds = deviceScale(s, dpr);
    this.vw = o.fit
      ? Math.max(40, Math.ceil((cw * dpr) / ds))
      : view.w || Math.min(this.city.W, Math.max(Math.floor((cw * dpr) / ds), CORE + 8));
    this.vh = view.h || this.city.H - skyRows;
    this.vy = view.y || skyRows;
    this.vx =
      view.x ??
      Math.max(0, Math.min(this.city.W - this.vw, Math.round(CORE_X + CORE / 2 - this.vw / 2)));
    this.s = s;
    this.ds = ds;
    this.under = underRows(
      !!o.underground,
      o.heightBudget ? o.heightBudget() - (this.vh * ds) / dpr : 0,
      ds / dpr,
    );
    if (this.under > 0)
      this.sub ??= new Subway(this.city.W, this.w.frames, this.w.poses, STATION_POOL, this.reduced);
    this.sub?.setRows(this.under);
    const rows = this.vh + this.under;
    this.cv.width = this.vw * this.ds;
    this.cv.height = rows * this.ds;
    this.cv.style.width = (this.vw * this.ds) / dpr + 'px';
    this.cv.style.height = (rows * this.ds) / dpr + 'px';
    this.buf.width = this.vw;
    this.buf.height = rows;
    this.dark.width = this.vw;
    this.dark.height = this.vh;
    this.draw();
  }
  bindPointer() {
    const signal = this.abort.signal;
    const toArt = (e: MouseEvent): [number, number] => {
      const r = this.cv.getBoundingClientRect();
      return [
        this.vx + ((e.clientX - r.left) * this.vw) / r.width,
        this.vy + ((e.clientY - r.top) * (this.vh + this.under)) / r.height,
      ];
    };
    const pick = (ax: number, ay: number) =>
      this.city.buildings.find(
        (b) =>
          ax >= b.x &&
          ax < b.x + b.w &&
          ay >= b.y &&
          ay < this.city.GROUND &&
          b.s.get(Math.floor(ax - b.x + 1), Math.floor(ay - b.y + 1)),
      );
    const overBoard = (e: MouseEvent) =>
      !!this.opts.onBoardPick && boardHit(this.city.billboard, ...toArt(e));
    this.cv.addEventListener(
      'pointermove',
      (e) => {
        const board = overBoard(e);
        const b = board ? null : pick(...toArt(e)) || null;
        if (b !== this.hover || board !== this.boardHover) {
          this.hover = b;
          this.boardHover = board;
          this.draw();
        }
        this.cv.style.cursor = b || board ? 'pointer' : 'default';
        if (board) this.opts.onBoardHover && this.opts.onBoardHover(e);
        else this.opts.onHover && this.opts.onHover(b, e);
      },
      { signal },
    );
    this.cv.addEventListener(
      'pointerleave',
      () => {
        this.hover = null;
        this.boardHover = false;
        this.draw();
        this.opts.onHover && this.opts.onHover(null);
      },
      { signal },
    );
    this.cv.addEventListener(
      'click',
      (e) => {
        if (overBoard(e)) {
          this.opts.onBoardPick && this.opts.onBoardPick();
          return;
        }
        const b = pick(...toArt(e));
        if (b && this.opts.onPick) this.opts.onPick(b);
      },
      { signal },
    );
  }
  kick() {
    if (this.destroyed) return;
    const want = !this.reduced && this.visible && !document.hidden;
    if (want && !this.running) {
      this.running = true;
      this.last = performance.now();
      this.frameTimes = [];
      this.skip = 12;
      this.frame = requestAnimationFrame((ts) => this.loop(ts));
    }
    if (!want) {
      this.running = false;
      cancelAnimationFrame(this.frame);
    }
    if (!want) this.draw();
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.running = false;
    if (this.sweepTimer) clearTimeout(this.sweepTimer);
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.abort.abort();
  }
  loop(ts: number) {
    if (!this.running) return;
    const dt = Math.max(0, Math.min(0.05, (ts - this.last) / 1000));
    if (this.skip > 0) this.skip -= 1;
    else if (this.last && ts > this.last) {
      this.frameTimes.push(ts - this.last);
      if (this.frameTimes.length > 240) this.frameTimes.shift();
    }
    this.last = ts;
    this.update(dt * this.speed, dt);
    this.draw();
    this.frame = requestAnimationFrame((t2) => this.loop(t2));
  }
  stats() {
    const a = this.frameTimes.slice().sort((x, y) => x - y);
    if (!a.length) return null;
    const avg = a.reduce((x, y) => x + y, 0) / a.length;
    return { avg, p95: a[Math.floor(a.length * 0.95)], max: a[a.length - 1], n: a.length };
  }
  pastExit(c: Vehicle, W: number) {
    if (c.d > 0) {
      if (this.opts.demo) return c.x > this.vx + this.vw + 10;
      return c.x > W + 10;
    }
    return c.x < -60;
  }
  reentryX(c: Vehicle, W: number) {
    if (c.d > 0) {
      if (this.opts.demo) return this.vx - 50;
      return -60;
    }
    return W + 10;
  }
  update(dt: number, rawDt: number) {
    this.t += rawDt;
    this.sub?.step(this.t, rawDt);
    const W = this.city.W;
    for (const w of this.walkers) {
      if (!this.opts.demo) this.stepAct(w);
      if (w.act) continue;
      w.x += w.v * w.d * dt;
      w.dist += w.v * dt;
      if (w.leaving) continue;
      if (w.x > W + 30 || w.x < -30) {
        w.x = w.x > 0 ? -30 : W + 30;
        if (!this.opts.demo) this.relook(w);
      }
      if (this.opts.demo && w.x > this.vx + this.vw + 20) w.x = this.vx - 20;
    }
    this.walkers = this.walkers.filter((w) => !(w.leaving && this.offView(w)));
    for (const c of this.cars) {
      if (c.wait > 0) {
        c.wait -= dt;
        continue;
      }
      const k = this.hailFactor(c);
      c.x += c.v * k * c.d * dt;
      c.dist += c.v * k * dt;
      if (this.pastExit(c, W) && !c.leaving) {
        c.hail = undefined;
        c.x = this.reentryX(c, W);
        if (!this.opts.demo) c.k = this.carFor(c);
        c.wait = this.opts.demo ? 0.4 : 1 + Math.random() * 3;
      }
    }
    this.cars = this.cars.filter((c) => !(c.leaving && this.offView(c)));
    this.puffClock += dt;
    if (!this.opts.demo && this.puffClock > 0.34) {
      this.puffClock = 0;
      this.puffs.push({
        x: this.city.manhole.x + (Math.random() * 6 - 3),
        y: this.city.manhole.y - 1,
        age: 0,
        life: 2.4 + Math.random(),
      });
    }
    for (const p of this.puffs) {
      p.age += dt;
      p.y -= 7 * dt;
      p.x += 3 * dt;
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    for (const p of this.pigeons) {
      if (p.fly && this.t - p.fly.t0 > PIGEON_AWAY) p.fly = undefined;
      p.next -= rawDt;
      if (p.next < 0) {
        p.f = 1 - p.f;
        p.next = 0.2 + Math.random() * 1.2;
      }
    }
    if (!this.opts.demo) this.stepSky();
    this.talk.since += rawDt;
    if (this.talk.since > TALK.cycle) {
      this.talk.since = 0;
      this.talk.i = nextExchange(this.talk.i, CHAT.length, Math.random());
    }
    for (const [k, [p, lo, hi]] of Object.entries(FLICKER)) {
      const f = this.flick[k] || (this.flick[k] = { off: 0 });
      if (f.off > 0) f.off -= rawDt;
      else if (Math.random() < p) f.off = lo + Math.random() * (hi - lo);
    }
    for (const p of this.parts) {
      p.age += rawDt;
      p.vy += (p.kind === 'coin' ? 230 : 80) * rawDt;
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      if (p.kind !== 'coin' || p.vy <= 0 || p.y < p.floor) continue;
      p.y = p.floor;
      p.vy *= -0.35;
      p.vx *= 0.5;
      if (Math.abs(p.vy) < 14) {
        p.vy = 0;
        p.vx = 0;
      }
    }
    this.parts = this.parts.filter((p) => p.age < p.life);
    this.popups = this.popups.filter((p) => this.t - p.at < p.life);
    for (const b of this.bills) {
      b.age += rawDt;
      b.y += 15 * rawDt;
      b.x += Math.sin(b.age * 5 + b.phase) * 16 * rawDt;
    }
    this.bills = this.bills.filter((b) => b.age < b.life);
    this.flashes = this.flashes.filter((f) => this.t - f.at < f.life);
    this.cheers = this.cheers.filter((c) => this.t < c.until);
  }

  // drawing helpers: X and Y are world art coordinates, possibly fractional
  target() {
    return this.mode === 'snap' ? this.bctx : this.ctx;
  }
  drawWalker(wk: Walker) {
    const w = this.w,
      fr = Math.floor(wk.dist / 2.6) % 4,
      face = wk.act ? wk.act.face : wk.d,
      side = face > 0 ? 'r' : 'l';
    if (wk.act) this.drawAct(wk, wk.act, side);
    else this.blit(w.frames[wk.k][side][fr], wk.x - 10, wk.y - A.PERSON_LIFT);
    if (!wk.prop) return;
    const prop = w.props[wk.prop][wk.d > 0 ? 'r' : 'l'][fr],
      bob = wk.act?.kind === 'sniff' ? Math.floor(this.t * 4) % 2 : 0;
    this.blit(
      prop,
      wk.d > 0 ? wk.x + 5 : wk.x - 5 - prop.width,
      wk.y - prop.height + 1 + (wk.prop === 'dog' ? bob : 0),
    );
  }
  drawAct(wk: Walker, act: Act, side: 'r' | 'l') {
    const w = this.w,
      elapsed = this.t - act.t0,
      pose = poseOf(act.kind),
      set = w.poses[wk.k],
      x = wk.x - 10,
      y = wk.y - A.PERSON_LIFT;
    let img: HTMLCanvasElement;
    if (pose === 'walk') img = w.frames[wk.k][side][1];
    else if (pose === 'idle') img = set.idle[side][0];
    else if (pose === 'watch') img = set.gest[side][1];
    else img = set.gest[side][Math.floor(elapsed * 4) % 2];
    if (crouching(act.kind, elapsed)) {
      this.blitRows(img, x, y, 20, 11, 20);
      this.blitRows(img, x, y, 0, 20, 5);
    } else this.blit(img, x, y);
    this.drawActFx(wk, act, elapsed, wk.y - 26);
  }
  drawActBubbles() {
    for (const wk of this.walkers) {
      const act = wk.act;
      if (act?.kind !== 'window' || !act.text) continue;
      const elapsed = this.t - act.t0;
      if (elapsed <= 0.5 || elapsed >= LENGTH.window - 0.4) continue;
      const img = this.bubble(act.text, 12);
      this.blit(img, wk.x - 13, wk.y - 26 - img.height + 1);
    }
  }
  drawActFx(wk: Walker, act: Act, elapsed: number, y: number) {
    if (act.kind === 'watch' && Math.floor(elapsed * 3) % 2 === 0)
      this.px(wk.x + (act.face > 0 ? 3 : -4), wk.y - 17, 1, 1, '#fff4c8');
    if (act.kind === 'coin' && elapsed > 0.1 && elapsed < 2.4) {
      const fall = Math.min(1, elapsed / 0.7),
        cx = wk.x + act.face * 6,
        cy = wk.y - 14 + 13 * fall * fall;
      this.px(cx, cy, 2, 2, GOLD);
      this.px(cx, cy, 1, 1, '#fff4c8');
    }
  }
  drawPigeon(p: Pigeon) {
    if (!p.fly) {
      this.blit(this.w.pigeon[p.f], p.x, p.y - 9);
      return;
    }
    const e = this.t - p.fly.t0;
    if (e >= PIGEON_FLIGHT) return;
    this.blit(this.w.pigeon[Math.floor(e * 9) % 2], p.x + p.fly.dx * e * 34, p.y - 9 - e * 26);
  }
  blitRows(img: HTMLCanvasElement, x: number, y: number, sy: number, sh: number, dy: number) {
    const c = this.target();
    if (this.mode === 'snap')
      c.drawImage(
        img,
        0,
        sy,
        img.width,
        sh,
        Math.round(x - this.vx),
        Math.round(y + dy - this.vy),
        img.width,
        sh,
      );
    else {
      const ds = this.ds;
      c.drawImage(
        img,
        0,
        sy,
        img.width,
        sh,
        Math.round((x - this.vx) * ds),
        Math.round((y + dy - this.vy) * ds),
        img.width * ds,
        sh * ds,
      );
    }
  }
  blit(img: HTMLCanvasElement, x: number, y: number, alpha?: number) {
    const c = this.target();
    if (alpha !== undefined) c.globalAlpha = alpha;
    if (this.mode === 'snap') c.drawImage(img, Math.round(x - this.vx), Math.round(y - this.vy));
    else {
      const ds = this.ds;
      c.drawImage(
        img,
        Math.round((x - this.vx) * ds),
        Math.round((y - this.vy) * ds),
        img.width * ds,
        img.height * ds,
      );
    }
    if (alpha !== undefined) c.globalAlpha = 1;
  }
  px(x: number, y: number, w: number, h: number, col: string) {
    const c = this.target();
    c.fillStyle = col;
    if (this.mode === 'snap') c.fillRect(Math.round(x - this.vx), Math.round(y - this.vy), w, h);
    else {
      const ds = this.ds;
      c.fillRect(Math.round((x - this.vx) * ds), Math.round((y - this.vy) * ds), w * ds, h * ds);
    }
  }
  disc(cx: number, cy: number, r: number, col: string, alpha: number) {
    const c = this.target(),
      x0 = Math.round(cx),
      y0 = Math.round(cy),
      n = Math.ceil(r);
    c.globalAlpha = alpha;
    for (let y = -n; y <= n; y++) {
      const hw = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      this.px(x0 - hw, y0 + y, hw * 2 + 1, 1, col);
    }
    c.globalAlpha = 1;
  }
  on(k: string) {
    const f = this.flick[k];
    return !f || f.off <= 0;
  }
  bubble(lines: string[], tailAt: number) {
    const key = lines.join('|') + tailAt;
    if (!this.w.bubbles.has(key)) this.w.bubbles.set(key, cv(A.bubble(lines, tailAt)));
    return this.w.bubbles.get(key)!;
  }
  ellipse(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
    for (let y = -Math.ceil(ry); y <= ry; y++) {
      const hw = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
      g.fillRect(Math.round(cx) - hw, Math.round(cy) + y, hw * 2 + 1, 1);
    }
  }
  drawSpot() {
    const sp = this.spot;
    if (!sp) return;
    const age = this.t - sp.at;
    if (age > sp.life) {
      this.spot = null;
      return;
    }
    const a = 0.6 * Math.max(0, Math.min(1, age / 0.18, (sp.life - age) / 0.4));
    const g = this.dctx,
      d = this.dark,
      b = sp.b,
      G = this.city.GROUND;
    const cx = b.x + b.w / 2 - this.vx,
      cy = (b.y + G) / 2 - this.vy,
      rx = b.w / 2 + 12,
      ry = (G - b.y) / 2 + 14;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, d.width, d.height);
    g.fillStyle = '#0a0712';
    g.globalAlpha = a;
    g.fillRect(0, 0, d.width, d.height);
    g.globalCompositeOperation = 'destination-out';
    g.globalAlpha = 0.5;
    this.ellipse(g, cx, cy, rx + 7, ry + 7);
    g.globalAlpha = 1;
    this.ellipse(g, cx, cy, rx, ry);
    g.globalCompositeOperation = 'source-over';
    const c = this.target(),
      k = this.mode === 'snap' ? 1 : this.ds;
    c.drawImage(d, 0, 0, this.vw * k, this.vh * k);
  }
  // One fill colour per pass: switching fillStyle for every coin costs more than the coins.
  drawParts() {
    if (!this.parts.length) return;
    const c = this.target(),
      k = this.mode === 'snap' ? 1 : this.ds,
      ox = this.vx,
      oy = this.vy;
    const rect = (p: Part, w: number, h: number) =>
      c.fillRect(Math.round((p.x - ox) * k), Math.round((p.y - oy) * k), w * k, h * k);
    const pass = (col: string, keep: (p: Part) => boolean, w: (p: Part) => number, h: number) => {
      c.fillStyle = col;
      for (const p of this.parts) if (keep(p)) rect(p, w(p), h);
    };
    const isCoin = (p: Part) => p.kind === 'coin',
      spin = (p: Part) => (Math.floor(p.age * 12) % 3 === 1 ? 1 : 2),
      one = () => 1;
    pass(R.gold[2], isCoin, spin, 2);
    pass(R.gold[3], isCoin, one, 1);
    pass('#fffbe8', (p) => p.kind === 'spark' && p.age < 0.2, one, 1);
    pass('#ffd36a', (p) => p.kind === 'spark' && p.age >= 0.2, one, 1);
  }
  drawFlashes() {
    for (const f of this.flashes) {
      const age = this.t - f.at,
        b = this.building(f.id);
      if (!b || Math.floor(age * 9) % 2 === 1) continue;
      this.blit(this.w.outline[f.id], b.x - 2, b.y - 2, Math.max(0.25, 1 - age / f.life));
    }
  }
  drawBills() {
    if (!this.bills.length) return;
    const c = this.target(),
      k = this.mode === 'snap' ? 1 : this.ds,
      ox = this.vx,
      oy = this.vy;
    const flutter = (b: Bill) => Math.floor(b.age * 10) % 2;
    const rect = (b: Bill, dy: number, w: number, h: number) =>
      c.fillRect(Math.round((b.x - ox) * k), Math.round((b.y + dy - oy) * k), w * k, h * k);
    c.fillStyle = BILL_BODY;
    for (const b of this.bills) rect(b, 0, flutter(b) ? 2 : 3, 2);
    c.fillStyle = BILL_EDGE;
    for (const b of this.bills) rect(b, 1, flutter(b) ? 2 : 3, 1);
  }
  drawCheers() {
    for (const ch of this.cheers) {
      const hop = Math.round(Math.abs(Math.sin((this.t - ch.at) * 9)) * 2),
        x = ch.w.x,
        y = ch.w.y - 33 - hop;
      this.px(x, y, 1, 4, GOLD);
      this.px(x, y + 5, 1, 1, GOLD);
    }
  }
  drawPopups() {
    for (const p of this.popups) {
      const age = this.t - p.at;
      if (age > p.life - 0.3 && Math.floor(age * 16) % 2 === 1) continue;
      const rise = 10 * (1 - Math.pow(1 - Math.min(1, age / 0.5), 3));
      const x = Math.max(this.vx + 2, Math.min(this.vx + this.vw - p.img.width - 2, p.x));
      this.blit(p.img, x, p.y - rise);
    }
  }

  draw() {
    const sx = this.shakeOffset();
    this.vx += sx;
    this.drawWorld();
    this.vx -= sx;
  }
  drawWorld() {
    const w = this.w,
      c = this.city,
      ctx = this.ctx,
      b = this.bctx,
      snap = this.mode === 'snap';
    ctx.imageSmoothingEnabled = false;
    b.imageSmoothingEnabled = false;
    const k = snap ? 1 : this.ds,
      target = this.target();
    if (this.under > 0) {
      target.save();
      target.beginPath();
      target.rect(0, 0, this.vw * k, this.vh * k);
      target.clip();
    }
    this.drawBackLayer();
    this.layer(w.bg);
    this.drawLights(c.lights.front, this.tint.night);
    const t = this.t,
      B = Object.fromEntries(c.buildings.map((x) => [x.id, x])) as Record<BuildingId, Building>;
    const ov = (id: BuildingId, k: string) => w.overlays[id] && w.overlays[id][k];
    const at = (id: BuildingId, img: HTMLCanvasElement) => this.blit(img, B[id].x - 1, B[id].y - 1);
    const hall = B.auction,
      phase = Math.floor(t * 7) % 3;
    hall.fx.bulbs.forEach(([bx, by]: [number, number], k: number) => {
      if (k % 3 === phase) this.px(hall.x - 1 + bx, hall.y - 1 + by, 1, 1, '#fff4c8');
    });
    hall.fx.bladeBulbs.forEach(([bx, by]: [number, number], k: number) => {
      if ((k >> 1) % 3 === phase) this.px(hall.x - 1 + bx, hall.y - 1 + by, 1, 1, '#ffe08a');
    });
    if (this.on('blade')) at('auction', ov('auction', 'blade'));
    if (this.on('cards')) at('casino', ov('casino', 'cards'));
    if (this.on('hours')) at('casino', ov('casino', 'hours'));
    if (this.on('hours') && this.on('hoursR')) at('casino', ov('casino', 'hoursDead'));
    if (Math.floor(t * 1.5) % 2 === 0) at('casino', ov('casino', 'dice'));
    else at('casino', ov('casino', 'bj'));
    if (this.on('open')) at('bank', ov('bank', 'open'));
    LOANS.forEach((th, k) => {
      if (this.turnover < th) return;
      const since = this.loanAt[k] < 0 ? 9 : t - this.loanAt[k];
      if (since < 0.7 && [0, 1, 0, 0, 1, 1, 0, 1][Math.floor(since * 11) % 8] === 0) return;
      at('bank', w.loans[k]);
    });
    const tv = B.room.fx.tv;
    if (tv) {
      const cols = ['#5f7fb8', '#8fb0d8', '#46649a', '#a9c4ea'];
      this.px(
        B.room.x - 1 + tv.x,
        B.room.y - 1 + tv.y,
        tv.w,
        tv.h,
        cols[Math.floor(t * 4 + Math.sin(t * 13)) & 3],
      );
    }
    const st = B.storage,
      lampOn = Math.sin(t * 2.3) + Math.sin(t * 17) > -0.9;
    this.px(st.x - 1 + st.fx.lamp.x, st.y - 1 + st.fx.lamp.y, 3, 1, lampOn ? '#fff0c0' : '#5a5040');
    const pawn = B.pawn;
    if (this.turnover >= PAWN_AT) {
      at('pawn', w.pawn.open);
      const since = this.pawnOpenAt < 0 ? 9 : t - this.pawnOpenAt;
      if (since < 0.9) {
        const fall = since * since * 140;
        this.blit(w.pawn.boards, pawn.x - 1, pawn.y - 1 + 46 + fall);
      }
      const neonOk = since > 1.3 || [0, 1, 0, 1, 1][Math.floor((since - 0.9) * 12) % 5] === 1;
      if (since > 0.9 && neonOk) at('pawn', w.pawn.neon);
    } else at('pawn', w.pawn.boarded);
    for (const p of this.pigeons) this.drawPigeon(p);
    const chat = CHAT[this.talk.i],
      tx = CORE_X + 4,
      ty = c.GROUND + 9,
      talk = talkPhase(this.talk.since);
    if (!this.opts.demo) {
      const flap = Math.floor(t * 3) % 2;
      this.blit(
        w.frames['oldman'].r[talk.side === 0 && talk.show ? flap : 0],
        tx,
        ty - A.PERSON_LIFT,
      );
      this.blit(
        w.frames['lady'].l[talk.side === 1 && talk.show ? flap : 0],
        tx + 15,
        ty - A.PERSON_LIFT,
      );
    }
    const walkers = this.walkers.slice().sort((a, b2) => a.y - b2.y);
    for (const wk of walkers) this.drawWalker(wk);
    this.blit(w.fg, 0, 0);
    const laneY = [c.GROUND + 29, c.GROUND + 41];
    for (const lane of [0, 1]) {
      if (lane === 1)
        for (const p of this.puffs) {
          const k = p.age / p.life;
          this.disc(p.x, p.y, 1.5 + k * 4.5, '#ddd4e6', 0.34 * (1 - k));
        }
      for (const car of this.cars) {
        if (car.lane !== lane || car.wait > 0) continue;
        const set = this.w.cars[car.k][car.d > 0 ? 'r' : 'l'],
          fr = Math.floor(car.dist / 2) % 4,
          img = set[fr];
        const y = laneY[lane] - img.height + 1;
        const beam = car.d > 0 ? w.beam.r : w.beam.l;
        this.blit(
          beam,
          car.d > 0 ? car.x + img.width - 2 : car.x - beam.width + 2,
          y + 6,
          0.2 + 0.3 * this.tint.night,
        );
        this.blit(img, car.x, y);
      }
    }
    this.drawNight();
    this.drawActBubbles();
    if (!this.opts.demo && talk.side >= 0) {
      const head = tx + 10 + talk.side * 15;
      if (talk.show) {
        const bx = CORE_X + 1,
          img = this.bubble(chat[talk.side], head - bx - 1);
        this.blit(img, bx, ty - 26 - img.height + 1);
      } else this.px(head - 1, ty - 30, 2, 2, R.white[3]);
    }
    if (this.hover) this.blit(w.outline[this.hover.id], this.hover.x - 2, this.hover.y - 2);
    if (this.boardHover) {
      const r = boardRect(c.billboard);
      this.blit(w.boardOutline, r.x - 1, r.y - 1);
    }
    this.drawHud();
    this.drawFlashes();
    this.drawBills();
    this.drawCheers();
    this.drawSpot();
    this.drawParts();
    this.drawPopups();
    if (this.under > 0) {
      target.restore();
      this.sub?.draw(target, k, this.vx, this.vh, this.vw, this.t);
    }
    if (snap) ctx.drawImage(this.buf, 0, 0, this.vw * this.ds, (this.vh + this.under) * this.ds);
  }
}

export type { SceneOptions, StreetEventFx, LevelUpFx };
export { Scene, build, LOANS, PAWN_AT };
