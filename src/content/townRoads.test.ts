import { describe, expect, it } from 'vitest';
import { WATER, roadState, route, spread, tileAt, tileCentre, tileKey, tileOf, touching, validTile, type RoadSite } from './townRoads';

const row = (z: number, from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => tileKey(from + i, z));

describe('town roads: tiles', () => {
  it('round-trips tileKey and tileOf, also for negative coordinates', () => {
    for (const [x, z] of [[0, 0], [5, 9], [-1, -1], [-7, 12], [12, -30], [-32767, 32767], [32767, -32767]]) {
      expect(tileOf(tileKey(x, z))).toEqual([x, z]);
    }
  });
  it('tileAt picks the 2x2 tile a point lies on, negatives included', () => {
    expect(tileAt(0, 0)).toBe(tileKey(0, 0));
    expect(tileAt(1.9, 1.9)).toBe(tileKey(0, 0));
    expect(tileAt(2, 3)).toBe(tileKey(1, 1));
    expect(tileAt(-0.1, -2)).toBe(tileKey(-1, -1));
    expect(tileAt(-2.1, 5)).toBe(tileKey(-2, 2));
  });
  it('tileCentre is the middle of the tile and maps back to it', () => {
    expect(tileCentre(tileKey(0, 0))).toEqual([1, 1]);
    expect(tileCentre(tileKey(-1, -1))).toEqual([-1, -1]);
    expect(tileCentre(tileKey(3, -2))).toEqual([7, -3]);
    for (const [x, z] of [[0, 0], [4, -9], [-6, 3]]) {
      const [cx, cz] = tileCentre(tileKey(x, z));
      expect(tileAt(cx, cz)).toBe(tileKey(x, z));
    }
  });
  it('validTile rejects non-integers, negatives and non-numbers', () => {
    expect(validTile(tileKey(0, 0))).toBe(true);
    expect(validTile(tileKey(-5, 7))).toBe(true);
    expect(validTile(1.5)).toBe(false);
    expect(validTile(-1)).toBe(false);
    expect(validTile(NaN)).toBe(false);
    expect(validTile(Infinity)).toBe(false);
    expect(validTile('5')).toBe(false);
    expect(validTile(null)).toBe(false);
    expect(validTile(undefined)).toBe(false);
  });
});

describe('town roads: touching', () => {
  const rect = { x0: 4, z0: 4, x1: 8, z1: 8 };
  it('counts a tile at each of the four sides', () => {
    const sides = [tileKey(4, 2), tileKey(4, 3), tileKey(1, 2), tileKey(2, 4), tileKey(2, 1), tileKey(3, 4)];
    for (const k of sides) expect(touching(new Set([k]), rect)).toEqual([k]);
    // +x side, -x side, +z side, -z side
    expect(touching(new Set([tileKey(4, 2)]), rect)).toHaveLength(1);
    expect(touching(new Set([tileKey(1, 3)]), rect)).toHaveLength(1);
    expect(touching(new Set([tileKey(2, 4)]), rect)).toHaveLength(1);
    expect(touching(new Set([tileKey(3, 1)]), rect)).toHaveLength(1);
  });
  it('does not count a tile only at a corner', () => {
    for (const k of [tileKey(4, 4), tileKey(1, 4), tileKey(4, 1), tileKey(1, 1)]) expect(touching(new Set([k]), rect)).toEqual([]);
  });
  it('does not count tiles under the footprint or far away', () => {
    expect(touching(new Set([tileKey(3, 3), tileKey(10, 10)]), rect)).toEqual([]);
  });
  it('lists each tile once and orders them nearest the point first', () => {
    const near = tileKey(1, 2); // west side
    const far = tileKey(4, 2); // east side
    const t = new Set([near, far]);
    expect(touching(t, rect, 0, 5)).toEqual([near, far]);
    expect(touching(t, rect, 20, 5)).toEqual([far, near]);
    expect(touching(t, rect)).toHaveLength(2);
  });
});

describe('town roads: spread and route', () => {
  const line = new Set(row(0, 0, 9));
  it('measures steps along the road from the nearest start', () => {
    const d = spread(line, [tileKey(0, 0)]);
    expect(d.get(tileKey(0, 0))).toBe(0);
    expect(d.get(tileKey(4, 0))).toBe(4);
    expect(d.get(tileKey(9, 0))).toBe(9);
    const two = spread(line, [tileKey(0, 0), tileKey(9, 0)]);
    expect(two.get(tileKey(5, 0))).toBe(4);
  });
  it('stops at max steps', () => {
    const d = spread(line, [tileKey(0, 0)], 3);
    expect([...d.keys()].sort((a, b) => a - b)).toEqual(row(0, 0, 3));
    expect(d.has(tileKey(4, 0))).toBe(false);
  });
  it('leaves unconnected tiles out and ignores starts that are not roads', () => {
    const t = new Set([...row(0, 0, 3), ...row(5, 0, 3)]);
    const d = spread(t, [tileKey(0, 0)]);
    expect(d.has(tileKey(0, 5))).toBe(false);
    expect(spread(t, [tileKey(50, 50)]).size).toBe(0);
  });
  it('routes with both ends included', () => {
    const p = route(line, tileKey(1, 0), tileKey(4, 0))!;
    expect(p).toEqual(row(0, 1, 4));
    expect(route(line, tileKey(2, 0), tileKey(2, 0))).toEqual([tileKey(2, 0)]);
    expect(route(line, tileKey(4, 0), tileKey(1, 0))).toEqual(row(0, 1, 4).reverse());
  });
  it('gives null when the tiles are not joined or not roads', () => {
    const t = new Set([...row(0, 0, 3), ...row(5, 0, 3)]);
    expect(route(t, tileKey(0, 0), tileKey(0, 5))).toBeNull();
    expect(route(line, tileKey(0, 0), tileKey(0, 7))).toBeNull();
    expect(route(line, tileKey(0, 7), tileKey(0, 0))).toBeNull();
  });
});

describe('town roads: roadState', () => {
  const site = (uid: string, kind: string, x0: number, x1: number, level = 0): RoadSite => ({
    uid, kind, level, rect: { x0, z0: 0, x1, z1: 2 }, door: [(x0 + x1) / 2, 1],
  });
  // the road runs on tile row -1 (blocks z −2…−1), just above every footprint
  const main = row(-1, 0, 40);
  const other = row(-1, 50, 55);
  const hall = site('hall', 'city_hall', 0, 4);

  it('always joins the hall, and a house by a road that leads to it', () => {
    const house = site('h1', 'city_house', 8, 10);
    const s = roadState(new Set(main), [hall, house], 'hall');
    expect(s.joined.has('hall')).toBe(true);
    expect(s.joined.has('h1')).toBe(true);
    expect(s.gate.get('h1')).toBeDefined();
  });
  it('does not join a house on a separate road, nor one with no road at all', () => {
    const lone = site('h2', 'city_house', 100, 102); // tile column 50: on the other road
    const bare = site('h3', 'city_house', 200, 202);
    const s = roadState(new Set([...main, ...other]), [hall, lone, bare], 'hall');
    expect(s.joined.has('h2')).toBe(false);
    expect(s.joined.has('h3')).toBe(false);
    expect(s.gate.has('h2')).toBe(true);
    expect(s.gate.has('h3')).toBe(false);
    expect(s.joined.has('hall')).toBe(true);
  });
  it('joins the hall even with no road at all', () => {
    const s = roadState(new Set(), [hall], 'hall');
    expect([...s.joined]).toEqual(['hall']);
  });
  it('joins nothing when there is no hall', () => {
    const house = site('h1', 'city_house', 8, 10);
    for (const h of [null, 'missing']) {
      const s = roadState(new Set(main), [house], h);
      expect(s.joined.size).toBe(0);
      expect(s.water.size).toBe(0);
      expect(s.wet.size).toBe(0);
      expect(s.live.size).toBe(0);
    }
  });
  it('a joined well wets tiles up to WATER.well steps and no further', () => {
    const well = site('w', 'city_well', 6, 8); // its tile is column 3
    const s = roadState(new Set(main), [hall, well], 'hall');
    const c = 3;
    expect(s.wet.has(tileKey(c + WATER.well, -1))).toBe(true);
    expect(s.wet.has(tileKey(c + WATER.well + 1, -1))).toBe(false);
    expect(s.wet.has(tileKey(0, -1))).toBe(true);
    expect(s.wet.size).toBe(c + WATER.well + 1);
  });
  it('a well on a separate road wets nothing', () => {
    const well = site('w', 'city_well', 100, 102);
    const s = roadState(new Set([...main, ...other]), [hall, well], 'hall');
    expect(s.wet.size).toBe(0);
  });
  it('water holds only joined buildings that touch a wet tile', () => {
    const well = site('w', 'city_well', 6, 8);
    const wetHouse = site('near', 'city_house', 10, 12); // column 5
    const dryHouse = site('far', 'city_house', 30, 32); // column 15, beyond 13
    const strayHouse = site('stray', 'city_house', 100, 102);
    const s = roadState(new Set([...main, ...other]), [hall, well, wetHouse, dryHouse, strayHouse], 'hall');
    expect(s.water.has('near')).toBe(true);
    expect(s.water.has('w')).toBe(true);
    expect(s.water.has('far')).toBe(false);
    expect(s.water.has('stray')).toBe(false);
    for (const u of s.water) expect(s.joined.has(u)).toBe(true);
  });
  it('a tower carries water on only when a well is joined, further per level', () => {
    const tower = (level: number) => site('t', 'city_tower', 36, 38, level); // column 18
    const house = site('far', 'city_house', 74, 76); // column 37, 19 away from the tower
    const well = site('w', 'city_well', 6, 8);
    const noWell = roadState(new Set(main), [hall, tower(0), house], 'hall');
    expect(noWell.wet.size).toBe(0);
    expect(noWell.water.size).toBe(0);
    const l0 = roadState(new Set(main), [hall, well, tower(0), house], 'hall');
    expect(l0.wet.has(tileKey(18 + WATER.tower, -1))).toBe(true);
    expect(l0.wet.has(tileKey(18 + WATER.tower + 1, -1))).toBe(false);
    expect(l0.water.has('far')).toBe(false);
    const l1 = roadState(new Set(main), [hall, well, tower(1), house], 'hall');
    expect(l1.wet.has(tileKey(18 + WATER.tower + 1, -1))).toBe(true);
    expect(l1.wet.has(tileKey(40, -1))).toBe(true);
    expect(l1.water.has('far')).toBe(true);
    // a tower on a separate road does not carry water even with a joined well
    const away = site('t', 'city_tower', 100, 102);
    const sep = roadState(new Set([...main, ...other]), [hall, well, away], 'hall');
    expect(sep.wet.has(tileKey(50, -1))).toBe(false);
  });
});
