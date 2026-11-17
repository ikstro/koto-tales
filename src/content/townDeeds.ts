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
  /** Сиреноголові, Павучки and Кістлявчики beaten. */
  sirens: number;
  spiders: number;
  skeletons: number;
  /** Defences of a town beaten off. */
  waves: number;
  /** Tales done, nights slept, villages that are friends, giants beaten. */
  tales: number;
  slept: number;
  friends: number;
  giants: number;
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
  { kind: 'city_power', level: 3, count: 'sirens', goal: 8 },
  { kind: 'city_barracks', level: 3, count: 'waves', goal: 2 },
  { kind: 'city_post', level: 3, count: 'tales', goal: 2 },
  { kind: 'city_hospital', level: 3, count: 'spiders', goal: 10 },
  { kind: 'city_station', level: 3, count: 'friends', goal: 1 },
  { kind: 'city_school', level: 4, count: 'slept', goal: 3 },
  { kind: 'city_fire', level: 4, count: 'skeletons', goal: 8 },
  { kind: 'city_theatre', level: 4, count: 'tales', goal: 3 },
  { kind: 'city_monument', level: 4, count: 'giants', goal: 1 },
];

/** The deeds in plain words, for the parents' page («Зміст гри»). */
export const DEED_ABOUT: Readonly<Record<string, string>> = {
  city_tower: 'полити грядку 3 рази',
  city_bakery: 'приготувати 2 страви на бабусиній кухні',
  city_farm: 'зібрати 3 врожаї з грядки',
  city_fountain: 'протанцювати 60 секунд',
  city_guard: 'здолати 15 Зомбіків',
  city_power: 'здолати 8 Сиреноголових',
  city_barracks: 'двічі захистити місто від монстрів',
  city_post: 'закінчити 2 казки',
  city_hospital: 'здолати 10 Павучків',
  city_station: 'потоваришувати з одним селом',
  city_school: 'проспати 3 ночі',
  city_fire: 'здолати 8 Кістлявчиків',
  city_theatre: 'закінчити 3 казки',
  city_monument: 'здолати велетня',
};

export const deedOf = (kind: string): Deed | undefined => DEEDS.find((d) => d.kind === kind);

/** What of a save the deeds read. */
export interface DeedWorld {
  city: CitySave;
  stats: { danced: number; slept: number };
  defeated: Partial<Record<string, number>>;
  tales: { done: readonly string[] };
  villages: Partial<Record<string, { done: readonly unknown[] }>>;
  boss: { levels: Readonly<Record<string, number>> };
}

/** The counters of a save, as the deeds count them (a village is a friend after its three tasks; a giant's level is one more a win). */
export const deedCounts = (s: DeedWorld): DeedCounts => ({
  ...s.city.counts,
  danced: s.stats.danced,
  zombies: s.defeated.zombie ?? 0,
  sirens: s.defeated.sirenhead ?? 0,
  spiders: s.defeated.spider ?? 0,
  skeletons: s.defeated.skeleton ?? 0,
  tales: s.tales.done.length,
  slept: s.stats.slept,
  friends: Object.values(s.villages).filter((v) => (v?.done.length ?? 0) >= 3).length,
  giants: Object.values(s.boss.levels).reduce((n, level) => n + Math.max(0, level - 1), 0),
});

const LEVEL_WORDS = ['', '', ' другого рівня', ' третього рівня', ' четвертого рівня'];
/** «у місті другого рівня», for the parents' page. */
export const deedLevelWords = (d: Deed): string => LEVEL_WORDS[d.level] ?? '';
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
