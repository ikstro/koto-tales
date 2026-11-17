/**
 * Deeds (DESIGN.md «Town»): what the party does out in the world opens new kinds of buildings in the
 * hall's book. A kind not yet open stands there as a dark silhouette with its deed's picture and a
 * ring of eight studs. Every deed of the town's level counts at once, from the moment it appears
 * (the counter now, less the counter then); done, the first building comes free into the box and
 * more of them cost coins. One or two evenings of play each (the owner's call, 2026-11-17).
 */
import type { CitySave, CityThing } from './city';

/** What deeds count: three counters of the town's own, and two the game already keeps. */
export interface DeedCounts {
  /** Times a garden bed was watered. */
  watered: number;
  /** Harvests picked from a garden bed. */
  harvests: number;
  /** Dishes cooked at the grandmothers' stove. */
  cooked: number;
  /** Seconds danced. */
  danced: number;
  /** Зомбіки beaten. */
  zombies: number;
}

export interface Deed {
  kind: CityThing;
  /** The town's level it appears at. */
  level: number;
  count: keyof DeedCounts;
  goal: number;
}

export const DEEDS: readonly Deed[] = [
  { kind: 'city_tower', level: 1, count: 'watered', goal: 3 },
  { kind: 'city_bakery', level: 1, count: 'cooked', goal: 2 },
  { kind: 'city_farm', level: 1, count: 'harvests', goal: 3 },
  { kind: 'city_fountain', level: 2, count: 'danced', goal: 60 },
  { kind: 'city_guard', level: 2, count: 'zombies', goal: 15 },
];

/** The deeds in plain words, for the parents' page («Зміст гри»). */
export const DEED_ABOUT: Readonly<Record<string, string>> = {
  city_tower: 'полити грядку 3 рази',
  city_bakery: 'приготувати 2 страви на бабусиній кухні',
  city_farm: 'зібрати 3 врожаї з грядки',
  city_fountain: 'протанцювати 60 секунд',
  city_guard: 'здолати 15 Зомбіків',
};

export const deedOf = (kind: string): Deed | undefined => DEEDS.find((d) => d.kind === kind);
/** The highest level among the save's towns (1 with none). */
export const topLevel = (city: CitySave): number => city.towns.reduce((m, t) => Math.max(m, t.level), 1);

/** Deeds of the town's level that are neither open nor under way begin now; the kinds that began. */
export function startDeeds(city: CitySave, counts: DeedCounts): CityThing[] {
  const level = topLevel(city);
  const began: CityThing[] = [];
  for (const d of DEEDS) {
    if (d.level > level || city.open.includes(d.kind) || city.deeds[d.kind] !== undefined) continue;
    city.deeds[d.kind] = Math.floor(counts[d.count]);
    began.push(d.kind);
  }
  return began;
}

/** How far a deed has come, 0 … goal (a kind already open: goal; one not begun: 0). */
export function deedProgress(city: CitySave, d: Deed, counts: DeedCounts): number {
  if (city.open.includes(d.kind)) return d.goal;
  const start = city.deeds[d.kind];
  if (start === undefined) return 0;
  return Math.min(d.goal, Math.max(0, Math.floor(counts[d.count]) - start));
}

/** Lit studs of a deed's ring of eight. */
export const deedStuds = (city: CitySave, d: Deed, counts: DeedCounts): number => Math.floor((8 * deedProgress(city, d, counts)) / d.goal);

/** Deeds done now: their kinds open in the hall's book, once. */
export function finishDeeds(city: CitySave, counts: DeedCounts): CityThing[] {
  const done: CityThing[] = [];
  for (const d of DEEDS) {
    if (city.deeds[d.kind] === undefined || deedProgress(city, d, counts) < d.goal) continue;
    delete city.deeds[d.kind];
    if (!city.open.includes(d.kind)) city.open.push(d.kind);
    done.push(d.kind);
  }
  return done;
}
