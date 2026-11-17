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
