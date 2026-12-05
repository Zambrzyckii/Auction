import {
  APPROACH,
  DEPART,
  GAP_MAX,
  GAP_MIN,
  HOLD,
  MIN_BAND_ROWS,
  MIN_CUT,
  MIN_STATION_ROWS,
  PARKED,
  PASS,
  POSTERS,
  SIGN_AT,
  SIGN_KEEP,
  SPOT_RANGE,
  STATION_ROWS,
  TUBES,
  WALL_TOP,
  bandLayout,
  bandRows,
  doorAmount,
  doorXs,
  feetRow,
  flightFeet,
  flights,
  idleGap,
  idleMove,
  nextStart,
  pathLength,
  pickRun,
  pickSpot,
  pointAt,
  posterAt,
  runLength,
  trainAt,
  tubeOn,
  underRows,
  waitingCount,
} from './subway';
import { streetFit } from './street-fit';

describe('band rows', () => {
  it('counts whole art rows of the space left under the street', () => {
    expect(bandRows(149, 4)).toBe(37);
    expect(bandRows(212, 3)).toBe(70);
    expect(bandRows(332, 4)).toBe(83);
    expect(bandRows(492, 2)).toBe(246);
    expect(bandRows(3.9, 4)).toBe(0);
    expect(bandRows(0, 4)).toBe(0);
    expect(bandRows(-30, 4)).toBe(0);
  });

  it('returns no rows when the input is off', () => {
    expect(underRows(false, 332, 4)).toBe(0);
    expect(underRows(true, 332, 4)).toBe(83);
  });

  it('leaves the street fit alone, because the band only reads what the fit leaves', () => {
    const fit = streetFit({
      viewportWidth: 1906,
      heightBudget: 869,
      dpr: 1,
      rows: 180,
      worldCols: 640,
    });
    expect(fit).toEqual({ scale: 4, skyRows: 0 });
    const left = 869 - (180 - fit.skyRows) * 4;
    expect(underRows(true, left, 4)).toBe(37);
  });
});

describe('band layout', () => {
  it('shows nothing at 0 rows and only the cut below the minimum', () => {
    expect(bandLayout(0)).toEqual({ rows: 0, cut: 0, station: 0 });
    expect(bandLayout(MIN_BAND_ROWS - 1)).toEqual({
      rows: MIN_BAND_ROWS - 1,
      cut: MIN_BAND_ROWS - 1,
      station: 0,
    });
  });

  it('shows the smallest station with a thin cut at exactly the minimum', () => {
    expect(MIN_BAND_ROWS).toBe(MIN_STATION_ROWS + MIN_CUT);
    expect(bandLayout(MIN_BAND_ROWS)).toEqual({
      rows: MIN_BAND_ROWS,
      cut: MIN_CUT,
      station: MIN_STATION_ROWS,
    });
  });

  it('gives the rows above the natural height to the cut and keeps the station on the bottom', () => {
    const l = bandLayout(83);
    expect(l.station).toBe(STATION_ROWS);
    expect(l.cut).toBe(83 - STATION_ROWS);
    expect(l.cut + l.station).toBe(83);
    expect(bandLayout(37)).toEqual({ rows: 37, cut: MIN_CUT, station: 37 - MIN_CUT });
  });

  it('puts the feet row inside the platform and builds stairs only with a station', () => {
    expect(flights(bandLayout(20), 640)).toEqual([]);
    const l = bandLayout(83),
      [a, b] = flights(l, 640);
    expect(feetRow(l)).toBe(79);
    expect(a.y0).toBe(feetRow(l) - 30);
    expect(flightFeet(a, a.xa)).toBe(a.y0);
    expect(flightFeet(a, a.xb)).toBe(feetRow(l));
    expect(flightFeet(b, b.xb)).toBe(feetRow(l));
    expect(a.xb).toBeGreaterThan(a.xa);
    expect(b.xb).toBeLessThan(b.xa);
  });
});

describe('train schedule', () => {
  it('draws the gap between runs from 40 to 90 s', () => {
    expect(nextStart(100, 0)).toBe(100 + GAP_MIN);
    expect(nextStart(100, 1)).toBe(100 + GAP_MAX);
    expect(GAP_MIN).toBeGreaterThan(Math.max(runLength('stop'), runLength('pass')));
  });

  it('never overlaps two trains, because the gap is longer than any run', () => {
    let t = -28;
    for (const roll of [0, 0.3, 0.7, 1, 0.5]) {
      const next = nextStart(t, roll);
      expect(next - t).toBeGreaterThanOrEqual(runLength('stop'));
      t = next;
    }
  });

  it('picks a pass through for a fifth of the rolls and a direction', () => {
    expect(pickRun(5, 0.1, 0.2)).toEqual({ kind: 'pass', dir: 1, t0: 5 });
    expect(pickRun(5, 0.5, 0.8)).toEqual({ kind: 'stop', dir: -1, t0: 5 });
  });

  it('rolls in, holds with the doors open, and rolls out', () => {
    const run = pickRun(0, 0.9, 0.1);
    expect(trainAt(run, -1, 640)).toBeNull();
    expect(trainAt(run, runLength('stop'), 640)).toBeNull();
    const start = trainAt(run, 0, 640)!;
    expect(start.stage).toBe('approach');
    expect(start.x).toBeLessThan(-70);
    const mid = trainAt(run, APPROACH + HOLD / 2, 640)!;
    expect(mid).toEqual({ x: 320, doors: 1, stage: 'dwell' });
    const early = trainAt(run, APPROACH + 0.5, 640)!;
    expect(early.doors).toBe(0);
    const late = trainAt(run, APPROACH + HOLD - 0.5, 640)!;
    expect(late.doors).toBe(0);
    const out = trainAt(run, APPROACH + HOLD + DEPART - 0.01, 640)!;
    expect(out.stage).toBe('depart');
    expect(out.x).toBeGreaterThan(640 + 70);
  });

  it('keeps the doors shut while the train moves and opens them only in the dwell', () => {
    const run = pickRun(0, 0.9, 0.1);
    for (let u = 0; u < runLength('stop'); u += 0.25) {
      const s = trainAt(run, u, 640)!;
      if (s.stage !== 'dwell') expect(s.doors).toBe(0);
    }
    expect(doorAmount(0)).toBe(0);
    expect(doorAmount(1.5)).toBeCloseTo(0.5);
    expect(doorAmount(HOLD / 2)).toBe(1);
  });

  it('mirrors a train that comes from the right', () => {
    const left = trainAt(pickRun(0, 0.9, 0.1), 3, 640)!,
      right = trainAt(pickRun(0, 0.9, 0.9), 3, 640)!;
    expect(right.x).toBeCloseTo(640 - left.x);
  });

  it('passes through without a stop, with the doors shut', () => {
    const run = pickRun(0, 0.1, 0.1);
    expect(runLength('pass')).toBe(PASS);
    let last = -Infinity;
    for (let u = 0; u < PASS; u += 0.25) {
      const s = trainAt(run, u, 640)!;
      expect(s.stage).toBe('pass');
      expect(s.doors).toBe(0);
      expect(s.x).toBeGreaterThan(last);
      last = s.x;
    }
    expect(trainAt(run, PASS, 640)).toBeNull();
  });

  it('parks the train with the doors open for the still frame', () => {
    expect(trainAt(PARKED, 0, 640)).toEqual({ x: 320, doors: 1, stage: 'dwell' });
  });

  it('puts four doors around the train centre', () => {
    expect(doorXs(320)).toEqual([262, 306, 334, 378]);
  });
});

describe('station life', () => {
  it('flickers each tube now and then and keeps most of them lit', () => {
    for (let i = 0; i < TUBES; i++) {
      let off = 0,
        total = 0;
      for (let t = 0; t < 600; t += 0.05) {
        total++;
        if (!tubeOn(t, i)) off++;
      }
      expect(off).toBeGreaterThan(0);
      expect(off / total).toBeLessThan(0.06);
    }
  });

  it('rotates the poster through every line', () => {
    const seen = new Set<number>();
    for (let t = 0; t < 60; t += 1) seen.add(posterAt(t));
    expect([...seen].sort()).toEqual(POSTERS.map((_, i) => i));
    expect(posterAt(0)).toBe(0);
  });

  it('waits with two to five people', () => {
    expect([0, 0.3, 0.6, 0.99, 1].map(waitingCount)).toEqual([2, 3, 4, 5, 5]);
  });

  it('picks idle moves and gaps in range', () => {
    expect([0.1, 0.5, 0.9].map(idleMove)).toEqual(['turn', 'shuffle', 'watch']);
    expect(idleGap(0)).toBe(3);
    expect(idleGap(1)).toBe(8);
  });

  it('keeps waiting spots apart where the platform allows', () => {
    const rolls = [0.5, 0.52, 0.9];
    let i = 0;
    const x = pickSpot([250], () => rolls[i++ % rolls.length], 640);
    expect(Math.abs(x - 250)).toBeGreaterThanOrEqual(20);
  });

  it('keeps every sign zone wider than its plate and clear of the stairs', () => {
    const half = { gap: (51 + 8) / 2, name: (32 + 8) / 2, poster: (73 + 8) / 2 };
    for (const k of ['gap', 'name', 'poster'] as const)
      expect(SIGN_KEEP[k]).toBeGreaterThanOrEqual(half[k] + 6);
    for (const rows of [37, 60, 83]) {
      const l = bandLayout(rows),
        [left, right] = flights(l, 640),
        bottom = l.cut + WALL_TOP + 10,
        rail = (f: typeof left, x: number) => f.y0 + Math.abs(x - f.xa) / 2 + 2 - 14;
      expect(rail(left, 320 + SIGN_AT.gap - half.gap), `gap ${rows}`).toBeGreaterThan(bottom);
      expect(rail(right, 320 + SIGN_AT.poster + half.poster), `poster ${rows}`).toBeGreaterThan(
        bottom,
      );
    }
  });

  it('keeps waiting spots off every sign and inside the platform range', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const x = pickSpot([], rand, 640) - 320;
      expect(Math.abs(x)).toBeLessThanOrEqual(SPOT_RANGE);
      for (const k of ['gap', 'name', 'poster'] as const)
        expect(Math.abs(x - SIGN_AT[k])).toBeGreaterThanOrEqual(SIGN_KEEP[k]);
    }
  });

  it('seats five people apart when the signs leave room', () => {
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const taken: number[] = [];
    for (let i = 0; i < 5; i++) taken.push(pickSpot(taken, rand, 640));
    taken.sort((a, b) => a - b);
    for (let i = 1; i < taken.length; i++)
      expect(taken[i] - taken[i - 1]).toBeGreaterThanOrEqual(15);
  });

  it('walks a path by length', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 40 },
    ];
    expect(pathLength(path)).toBe(70);
    expect(pointAt(path, 15)).toEqual({ x: 15, y: 0, face: 1, done: false });
    expect(pointAt(path, 50)).toMatchObject({ x: 30, y: 20, done: false });
    expect(pointAt(path, 90)).toMatchObject({ x: 30, y: 40, done: true });
    expect(
      pointAt(
        [
          { x: 9, y: 0 },
          { x: 0, y: 0 },
        ],
        3,
      ).face,
    ).toBe(-1);
  });
});
