import type { CarKind, PropKind } from './actors';

export const WALKER_POOL: readonly string[] = [
  'boombox',
  'suit',
  'hoodie',
  'jogger',
  'shopper',
  'grandpa',
  'courier',
  'clerk',
  'skater',
  'punk',
  'deliverer',
  'parent',
  'dogwalker',
  'builder',
  'student',
];

export const CAR_POOL: readonly CarKind[] = [
  'taxi',
  'wagon',
  'sedan',
  'van',
  'hatch',
  'cruiser',
  'beater',
  'pickup',
  'boxtruck',
];

const WALKER_PROPS: Readonly<Record<string, PropKind>> = {
  picker: 'cart',
  parent: 'stroller',
  dogwalker: 'dog',
};

export const propOf = (look: string): PropKind | undefined => WALKER_PROPS[look];

export function pickLook<T>(pool: readonly T[], inUse: readonly T[], roll: number): T {
  const free = pool.filter((look) => !inUse.includes(look));
  const from = free.length > 0 ? free : pool;
  return from[Math.min(from.length - 1, Math.floor(roll * from.length))];
}
