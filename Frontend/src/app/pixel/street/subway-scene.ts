import { pickLook } from './crowd';
import {
  CAR_W,
  DOOR_STAGES,
  DOOR_Y,
  TUBE_W,
  bandArt,
  doorLocalX,
  lightArt,
  posterArt,
  trainArt,
} from './subway-art';
import {
  PARKED,
  SIGN_AT,
  TUBES,
  WALK_SPEED,
  WALL_TOP,
  bandLayout,
  carRows,
  doorXs,
  feetRow,
  idleGap,
  idleMove,
  nextStart,
  pickRun,
  pickSpot,
  pointAt,
  posterAt,
  runLength,
  shuffleTarget,
  stairs,
  trainAt,
  trainTop,
  tubeOn,
  tubeX,
  waitingCount,
} from './subway';
import type { BandLayout, Pt, Run, Stair, TrainState } from './subway';

interface Dir {
  r: HTMLCanvasElement[];
  l: HTMLCanvasElement[];
}
interface Pose {
  idle: Dir;
  gest: Dir;
}
interface Folk {
  look: string;
  x: number;
  y: number;
  face: 1 | -1;
  path: Pt[] | null;
  dist: number;
  then: 'wait' | 'gone' | 'board';
  rise: boolean;
  out: number;
  alpha: number;
  next: number;
  watchUntil: number;
  dead: boolean;
}

const BOARD_FADE = 0.5;

const byY = (a: Folk, b: Folk): number => a.y - b.y;

class Subway {
  private rows = 0;
  private layout: BandLayout = bandLayout(0);
  private art: ReturnType<typeof bandArt> | null = null;
  private train: ReturnType<typeof trainArt> | null = null;
  private readonly lights = lightArt();
  private readonly posters = posterArt();
  private run: Run | null;
  private nextAt: number;
  private boarded = false;
  private folk: Folk[] = [];
  private want = 0;
  private nextFolk = 0;
  private readonly pos: TrainState = { x: 0, doors: 0, stage: 'pass' };
  private c!: CanvasRenderingContext2D;
  private k = 1;
  private vx = 0;
  private vh = 0;

  constructor(
    private readonly world: number,
    private readonly frames: Record<string, Dir>,
    private readonly poses: Record<string, Pose>,
    private readonly looks: readonly string[],
    private readonly calm: boolean,
  ) {
    this.run = calm ? PARKED : null;
    this.nextAt = calm ? Infinity : nextStart(-28, Math.random());
  }

  setRows(rows: number): void {
    if (rows === this.rows) return;
    this.rows = rows;
    this.layout = bandLayout(rows);
    this.art = rows > 0 ? bandArt(this.layout, this.world) : null;
    this.train = this.layout.station > 0 ? trainArt(carRows(this.layout.station)) : null;
    this.folk = [];
    this.want = waitingCount(Math.random());
    if (this.layout.station === 0) return;
    for (let i = 0; i < this.want; i++) this.folk.push(this.waiter(0));
  }

  private look(): string {
    return pickLook(
      this.looks,
      this.folk.map((f) => f.look),
      Math.random(),
    );
  }

  private make(x: number, y: number, then: Folk['then'], path: Pt[] | null, t: number): Folk {
    return {
      look: this.look(),
      x,
      y,
      face: Math.random() < 0.5 ? 1 : -1,
      path,
      dist: 0,
      then,
      rise: false,
      out: -1,
      alpha: 1,
      next: t + idleGap(Math.random()),
      watchUntil: 0,
      dead: false,
    };
  }

  private waiter(t: number): Folk {
    const x = pickSpot(
      this.folk.map((f) => f.x),
      Math.random,
      this.world,
    );
    return this.make(x, feetRow(this.layout), 'wait', null, t);
  }

  step(t: number, dt: number): void {
    if (this.calm || this.layout.station === 0) return;
    if (!this.run && t >= this.nextAt) {
      this.run = pickRun(t, Math.random(), Math.random());
      this.boarded = false;
      this.nextAt = nextStart(t, Math.random());
    }
    if (this.run) {
      if (t >= this.run.t0 + runLength(this.run.kind)) {
        this.run = null;
        this.want = waitingCount(Math.random());
      } else this.watchTrain(t);
    }
    let left = false;
    for (const f of this.folk) {
      this.move(f, t, dt);
      if (f.dead) left = true;
    }
    if (left) this.folk = this.folk.filter((f) => !f.dead);
    if (t >= this.nextFolk) {
      this.nextFolk = t + 2 + Math.random() * 3;
      this.balance(t);
    }
  }

  private trainNow(t: number): TrainState | null {
    return this.run ? trainAt(this.run, t, this.world, this.pos) : null;
  }

  private watchTrain(t: number): void {
    const st = this.trainNow(t);
    if (!st || st.stage !== 'dwell' || st.doors < 0.3 || this.boarded) return;
    this.boarded = true;
    const feet = feetRow(this.layout),
      doors = doorXs(st.x),
      waiting = this.folk.filter((f) => f.then === 'wait' && !f.path);
    const boarding = Math.min(waiting.length, 1 + Math.floor(Math.random() * 3));
    for (let i = 0; i < boarding; i++) {
      const f = waiting.splice(Math.floor(Math.random() * waiting.length), 1)[0],
        door = doors.reduce((a, b) => (Math.abs(b - f.x) < Math.abs(a - f.x) ? b : a));
      f.then = 'board';
      f.path = [
        { x: f.x, y: f.y },
        { x: door, y: feet },
        { x: door, y: feet - 4 },
      ];
      f.dist = 0;
    }
    const leaving = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < leaving; i++) {
      const door = doors[Math.floor(Math.random() * doors.length)],
        f = this.make(door, feet - 4, 'gone', null, t);
      f.path = [{ x: door, y: feet - 4 }, { x: door, y: feet }, ...this.exit(door).up];
      f.rise = true;
      this.folk.push(f);
    }
  }

  private exit(x: number): Stair {
    return stairs(this.layout, this.world).reduce((a, b) =>
      Math.abs(b.down[b.down.length - 1].x - x) < Math.abs(a.down[a.down.length - 1].x - x) ? b : a,
    );
  }

  private balance(t: number): void {
    const feet = feetRow(this.layout),
      sts = stairs(this.layout, this.world),
      coming = this.folk.filter((f) => f.then === 'wait');
    if (coming.length < this.want) {
      const from = sts[Math.floor(Math.random() * sts.length)],
        x = pickSpot(
          coming.map((f) => f.x),
          Math.random,
          this.world,
        ),
        top = from.down[0],
        f = this.make(top.x, top.y, 'wait', null, t);
      f.path = [...from.down, { x, y: feet }];
      f.rise = true;
      this.folk.push(f);
      return;
    }
    const idle = coming.filter((f) => !f.path);
    if (coming.length <= this.want || idle.length === 0) return;
    const f = idle[Math.floor(Math.random() * idle.length)];
    f.then = 'gone';
    f.path = [{ x: f.x, y: f.y }, ...this.exit(f.x).up];
    f.dist = 0;
  }

  private move(f: Folk, t: number, dt: number): void {
    if (f.path) {
      f.dist += WALK_SPEED * dt;
      const p = pointAt(f.path, f.dist);
      f.x = p.x;
      f.y = p.y;
      f.face = p.face;
      f.alpha = f.rise ? Math.min(1, f.dist / 6) : 1;
      if (!p.done) return;
      f.path = null;
      f.rise = false;
      f.alpha = 1;
      if (f.then === 'gone') f.dead = true;
      else if (f.then === 'board') f.out = BOARD_FADE;
      else f.next = t + idleGap(Math.random());
      return;
    }
    if (f.out >= 0) {
      f.out -= dt;
      f.alpha = Math.max(0, f.out / BOARD_FADE);
      if (f.out <= 0) f.dead = true;
      return;
    }
    if (t < f.next) return;
    f.next = t + idleGap(Math.random());
    const move = idleMove(Math.random());
    if (move === 'turn') f.face = f.face > 0 ? -1 : 1;
    else if (move === 'watch') f.watchUntil = t + 2;
    else {
      const to = shuffleTarget(f.x, Math.random(), Math.random(), this.world);
      if (to === null) return;
      f.path = [
        { x: f.x, y: f.y },
        { x: to, y: f.y },
      ];
      f.dist = 0;
    }
  }

  draw(
    c: CanvasRenderingContext2D,
    k: number,
    vx: number,
    vh: number,
    vw: number,
    t: number,
  ): void {
    const art = this.art;
    if (!art) return;
    const l = this.layout,
      at = this.calm ? 0 : t;
    this.c = c;
    this.k = k;
    this.vx = vx;
    this.vh = vh;
    c.save();
    c.beginPath();
    c.rect(0, vh * k, vw * k, this.rows * k);
    c.clip();
    this.put(art.back, 0, 0);
    if (l.station > 0) {
      for (let i = 0; i < TUBES; i++) {
        const x = tubeX(i),
          on = this.calm || tubeOn(at, i);
        this.put(on ? this.lights.on : this.lights.off, x, l.cut + 1);
        if (on) this.shade(x - 3, l.cut + 2, TUBE_W + 6, 7, '#fff4c8', 0.05);
        else this.shade(x - 6, l.cut + 2, TUBE_W + 12, 8, '#000000', 0.28);
      }
      const poster = this.posters[this.calm ? 0 : posterAt(at)];
      this.put(poster, this.world / 2 + SIGN_AT.poster - poster.width / 2, l.cut + WALL_TOP);
      this.drawTrain(at);
      this.put(art.front, 0, 0);
      this.put(art.stairs, 0, 0);
      this.folk.sort(byY);
      for (const f of this.folk) this.drawFolk(f, at);
    }
    c.restore();
  }

  private put(img: HTMLCanvasElement, x: number, y: number, alpha = 1): void {
    const c = this.c;
    if (alpha < 1) c.globalAlpha = alpha;
    c.drawImage(
      img,
      Math.round((x - this.vx) * this.k),
      Math.round((this.vh + y) * this.k),
      img.width * this.k,
      img.height * this.k,
    );
    if (alpha < 1) c.globalAlpha = 1;
  }

  private shade(x: number, y: number, w: number, h: number, col: string, alpha: number): void {
    const c = this.c,
      k = this.k;
    c.globalAlpha = alpha;
    c.fillStyle = col;
    c.fillRect(Math.round((x - this.vx) * k), Math.round((this.vh + y) * k), w * k, h * k);
    c.globalAlpha = 1;
  }

  private drawTrain(t: number): void {
    const st = this.trainNow(t),
      train = this.train;
    if (!st || !train) return;
    const top = trainTop(this.layout),
      stage = Math.min(DOOR_STAGES, Math.ceil(st.doors * DOOR_STAGES - 1e-6));
    for (let i = 0; i < 2; i++) {
      const x = Math.round(st.x) - CAR_W + i * CAR_W;
      this.put(train.car, x, top);
      if (stage < 1) continue;
      for (const d of [0, 1])
        this.put(train.doors[stage - 1], x + doorLocalX(stage, d), top + DOOR_Y);
    }
  }

  private drawFolk(f: Folk, t: number): void {
    const side = f.face > 0 ? 'r' : 'l';
    let img: HTMLCanvasElement;
    if (f.path) img = this.frames[f.look][side][Math.floor(f.dist / 2.6) % 4];
    else if (t < f.watchUntil) img = this.poses[f.look].gest[side][1];
    else img = this.poses[f.look].idle[side][0];
    this.put(img, f.x - img.width / 2, f.y + 2 - img.height, f.alpha);
  }
}

export { Subway };
