/**
 * The town's safe ground (DESIGN.md «Town»): round the hall and every joined house and restaurant.
 * Shared by spawning, chasing and the winds; set by the town the party stands in.
 */
type Point = { x: number; z: number };

const REACH = 8;
let zones: Point[] = [];

export function setCitySafe(points: Point[]): void {
  zones = points;
}

/** The middle of the safe ground this spot lies in (the nearest one), or null. */
export function citySafeAt(x: number, z: number, extra = 0): Point | null {
  let best: Point | null = null;
  let bestD = REACH + extra;
  for (const p of zones) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export function inCitySafe(x: number, z: number, extra = 0): boolean {
  return citySafeAt(x, z, extra) !== null;
}

type Round = { x: number; z: number; r: number };
let care: Round | null = null;
let calm: Round[] = [];
const inside = (c: Round | null, x: number, z: number, extra = 0): boolean => !!c && Math.hypot(x - c.x, z - c.z) < c.r + extra;

/** A town whose hospital works: on its ground hearts come back as fast as at home. */
export function setCityCare(c: Round | null): void {
  care = c;
}
export const inCityCare = (x: number, z: number): boolean => inside(care, x, z);

/** Towns whose fire station works: the fire wind keeps off their whole ground. */
export function setCityCalm(list: Round[]): void {
  calm = list;
}
export const inCityCalm = (x: number, z: number, extra = 0): boolean => calm.some((c) => inside(c, x, z, extra));
