import {
  APPROACH,
  CAR_LIFT,
  CAR_MIN_ROWS,
  CAR_ROWS,
  CEILING,
  DEPART,
  DOOR_MOVE,
  DOOR_START,
  FLIGHT_MAX,
  GAP_MAX,
  GAP_MIN,
  HOLD,
  MIN_BAND_ROWS,
  MIN_CUT,
  MIN_STATION_ROWS,
  PARKED,
  PASS,
  PLATFORM,
  POSTERS,
  SIGN_AT,
  SIGN_KEEP,
  SPOT_GAP,
  SPOT_RANGE,
  STATION_ROWS,
  TUBES,
  WALK_SPEED,
  WALL_TOP,
  bandLayout,
  bandRows,
  carRows,
  doorAmount,
  doorXs,
  feetRow,
  flightFeet,
  idleGap,
  idleMove,
  nextStart,
  pathLength,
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
  underSign,
  underRows,
  waitingCount,
} from './subway';
import { streetFit } from './street-fit';
import { SIGN_FITS, SUBWAY_PLATE } from './signs';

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
    expect(stairs(bandLayout(20), 640)).toEqual([]);
    expect(feetRow(bandLayout(83))).toBe(79);
  });

  it('fits the train under the ceiling with the platform hiding its foot', () => {
    for (const rows of [MIN_BAND_ROWS, 37, 60, 83]) {
      const l = bandLayout(rows);
      expect(trainTop(l) - l.cut).toBeGreaterThanOrEqual(CEILING);
      expect(trainTop(l) + carRows(l.station)).toBe(l.rows - CAR_LIFT);
      expect(trainTop(l) + carRows(l.station)).toBeGreaterThan(l.rows - PLATFORM);
    }
    expect(MIN_STATION_ROWS).toBe(CAR_MIN_ROWS + CAR_LIFT + CEILING);
    expect(carRows(MIN_STATION_ROWS)).toBe(CAR_MIN_ROWS);
  });

  it('grows the car with the station up to one and a third person heights', () => {
    const person = 27;
    expect(carRows(STATION_ROWS)).toBe(CAR_ROWS);
    expect(CAR_ROWS / person).toBeGreaterThanOrEqual(1.3);
    expect(CAR_ROWS / person).toBeLessThanOrEqual(1.5);
    expect(carRows(33)).toBeLessThan(CAR_ROWS);
    expect(carRows(33)).toBeGreaterThanOrEqual(person);
  });
});

describe('stairs', () => {
  const heights = [MIN_BAND_ROWS, 55, 70, 83, 100, 160, 246];

  it('reaches the street at every band height and lands on the platform', () => {
    for (const rows of heights) {
      const l = bandLayout(rows);
      for (const st of stairs(l, 640)) {
        expect(st.legs[0].y0, `top ${rows}`).toBe(0);
        const last = st.legs[st.legs.length - 1];
        expect(last.y0 + last.rise, `foot ${rows}`).toBe(feetRow(l));
        expect(st.down[0].y).toBe(0);
        expect(st.down[st.down.length - 1].y).toBe(feetRow(l));
        expect(st.up[0]).toEqual(st.down[st.down.length - 1]);
      }
    }
  });

  it('chains the flights through landings and caps every rise', () => {
    for (const rows of heights)
      for (const st of stairs(bandLayout(rows), 640))
        st.legs.forEach((f, i) => {
          expect(f.rise).toBeLessThanOrEqual(FLIGHT_MAX);
          expect(f.rise).toBeGreaterThan(0);
          expect(flightFeet(f, f.xa)).toBe(f.y0);
          expect(flightFeet(f, f.xb)).toBe(f.y0 + f.rise);
          if (i === 0) return;
          const prev = st.legs[i - 1];
          expect(f.xa).toBe(prev.xb);
          expect(f.y0).toBe(prev.y0 + prev.rise);
          expect(Math.sign(f.xb - f.xa)).toBe(-Math.sign(prev.xb - prev.xa));
        });
  });

  it('mirrors the two stairs around the middle', () => {
    const [a, b] = stairs(bandLayout(83), 640);
    expect(a.down.map((p) => 640 - p.x)).toEqual(b.down.map((p) => p.x));
    expect(a.down[0].x).toBeLessThan(320);
  });

  it('keeps every flight clear of the sign plates', () => {
    const plateHalf = (sign: string) => {
      const fit = SIGN_FITS.find((f) => f.sign === sign)!;
      return (fit.innerW + 2 * SUBWAY_PLATE.rim) / 2;
    };
    const plates = [
      { at: SIGN_AT.gap, half: plateHalf('subway gap') },
      { at: SIGN_AT.poster, half: plateHalf('subway poster') },
    ];
    for (const rows of heights)
      for (const st of stairs(bandLayout(rows), 640))
        for (const f of st.legs)
          for (const p of plates) {
            const lo = Math.min(f.xa, f.xb) - 320,
              hi = Math.max(f.xa, f.xb) - 320;
            expect(lo > p.at + p.half + 2 || hi < p.at - p.half - 2, `${rows} ${p.at}`).toBe(true);
          }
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
    expect(doorXs(320)).toEqual([260, 308, 332, 380]);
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

  it('skips a roll that lands on a taken spot and takes the next free one', () => {
    const offsets = [38, -40];
    let i = 0;
    const x = pickSpot([320 + 36], () => (offsets[i++ % 2] + SPOT_RANGE) / (2 * SPOT_RANGE), 640);
    expect(x - 320).toBeCloseTo(-40);
  });

  it('keeps every sign zone wider than its plate', () => {
    const kinds = { gap: 'subway gap', name: 'subway name', poster: 'subway poster' } as const;
    for (const k of ['gap', 'name', 'poster'] as const) {
      const fit = SIGN_FITS.find((f) => f.sign === kinds[k])!;
      expect(SIGN_KEEP[k]).toBeGreaterThanOrEqual((fit.innerW + 2 * SUBWAY_PLATE.rim) / 2 + 6);
    }
  });

  it('keeps waiting spots off every sign and inside the platform range', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const x = pickSpot([], rand, 640) - 320;
      expect(Math.abs(x)).toBeLessThanOrEqual(SPOT_RANGE);
      expect(underSign(x + 320, 320)).toBe(false);
    }
  });

  it('falls back to the sign-free roll with the most room, not the last one', () => {
    const offsets = [44, 35];
    let i = 0;
    const x = pickSpot([350, 376], () => (offsets[i++ % 2] + SPOT_RANGE) / (2 * SPOT_RANGE), 640);
    expect(x - 320).toBeCloseTo(44);
  });

  it('never seats anyone under a sign even when every roll lands on one', () => {
    const x = pickSpot([], () => 0.5, 640);
    expect(underSign(x, 320)).toBe(false);
  });

  it('shuffles only inside the platform range and never under a sign', () => {
    expect(shuffleTarget(320 + 40, 0.9, 0.5, 640)).toBeCloseTo(320 + 40 + 7);
    expect(shuffleTarget(320 + 40, 0.1, 0.5, 640)).toBeCloseTo(320 + 40 - 7);
    expect(shuffleTarget(320 + SPOT_RANGE - 2, 0.9, 1, 640)).toBeNull();
    expect(shuffleTarget(320 - SPOT_RANGE + 2, 0.1, 1, 640)).toBeNull();
    expect(shuffleTarget(320 + SIGN_AT.poster - SIGN_KEEP.poster - 3, 0.9, 1, 640)).toBeNull();
    expect(shuffleTarget(320 + 30, 0.9, 0, 640)).toBe(320 + 34);
  });

  it('lets every waiter reach a door before the doors start to shut', () => {
    const doors = doorXs(320),
      open = DOOR_START + 0.3 * DOOR_MOVE,
      shut = HOLD - DOOR_START;
    for (let x = 320 - SPOT_RANGE; x <= 320 + SPOT_RANGE; x += 0.5) {
      const near = Math.min(...doors.map((d) => Math.abs(d - x))),
        reach = Math.hypot(near, 4) / WALK_SPEED + open;
      expect(reach, `x ${x}`).toBeLessThan(shut);
    }
  });

  it('seats five people apart most of the time and never on top of each other', () => {
    let seed = 11,
      apart = 0;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 200; n++) {
      const taken: number[] = [];
      for (let i = 0; i < 5; i++) taken.push(pickSpot(taken, rand, 640));
      taken.sort((a, b) => a - b);
      const least = Math.min(...taken.slice(1).map((x, i) => x - taken[i]));
      expect(least).toBeGreaterThan(5);
      if (least >= SPOT_GAP) apart++;
    }
    expect(apart).toBeGreaterThan(150);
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
