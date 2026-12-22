/**
 * The roads of the town the party is in (DESIGN.md «Town»): the tiles the save keeps, the brush
 * that lays them under the hero's feet, and what others ask of them (is this block a road; lift the
 * tile under the hero). The rules of what a road does are in content/townRoads.ts; the look is
 * render/townRoads.ts. The ground is never changed.
 */
import * as THREE from 'three';
import { CITY, type Town } from '../content/city';
import { TILE, neighbours, tileAt, tileCentre } from '../content/townRoads';
import type { Ctx } from '../core/ctx';
import { LAMP_H, RoadView } from '../render/townRoads';
import { setStreetGlows } from '../render/lanterns';
import { sfx } from '../voice/sfx';
import { B } from '../world/blocks';

let view: RoadView | null = null;
let town: Town | null = null;
/** The party is on a town's ground (its hall standing or packed): its road may be laid and lifted. */
let open = false;
let tiles = new Set<number>();
let wet: ReadonlySet<number> = new Set();
let lamps: 'none' | 'dark' | 'lit' = 'none';
/** Bumped on every change: the town looks at its roads again (systems/city.ts). */
let version = 0;
let drawn = -1;
/** Tiles laid by the brush since it was picked, newest last (✕ takes them back one by one). */
const laid: number[] = [];
let brushing = false;
const at = new THREE.Vector3();

const SOFT = new Set<number>([B.WATER, B.LEAVES, B.LOG]);

export function initTownRoads(ctx: Ctx): void {
  view = new RoadView(ctx.scene, ctx.skin, CITY.roads);
  view.visible = false;
}

/** The town whose roads are shown (the one the party is in), or none; `canLay`: the road may be laid and lifted there. */
export function useRoads(ctx: Ctx, t: Town | null, canLay: boolean): void {
  open = canLay && !!t;
  if (t === town) return;
  town = t;
  tiles = new Set(t?.roads ?? []);
  wet = new Set();
  lamps = 'none';
  setStreetGlows([], 0);
  laid.length = 0;
  version++;
  ctx.skin.coverDecor?.(roadCell);
}

export const roadTiles = (): ReadonlySet<number> => tiles;
/** The party is in a town: a road can be laid. */
export const roadsActive = (): boolean => !!town && open;
export const roadsVersion = (): number => version;
export const roadCell = (x: number, z: number): boolean => tiles.has(tileAt(x, z));

/** Where the water runs (systems/city.ts works it out): the hydrants there show their drops. */
export function setWet(next: ReadonlySet<number>): void {
  if (next.size === wet.size && [...next].every((k) => wet.has(k))) return;
  wet = next;
  drawn = -1;
}

/** Street lamps along the road: none without a substation; dark until it has power. */
export function setLamps(next: 'none' | 'dark' | 'lit'): void {
  if (next === lamps) return;
  lamps = next;
  drawn = -1;
}

function changed(ctx: Ctx): void {
  if (town) town.roads = [...tiles];
  version++;
  ctx.skin.coverDecor?.(roadCell);
}

/**
 * Whether a tile may lie here: dry open ground of one level (a step at most). The grid is even and
 * buildings stand where they like, so a tile may run half under a building's edge: the road then
 * comes right up to its wall, and only the blocks left free are paved (at least two of the four).
 */
function fits(ctx: Ctx, key: number, taken: (x: number, z: number) => boolean): boolean {
  const [cx, cz] = tileCentre(key);
  const x0 = Math.floor(cx) - TILE / 2;
  const z0 = Math.floor(cz) - TILE / 2;
  let lo = Infinity;
  let hi = -Infinity;
  let free = 0;
  for (let x = x0; x < x0 + TILE; x++) {
    for (let z = z0; z < z0 + TILE; z++) {
      if (taken(x, z)) continue;
      const g = ctx.world.groundHeight(x, z);
      if (g <= 0 || SOFT.has(ctx.world.getBlock(x, g - 1, z)) || ctx.world.isWater(x, g, z)) return false;
      free++;
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
  }
  return free >= 2 && hi - lo <= 1 && Math.abs(hi - ctx.player.pos.y) <= 2;
}

/** The brush is picked: from now on the road lies down where the hero walks. */
export function brushStart(): void {
  brushing = true;
  laid.length = 0;
}

export function brushEnd(): void {
  brushing = false;
  laid.length = 0;
}

/** One frame of the brush: the tile under the hero's feet, if there is none yet and it fits. */
export function brushStep(ctx: Ctx, taken: (x: number, z: number) => boolean): 'laid' | 'far' | null {
  if (!brushing || !town || !open) return null;
  const p = ctx.player.pos;
  const key = tileAt(p.x, p.z);
  if (tiles.has(key) || tiles.size >= CITY.roads) return null;
  const [cx, cz] = tileCentre(key);
  if (Math.hypot(cx - town.x, cz - town.z) > CITY.radius) return 'far';
  if (!fits(ctx, key, taken)) return null;
  tiles.add(key);
  laid.push(key);
  changed(ctx);
  ctx.effects.poof(at.set(cx, p.y + 0.2, cz), 0xf6e3b4, 5);
  sfx.play('place', { pitch: 0.9 + (laid.length % 5) * 0.06, volume: 0.6 });
  return 'laid';
}

/** ✕ while brushing: the last tile laid comes back up. False when there is none left to take back. */
export function brushUndo(ctx: Ctx): boolean {
  const key = laid.pop();
  if (key === undefined) return false;
  lift(ctx, key);
  return true;
}

function lift(ctx: Ctx, key: number): void {
  if (!tiles.delete(key)) return;
  const [cx, cz] = tileCentre(key);
  changed(ctx);
  ctx.effects.poof(at.set(cx, ctx.world.groundHeight(Math.floor(cx), Math.floor(cz)) + 0.2, cz), 0xf6e3b4, 6);
  sfx.play('poof');
}

/** A road tile under the hero's feet (the fold piece may lift it). */
export function roadUnderHero(ctx: Ctx): boolean {
  return open && !brushing && tiles.has(tileAt(ctx.player.pos.x, ctx.player.pos.z));
}

export function liftUnderHero(ctx: Ctx): boolean {
  const key = tileAt(ctx.player.pos.x, ctx.player.pos.z);
  if (!open || !tiles.has(key)) return false;
  lift(ctx, key);
  return true;
}

/** A tile wholly under a building gives way (a building put up over the road; the old road pieces on load). */
export function dropRoads(ctx: Ctx, bad: (x: number, z: number) => boolean): void {
  let any = false;
  for (const key of [...tiles]) {
    const [cx, cz] = tileCentre(key);
    let free = 0;
    for (let x = Math.floor(cx) - 1; x <= Math.floor(cx); x++) for (let z = Math.floor(cz) - 1; z <= Math.floor(cz); z++) if (!bad(x, z)) free++;
    if (free < 2) any = tiles.delete(key) || any;
  }
  if (any) changed(ctx);
}

/** A building went up or was packed: the road is paved again around it. */
export function redrawRoads(): void {
  drawn = -1;
}

/** `under`: blocks a building stands on (a tile's part there is not paved). */
export function updateTownRoads(ctx: Ctx, dt: number, show: boolean, under: (x: number, z: number) => boolean): void {
  if (!view) return;
  view.visible = show && tiles.size > 0;
  if (!view.visible) {
    if (drawn !== -1) setStreetGlows([], 0);
    drawn = -1;
    return;
  }
  if (drawn !== version) {
    drawn = version;
    view.rebuild(ctx.world, tiles, wet, under, lamps);
    setStreetGlows(view.glows, LAMP_H);
  }
  view.update(dt);
}

/** For checks: lays the shortest road that fits from the hero's tile to the tile at (x, z) (tools/check/city.mjs). */
export function debugLayTo(ctx: Ctx, x: number, z: number, taken: (x: number, z: number) => boolean): number {
  if (!town || !open) return 0;
  const from = tileAt(ctx.player.pos.x, ctx.player.pos.z);
  const to = tileAt(x, z);
  const ok = (k: number) => tiles.has(k) || fits(ctx, k, taken);
  const prev = new Map<number, number>([[from, from]]);
  const queue = [from];
  for (let i = 0; i < queue.length && !prev.has(to) && queue.length < 4000; i++) {
    for (const n of neighbours(queue[i])) {
      if (prev.has(n) || !ok(n)) continue;
      prev.set(n, queue[i]);
      queue.push(n);
    }
  }
  if (!prev.has(to) || !ok(from)) return 0;
  let done = 0;
  for (let k = to; ; k = prev.get(k)!) {
    if (!tiles.has(k) && tiles.size < CITY.roads) {
      tiles.add(k);
      done++;
    }
    if (k === from) break;
  }
  if (done) changed(ctx);
  return done;
}
