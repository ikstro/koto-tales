import { describe, expect, it } from 'vitest';
import { CITY_OPEN, freshCity, freshTown, type CityThing } from './city';
import { DEEDS, deedOf, deedProgress, deedStuds, finishDeeds, startDeeds, topLevel, type DeedCounts } from './townDeeds';

const counts = (over: Partial<DeedCounts> = {}): DeedCounts => ({ watered: 0, harvests: 0, cooked: 0, danced: 0, zombies: 0, ...over });
const cityAt = (level: number) => {
  const c = freshCity();
  c.towns.push({ ...freshTown(1), level });
  return c;
};
const deed = (kind: CityThing) => deedOf(kind)!;

describe('deeds: the list', () => {
  it('every deed has its own kind, which the hall does not sell from the start', () => {
    const kinds = DEEDS.map((d) => d.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const k of kinds) expect(CITY_OPEN).not.toContain(k);
    for (const d of DEEDS) {
      expect(d.goal).toBeGreaterThan(0);
      expect(d.level).toBeGreaterThanOrEqual(1);
    }
    expect(deedOf('city_road')).toBeUndefined();
    expect(deedOf('city_tower')?.kind).toBe('city_tower');
  });
  it('topLevel is the highest town level, 1 with no town', () => {
    expect(topLevel(freshCity())).toBe(1);
    const c = cityAt(2);
    c.towns.push({ ...freshTown(2), level: 3 }, { ...freshTown(3), level: 1 });
    expect(topLevel(c)).toBe(3);
  });
});

describe('deeds: starting', () => {
  it('a deed starts only at its town level', () => {
    const c1 = cityAt(1);
    const began1 = startDeeds(c1, counts());
    expect(began1.sort()).toEqual(DEEDS.filter((d) => d.level <= 1).map((d) => d.kind).sort());
    expect(Object.keys(c1.deeds).sort()).toEqual(began1.sort());
    const c2 = cityAt(2);
    expect(startDeeds(c2, counts()).sort()).toEqual(DEEDS.filter((d) => d.level <= 2).map((d) => d.kind).sort());
    expect(DEEDS.some((d) => d.level === 2)).toBe(true);
    expect(c2.deeds.city_fountain).toBeDefined();
    expect(c1.deeds.city_fountain).toBeUndefined();
  });
  it('a town of a later level starts the deeds that were waiting, and keeps the earlier ones as they were', () => {
    const c = cityAt(1);
    startDeeds(c, counts({ watered: 5 }));
    expect(c.deeds.city_tower).toBe(5);
    c.towns[0].level = 2;
    const began = startDeeds(c, counts({ watered: 9, danced: 40 }));
    expect(began.sort()).toEqual(DEEDS.filter((d) => d.level === 2).map((d) => d.kind).sort());
    expect(c.deeds.city_tower).toBe(5);
    expect(c.deeds.city_fountain).toBe(40);
  });
  it('the start is the counter now, whole', () => {
    const c = cityAt(1);
    startDeeds(c, counts({ watered: 7.9, cooked: 3, harvests: 0 }));
    expect(c.deeds).toEqual({ city_tower: 7, city_bakery: 3, city_farm: 0 });
  });
  it('starting again changes nothing and returns nothing', () => {
    const c = cityAt(2);
    startDeeds(c, counts({ watered: 2 }));
    const before = JSON.parse(JSON.stringify(c.deeds));
    expect(startDeeds(c, counts({ watered: 50, zombies: 50 }))).toEqual([]);
    expect(c.deeds).toEqual(before);
  });
  it('a kind that is already open never gets a deed', () => {
    const c = cityAt(2);
    c.open.push('city_tower', 'city_guard');
    const began = startDeeds(c, counts());
    expect(began).not.toContain('city_tower');
    expect(began).not.toContain('city_guard');
    expect(c.deeds.city_tower).toBeUndefined();
    expect(c.deeds.city_guard).toBeUndefined();
  });
  it('a save with no town at all counts as level 1', () => {
    const c = freshCity();
    expect(startDeeds(c, counts()).length).toBe(DEEDS.filter((d) => d.level === 1).length);
  });
});

describe('deeds: progress and studs', () => {
  it('progress is the counter minus the start, between 0 and the goal', () => {
    const c = cityAt(1);
    startDeeds(c, counts({ watered: 10 }));
    const d = deed('city_tower');
    expect(deedProgress(c, d, counts({ watered: 10 }))).toBe(0);
    expect(deedProgress(c, d, counts({ watered: 11 }))).toBe(1);
    expect(deedProgress(c, d, counts({ watered: 10 + d.goal + 5 }))).toBe(d.goal);
    expect(deedProgress(c, d, counts({ watered: 3 }))).toBe(0); // a counter that fell back
    expect(deedProgress(c, d, counts({ watered: 11.9 }))).toBe(1);
  });
  it('progress uses the deed own counter only', () => {
    const c = cityAt(1);
    startDeeds(c, counts());
    expect(deedProgress(c, deed('city_tower'), counts({ harvests: 5, cooked: 5 }))).toBe(0);
    expect(deedProgress(c, deed('city_farm'), counts({ harvests: 2 }))).toBe(2);
  });
  it('a deed not begun has no progress, an open kind is full', () => {
    const c = cityAt(1);
    expect(deedProgress(c, deed('city_guard'), counts({ zombies: 99 }))).toBe(0);
    c.open.push('city_guard');
    expect(deedProgress(c, deed('city_guard'), counts())).toBe(deed('city_guard').goal);
    expect(deedStuds(c, deed('city_guard'), counts())).toBe(8);
  });
  it('studs go from 0 to 8 and are 8 only when the deed is done', () => {
    for (const d of DEEDS) {
      let last = -1;
      for (let step = 0; step <= d.goal + 3; step++) {
        const c = cityAt(3);
        startDeeds(c, counts());
        const studs = deedStuds(c, d, counts({ [d.count]: step }));
        expect(studs).toBeGreaterThanOrEqual(0);
        expect(studs).toBeLessThanOrEqual(8);
        expect(studs === 8).toBe(step >= d.goal);
        expect(studs).toBeGreaterThanOrEqual(last);
        last = studs;
      }
      const c = cityAt(3);
      startDeeds(c, counts());
      expect(deedStuds(c, d, counts())).toBe(0);
    }
  });
});

describe('deeds: finishing', () => {
  it('a done deed opens its kind once and returns it', () => {
    const c = cityAt(1);
    startDeeds(c, counts({ watered: 4 }));
    expect(finishDeeds(c, counts({ watered: 4 + deed('city_tower').goal - 1 }))).toEqual([]);
    expect(c.open).not.toContain('city_tower');
    expect(c.deeds.city_tower).toBe(4);
    const done = finishDeeds(c, counts({ watered: 4 + deed('city_tower').goal }));
    expect(done).toEqual(['city_tower']);
    expect(c.open.filter((k) => k === 'city_tower')).toHaveLength(1);
    expect(c.deeds.city_tower).toBeUndefined();
    expect(finishDeeds(c, counts({ watered: 100 }))).toEqual([]);
    expect(c.open.filter((k) => k === 'city_tower')).toHaveLength(1);
    expect(startDeeds(c, counts({ watered: 100 }))).toEqual([]);
    expect(c.deeds.city_tower).toBeUndefined();
  });
  it('several deeds can finish together; the others stay under way', () => {
    const c = cityAt(2);
    startDeeds(c, counts());
    const done = finishDeeds(c, counts({ watered: 3, cooked: 2, danced: 10 }));
    expect(done.sort()).toEqual(['city_bakery', 'city_tower']);
    expect(c.open).toEqual(expect.arrayContaining([...CITY_OPEN, 'city_tower', 'city_bakery']));
    expect(Object.keys(c.deeds).sort()).toEqual(['city_farm', 'city_fountain', 'city_guard']);
  });
  it('a deed that was never begun does not open', () => {
    const c = cityAt(1);
    expect(finishDeeds(c, counts({ watered: 99, cooked: 99, harvests: 99, danced: 99, zombies: 99 }))).toEqual([]);
    expect(c.open).toEqual([...CITY_OPEN]);
  });
  it('a kind already open gets no second entry even if its deed is somehow still there', () => {
    const c = cityAt(1);
    c.open.push('city_tower');
    c.deeds.city_tower = 0;
    const done = finishDeeds(c, counts({ watered: 50 }));
    expect(done).toEqual(['city_tower']);
    expect(c.open.filter((k) => k === 'city_tower')).toHaveLength(1);
    expect(c.deeds.city_tower).toBeUndefined();
  });
  it('the counters on the save are not touched', () => {
    const c = cityAt(1);
    const before = { ...c.counts };
    startDeeds(c, counts({ watered: 3 }));
    finishDeeds(c, counts({ watered: 9 }));
    expect(c.counts).toEqual(before);
  });
});
