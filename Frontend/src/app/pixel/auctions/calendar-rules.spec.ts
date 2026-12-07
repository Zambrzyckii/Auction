import {
  CLAMP_LEAD_MS,
  MAX_LEAD_MS,
  clampToWindow,
  floorToMinute,
  isDayAllowed,
  monthGrid,
  parseLocalInput,
  startOfMonth,
  toLocalInput,
} from './calendar-rules';

const NOW = new Date(2026, 11, 6, 12, 0, 30);

describe('calendar rules', () => {
  it('formats a date as a datetime-local string and parses it back', () => {
    const text = toLocalInput(new Date(2026, 0, 5, 7, 9));
    expect(text).toBe('2026-01-05T07:09');
    expect(parseLocalInput(text)?.getTime()).toBe(new Date(2026, 0, 5, 7, 9).getTime());
    expect(parseLocalInput('')).toBeNull();
    expect(parseLocalInput('nope')).toBeNull();
  });

  it('builds a 42 day grid that starts on a Monday and holds the whole month', () => {
    const grid = monthGrid(startOfMonth(new Date(2026, 11, 20)));
    expect(grid).toHaveLength(42);
    expect(grid[0].getDay()).toBe(1);
    expect(grid[0].getTime()).toBe(new Date(2026, 10, 30).getTime());
    expect(grid.filter((d) => d.getMonth() === 11)).toHaveLength(31);
  });

  it('starts the grid on the first when the month begins on a Monday', () => {
    const grid = monthGrid(startOfMonth(new Date(2026, 5, 1)));
    expect(grid[0].getTime()).toBe(new Date(2026, 5, 1).getTime());
  });

  it('allows days from today to 30 days ahead and nothing else', () => {
    expect(isDayAllowed(new Date(2026, 11, 5), NOW)).toBe(false);
    expect(isDayAllowed(new Date(2026, 11, 6), NOW)).toBe(true);
    expect(isDayAllowed(new Date(2027, 0, 5), NOW)).toBe(true);
    expect(isDayAllowed(new Date(2027, 0, 6), NOW)).toBe(false);
  });

  it('refuses today when the lowest pickable moment falls on the next day', () => {
    const late = new Date(2026, 11, 6, 23, 58, 30);
    expect(isDayAllowed(new Date(2026, 11, 6), late)).toBe(false);
    expect(isDayAllowed(new Date(2026, 11, 7), late)).toBe(true);
  });

  it('floors a time to the minute', () => {
    expect(floorToMinute(NOW.getTime()).getSeconds()).toBe(0);
    expect(floorToMinute(NOW.getTime()).getMinutes()).toBe(0);
  });

  it('clamps a moment into the window', () => {
    const early = clampToWindow(new Date(2026, 11, 6, 9, 0), NOW);
    expect(early.getTime() - NOW.getTime()).toBeGreaterThanOrEqual(CLAMP_LEAD_MS);
    expect(early.getTime() - NOW.getTime()).toBeLessThan(CLAMP_LEAD_MS + 60_000);
    const late = clampToWindow(new Date(2027, 1, 1), NOW);
    expect(late.getTime()).toBeLessThanOrEqual(NOW.getTime() + MAX_LEAD_MS);
    expect(late.getSeconds()).toBe(0);
    const fine = new Date(2026, 11, 8, 10, 30);
    expect(clampToWindow(fine, NOW).getTime()).toBe(fine.getTime());
  });
});
