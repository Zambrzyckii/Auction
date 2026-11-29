import { UnitNumberPipe } from './unit-number';

describe('UnitNumberPipe', () => {
  const pipe = new UnitNumberPipe();

  it.each([
    ['war-1', '491'],
    ['war-2', '310'],
    ['war-3', '129'],
    ['00000000-0000-0000-0000-000000000000', '457'],
  ])('maps %j to unit %s', (id, unit) => {
    expect(pipe.transform(id)).toBe(unit);
  });
});
