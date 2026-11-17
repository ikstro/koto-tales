/**
 * The town's roads (DESIGN.md «Town»): plain data, a set of 2×2 tiles on an even grid. One flood
 * over them answers everything a town asks of its roads: which buildings stand by a road that leads
 * to the hall (they work), where the water under the road reaches, and how the townsfolk walk.
 * The ground itself is never changed: the tiles are drawn as an overlay (render/townRoads.ts).
 */

/** A tile's side in blocks. */
export const TILE = 2;
const HALF = 32768;
const SPAN = 65536;

export const tileKey = (tx: number, tz: number): number => (tx + HALF) * SPAN + (tz + HALF);
export const tileOf = (key: number): [number, number] => [Math.floor(key / SPAN) - HALF, (key % SPAN) - HALF];
/** The tile a block (or a point) lies on. */
export const tileAt = (x: number, z: number): number => tileKey(Math.floor(x / TILE), Math.floor(z / TILE));
/** A tile's centre in the world. */
export const tileCentre = (key: number): [number, number] => {
  const [tx, tz] = tileOf(key);
  return [tx * TILE + TILE / 2, tz * TILE + TILE / 2];
};
export const validTile = (key: unknown): key is number => {
  if (typeof key !== 'number' || !Number.isInteger(key) || key < 0) return false;
  const [tx, tz] = tileOf(key);
  return Math.abs(tx) < HALF && Math.abs(tz) < HALF;
};

const SIDES: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function neighbours(key: number): number[] {
  const [tx, tz] = tileOf(key);
  return SIDES.map(([dx, dz]) => tileKey(tx + dx, tz + dz));
}

/** Which of a tile's four sides (+x, −x, +z, −z) have a road next to them, as bits 1, 2, 4, 8. */
export function sideMask(tiles: ReadonlySet<number>, key: number): number {
  let m = 0;
  neighbours(key).forEach((n, i) => {
    if (tiles.has(n)) m |= 1 << i;
  });
  return m;
}

/** A footprint in blocks: [x0, x1) × [z0, z1). */
export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/**
 * The road tiles by a footprint's side (not only at its corner), nearest to (nx, nz) first. The grid
 * is even and a building's edge may be odd, so a tile one block off the wall is still «by the road»:
 * a strip of grass between a house and its road changes nothing.
 */
export function touching(tiles: ReadonlySet<number>, r: Rect, nx = (r.x0 + r.x1) / 2, nz = (r.z0 + r.z1) / 2): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const add = (x: number, z: number) => {
    const k = tileAt(x, z);
    if (seen.has(k) || !tiles.has(k)) return;
    seen.add(k);
    out.push(k);
  };
  for (let x = r.x0; x < r.x1; x++) {
    for (const z of [r.z0 - 1, r.z1, r.z0 - 2, r.z1 + 1]) add(x, z);
  }
  for (let z = r.z0; z < r.z1; z++) {
    for (const x of [r.x0 - 1, r.x1, r.x0 - 2, r.x1 + 1]) add(x, z);
  }
  const d = (k: number) => {
    const [cx, cz] = tileCentre(k);
    return Math.hypot(cx - nx, cz - nz);
  };
  return out.sort((a, b) => d(a) - d(b));
}

/** Steps along the road from the nearest of `from` to every tile within `max` steps. */
export function spread(tiles: ReadonlySet<number>, from: readonly number[], max = Infinity): Map<number, number> {
  const dist = new Map<number, number>();
  const queue: number[] = [];
  for (const k of from) {
    if (!tiles.has(k) || dist.has(k)) continue;
    dist.set(k, 0);
    queue.push(k);
  }
  for (let i = 0; i < queue.length; i++) {
    const d = dist.get(queue[i])!;
    if (d >= max) continue;
    for (const n of neighbours(queue[i])) {
      if (!tiles.has(n) || dist.has(n)) continue;
      dist.set(n, d + 1);
      queue.push(n);
    }
  }
  return dist;
}

/** The way along the road from one tile to another, both ends included; null when they are not joined. */
export function route(tiles: ReadonlySet<number>, from: number, to: number): number[] | null {
  if (!tiles.has(from) || !tiles.has(to)) return null;
  const prev = new Map<number, number>([[from, from]]);
  const queue = [from];
  for (let i = 0; i < queue.length && !prev.has(to); i++) {
    for (const n of neighbours(queue[i])) {
      if (!tiles.has(n) || prev.has(n)) continue;
      prev.set(n, queue[i]);
      queue.push(n);
    }
  }
  if (!prev.has(to)) return null;
  const path = [to];
  while (path[path.length - 1] !== from) path.push(prev.get(path[path.length - 1])!);
  return path.reverse();
}

export interface RoadSite {
  uid: string;
  kind: string;
  level: number;
  rect: Rect;
  /** Where its door is: the road tile nearest to it is the one its people use. */
  door: [number, number];
}

export interface RoadState {
  /** Buildings by a road that leads to the hall (the hall itself is always in). */
  joined: Set<string>;
  /** Joined buildings the water reaches. */
  water: Set<string>;
  /** Road tiles the water runs under. */
  wet: Set<number>;
  /** Tiles joined to the hall. */
  live: Set<number>;
  /** Each building's own road tile (the one nearest its door), if it touches the road. */
  gate: Map<string, number>;
}

export const WATER = { well: 10, tower: 16, towerStep: 8 };

/**
 * One pass over a town's roads. A building is joined when a tile at its side leads to the hall.
 * A joined well waters the road `WATER.well` tiles along it; a joined water tower carries that
 * water on, `WATER.tower` tiles around itself (more per level), as long as some well is joined.
 */
export function roadState(tiles: ReadonlySet<number>, sites: readonly RoadSite[], hall: string | null): RoadState {
  const state: RoadState = { joined: new Set(), water: new Set(), wet: new Set(), live: new Set(), gate: new Map() };
  const touch = new Map<string, number[]>();
  for (const s of sites) {
    const t = touching(tiles, s.rect, s.door[0], s.door[1]);
    touch.set(s.uid, t);
    if (t.length) state.gate.set(s.uid, t[0]);
  }
  const h = sites.find((s) => s.uid === hall);
  if (!h) return state;
  state.joined.add(h.uid);
  for (const k of spread(tiles, touch.get(h.uid) ?? []).keys()) state.live.add(k);
  for (const s of sites) if (touch.get(s.uid)!.some((k) => state.live.has(k))) state.joined.add(s.uid);
  const wells = sites.filter((s) => s.kind === 'city_well' && state.joined.has(s.uid));
  if (wells.length) {
    for (const k of spread(tiles, wells.flatMap((w) => touch.get(w.uid)!), WATER.well).keys()) state.wet.add(k);
    for (const t of sites) {
      if (t.kind !== 'city_tower' || !state.joined.has(t.uid)) continue;
      for (const k of spread(tiles, touch.get(t.uid)!, WATER.tower + WATER.towerStep * t.level).keys()) state.wet.add(k);
    }
  }
  for (const s of sites) if (state.joined.has(s.uid) && touch.get(s.uid)!.some((k) => state.wet.has(k))) state.water.add(s.uid);
  return state;
}
