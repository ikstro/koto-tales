import { freshCity, normalCity, upgradeCity30, upgradeCity31, type CitySave } from '../content/city';
import { freshBabusia, type BabusiaSave } from '../content/babusia';
import { freshWind, normalWind, type WindSave } from '../content/tornadoes';
import { freshHome, normHome, type HomeSave } from '../content/home';
import { TERRAIN_VERSION, type HeroId, type ItemId, type MonsterKind } from '../contracts';
import { BUILDINGS, KIT_ORDER, type BuildingId } from '../content/buildings';
import type { Difficulty } from '../content/difficulty';
import { DJ_FIRST_SONG } from '../content/music';
import type { TaskKind } from '../content/progress';
import type { CastleSave } from '../content/castles';
import { freshTales, normalTales, PROLOGUE, TALES, type TalesSave } from '../content/tales';
import { freshKitchen, type KitchenSave } from '../content/recipes';
import { freshNews, type NewsSave } from '../content/news';
import { freshChess, type ChessSave } from '../content/chess';
import { LATEST_RELEASE } from '../content/whatsNew';
import type { VillageSave } from '../content/villages';
import type { Race } from '../world/villages';
import type { BossKind } from './bossLogic';
import { homeChunks } from './explore';

/**
 * Everything a tablet remembers between sessions. Each device keeps its own
 * save, so Льоша and Соломія each have their own world progress.
 *
 * A save is never thrown away: old versions go through MIGRATIONS, and the
 * last save that loaded fine is kept as a spare copy.
 */
export interface SaveData {
  city: CitySave;
  /** Gift guard, flight fuel and remaining encounter wait survive restarting. */
  wind: WindSave;
  v: number;
  /** The dishes cooked at least once: their pages in the book of recipes. */
  recipes: string[];
  /** The pantry kitchen: facts told, own dishes cooked (content/recipes.ts). */
  kitchen: KitchenSave;
  /** The monster news on the grandmothers' TV (content/news.ts). */
  news: NewsSave;
  /** The last «Що нового» release this save has seen (content/whatsNew.ts). */
  whatsNew: number;
  /** The chess kingdom: the king met, his tasks, the chest, the daily puzzles (content/chess.ts). */
  chess: ChessSave;
  /** Бабуся: where her house stands, the meadows she left, the day of her last gift (content/babusia.ts). */
  babusia: BabusiaSave;
  /** The heroes' home life: Сірко, the aquarium, the garden beds, the postbox, the guests (content/home.ts). */
  home: HomeSave;
  /** Terrain generator version the edits were made against. */
  terrainV: number;
  seed: number;
  hero: HeroId;
  coins: number;
  inv: Partial<Record<ItemId, number>>;
  /** Album stickers: item ids, and `m:<kind>` for monsters. */
  found: string[];
  /** Pickups already collected, keyed by place: `x,z:item`. */
  picked: string[];
  edits: Record<string, number>;
  /** Time of day, 0..1. */
  time: number;
  /** House min corner, set once the house is built. */
  house: [number, number, number] | null;
  /** The blueprint version of the house standing there (content/house.ts HOUSE_VERSION; 0 = not built). An older one is rebuilt on load. */
  houseV: number;
  /** One-off lines already spoken (tutorial tips, milestones). */
  said: string[];
  /** Chosen in the pause menu. */
  difficulty: Difficulty;
  /** Monsters defeated, per kind (the HUD counter shows the total). */
  defeated: Partial<Record<MonsterKind, number>>;
  soundOn: boolean;
  /** Map chunks the child has seen, as "cx,cz" (16×16 blocks each); the rest of the map is under clouds. */
  explored: string[];
  /** In-game days lived (+1 every morning while playing). */
  day: number;
  /** The giant that is up (systems/bossLogic.ts): where it lives, how hurt it is, when it was beaten. */
  boss: BossSave;
  /** Buildings left in the kit box (the lantern never runs out and is not counted). */
  kit: Partial<Record<BuildingId, number>>;
  /** Buildings standing in the world. */
  placed: PlacedBuilding[];
  /** The kit box's endless goal. */
  progress: ProgressSave;
  /** The field end of the home portal (where it stands, the way it faces); null until the first jump home. */
  portal: { x: number; y: number; z: number; yaw: number } | null;
  /** Totals that only grow; tasks count from them (`danced` in seconds). */
  stats: { coins: number; slept: number; danced: number };
  /** Lighthouses (world/landmarks.ts ids) that have been lit at least once. */
  lit: string[];
  /** The DJ console's song (an index into content/music.ts SONG_IDS); the speakers play their own. */
  song: number;
  /** The four villages: met, tasks done, the one under way, nights in the guest house. */
  villages: Partial<Record<Race, VillageSave>>;
  /** The four castles: met, tasks done, the one under way, the chest opened. */
  castles: Partial<Record<Race, CastleSave>>;
  /** Buildings raised by the kit's rewards (content/upgrades.ts): level 1..3. */
  upgrades: Partial<Record<BuildingId, number>>;
  /** The tales (content/tales.ts): the one under way, its step, the ones done. */
  tales: TalesSave;
  /** Artifacts found (content/artifacts.ts ids): their lasting powers are on. */
  artifacts: string[];
  /** Companions walking with the party (content/companions.ts ids). */
  companions: string[];
  /** The weather now: 0 sun, 1 rain, 2 snow, 3 rainbow (content/weather.ts). */
  weather: number;
  /** Flowers the magic can planted, as [x, z]; the oldest wilt when there are too many. */
  planted: [number, number][];
  /** The last morning a pie oven baked. */
  ovenDay: number;
}

/** A building put up from the kit: footprint min corner, the height its floor stands on, quarter turns. */
export interface PlacedBuilding {
  uid?: string;
  id: BuildingId;
  x: number;
  y: number;
  z: number;
  rot: number;
  /** A battery's store (sparks × seconds). */
  charge?: number;
}

export interface ProgressSave {
  /** Rewards already given = levels done. */
  level: number;
  /** The task being worked on and the counter's value when it began (null: take it on the next frame). */
  kind: TaskKind;
  start: number | null;
  /** Reward ids given, in order (content/progress.ts). */
  got: string[];
}

export interface BossSave {
  /** Which giant is up now; after every defeat either one comes back by chance. */
  kind: BossKind;
  /** Each giant's own count: 1 at first, +1 each time that one comes back (bigger and tougher). */
  levels: Record<BossKind, number>;
  /** Centre of its lair; null until it is first placed. */
  site: [number, number] | null;
  /** Health left; null = full. */
  hp: number | null;
  /** Bait spots ("x,y,z") that cracked its armour: lanterns by the Eater, fish by the lake monster. */
  baits: string[];
  /** `day` it was beaten; null while it lives. It comes back 3 days later. */
  defeatedDay: number | null;
  /** The lair whose ground is eaten (stone and pits), until it grows back. */
  eatenAt?: [number, number] | null;
  /** Ground bites taken on this visit (capped per level). */
  bites?: number;
}

export const freshBoss = (): BossSave => ({ kind: 'eater', levels: { eater: 1, nessie: 1, verity: 1 }, site: null, hp: null, baits: [], defeatedDay: null, eatenAt: null, bites: 0 });

export const freshKit = (): SaveData['kit'] => Object.fromEntries(KIT_ORDER.flatMap((id) => (BUILDINGS[id].count === null ? [] : [[id, BUILDINGS[id].count]])));
export const freshProgress = (): ProgressSave => ({ level: 0, kind: 'monsters', start: null, got: [] });

export const SAVE_VERSION = 33;
export const WORLD_SEED = 20261128;
const KEY = 'koto-tales-save';
const SPARE = 'koto-tales-save-spare';
const LEGACY_KEY = 'koto-tales-save-v1';
/** The story before the last «Почати знову», kept aside in case it was a mistake. */
const BEFORE_RESTART = 'koto-tales-save-before-restart';

export function freshSave(): SaveData {
  return {
    v: SAVE_VERSION,
    city: freshCity(),
    wind: freshWind(),
    babusia: freshBabusia(),
    home: freshHome(),
    weather: 0,
    planted: [],
    ovenDay: -1,
    terrainV: TERRAIN_VERSION,
    seed: WORLD_SEED,
    hero: 'lyosha',
    coins: 0,
    inv: {},
    found: [],
    recipes: [],
    kitchen: freshKitchen(),
    news: freshNews(),
    whatsNew: LATEST_RELEASE,
    chess: freshChess(),
    picked: [],
    edits: {},
    time: 0.03,
    house: null,
    houseV: 0,
    said: [],
    difficulty: 'normal',
    defeated: {},
    soundOn: true,
    explored: [],
    day: 0,
    boss: freshBoss(),
    kit: freshKit(),
    placed: [],
    progress: freshProgress(),
    portal: null,
    stats: { coins: 0, slept: 0, danced: 0 },
    lit: [],
    song: DJ_FIRST_SONG,
    villages: {},
    castles: {},
    upgrades: {},
    tales: freshTales(),
    artifacts: [],
    companions: [],
  };
}

type Raw = Record<string, unknown>;

/** MIGRATIONS[n] turns a version-n save into version n+1. */
const MIGRATIONS: Record<number, (d: Raw) => Raw> = {
  1: (d) => ({
    ...d,
    v: 2,
    terrainV: 1,
    // v1 keyed pickups by chunk + index, which breaks as soon as item weights change.
    picked: [],
    said: [...((d.said as string[]) ?? []), ...((d.coinMilestones as number[]) ?? []).map((n) => `coins_${n}`)],
  }),
  // v3: difficulty, defeated-monster counts and the sound switch. Monsters
  // already in the album count as one each, so the counter never starts below
  // what the child has seen.
  2: (d) => {
    const defeated: Record<string, number> = {};
    for (const f of (d.found as string[]) ?? []) if (f.startsWith('m:')) defeated[f.slice(2)] = 1;
    return { ...d, v: 3, difficulty: 'normal', defeated, soundOn: true };
  },
  // v4: the map. The 5×5 chunks around the house are known from the start.
  3: (d) => ({ ...d, v: 4, explored: homeChunks((d.house as [number, number, number] | null) ?? null) }),
  // v5: the day counter and the first boss, waiting at level 1 (its lair is placed on the next start).
  4: (d) => ({ ...d, v: 5, day: 0, boss: freshBoss() }),
  // v6: the kit of buildings replaces the bricks and the pickaxe (bricks already built stay in
  // the world). The first task counts from where the save is now; coins so far are the total.
  5: (d) => {
    const rest = { ...d };
    delete rest.buildBlock;
    return { ...rest, v: 6, kit: freshKit(), placed: [], progress: freshProgress(), portal: null, stats: { coins: (d.coins as number) ?? 0, slept: 0 } };
  },
  // v7: power and lighthouses. The world moved (no sea, rivers: TERRAIN_VERSION 2); buildings
  // that now stand in water go back to the kit when the game starts (systems/kit.ts).
  6: (d) => ({ ...d, v: 7, lit: [] }),
  // v8: the disco — dancing is counted, the DJ's song is kept.
  7: (d) => ({ ...d, v: 8, stats: { ...(d.stats as object), danced: 0 }, song: 0 }),
  // v9: the villages (TERRAIN_VERSION 3 flattens their squares; buildings standing there go back to the kit).
  8: (d) => ({ ...d, v: 9, villages: {} }),
  // v10: the castles (TERRAIN_VERSION 4 flattens their squares; buildings standing there go back to the kit).
  9: (d) => ({ ...d, v: 10, castles: {} }),
  // v11: food, swings, the power station and upgrades (nothing raised yet).
  10: (d) => ({ ...d, v: 11, upgrades: {} }),
  // v12: the tales. A story already under way skips the prologue (it teaches the first steps):
  // the first letter or dream comes next.
  11: (d) => ({ ...d, v: 12, tales: { ...freshTales(), done: [PROLOGUE] } }),
  // v13: artifacts and companions (none found or met yet).
  12: (d) => ({ ...d, v: 13, artifacts: [], companions: [] }),
  // v14: the big house with the kitchen. The house standing in the save is the first (9×7) one:
  // systems/house.ts pulls it down and puts the new one up around the same centre.
  13: (d) => ({ ...d, v: 14, houseV: d.house ? 1 : 0 }),
  // v15: the second boss («Шелохмаське чудовисько»). The one that was up stays up (the Eater);
  // each giant keeps its own level from now on, and its baits are its own lanterns/fish.
  14: (d) => {
    const b = (d.boss as Raw) ?? {};
    const level = typeof b.level === 'number' ? b.level : 1;
    const boss: Raw = { ...b, kind: 'eater', levels: { eater: level, nessie: 1 }, baits: (b.lanterns as string[]) ?? [] };
    delete boss.level;
    delete boss.lanterns;
    return { ...d, v: 15, boss };
  },
  // v16: Бабуся. She comes with the next letter, once the prologue is done.
  15: (d) => ({ ...d, v: 16, babusia: freshBabusia(), weather: 0, planted: [], ovenDay: -1 }),
  // v17: two hostesses. Юля stays at home until the next move; a tale of Оля's already under way brings her at once.
  16: (d) => {
    const cur = (d.tales as { cur?: string | null } | undefined)?.cur;
    const host = TALES.find((t) => t.id === cur)?.host ?? 'yulia';
    return { ...d, v: 17, babusia: { ...(d.babusia as object), host, noted: true, told: true } };
  },
  // v18: the kitchen at the grandmothers'.
  17: (d) => ({ ...d, v: 18, recipes: [], babusia: { ...(d.babusia as object), pantryDay: -1 } }),
  // v19: the house moves every night. A move saved half-way lands on the save's day, nobody aboard.
  18: (d) => {
    const b = d.babusia as { moving?: unknown } | undefined;
    if (!b || !b.moving || typeof b.moving !== 'object') return { ...d, v: 19 };
    const day = typeof d.day === 'number' ? d.day : 0;
    return { ...d, v: 19, babusia: { ...b, moving: { ...(b.moving as object), day, aboard: false } } };
  },
  // v20: home life (Сірко's bowl, the aquarium, the garden bed, the postbox, guests); one garden bed in every kit.
  19: (d) => {
    const kit = (d.kit ?? {}) as Record<string, number>;
    return { ...d, v: 20, home: freshHome(), kit: { ...kit, garden: (kit.garden ?? 0) + 1 } };
  },
  // v21: the pantry kitchen (free mixing, own dishes) and the monster news on her TV.
  20: (d) => ({ ...d, v: 21, kitchen: freshKitchen(), news: freshNews() }),
  // v22: «Що нового» — a save from before shows everything new since the nightly flight.
  21: (d) => ({ ...d, v: 22, whatsNew: 0 }),
  // v23: the chess kingdom (TERRAIN_VERSION 5 flattens its square; buildings standing there go back to the kit).
  22: (d) => ({ ...d, v: 23, chess: freshChess() }),
  23: (d) => ({ ...d, v: 24, wind: freshWind() }),
  24: (d) => ({ ...d, v: 25, wind: normalWind(d.wind) }),
  25: (d) => ({ ...d, v: 26, wind: normalWind(d.wind) }),
  26: (d) => ({ ...d, v: 27, wind: normalWind(d.wind) }),
  28: (d) => ({ ...d, v: 29, city: freshCity() }),
  29: (d) => ({ ...d, v: 30, tales: normalTales(d.tales) }),
  27: (d) => ({ ...d, v: 28, wind: normalWind(d.wind) }),
  // v31: the town by the road (roads as tiles, the restaurant, no pipes): content/city.ts upgradeCity30.
  30: (d) => ({ ...upgradeCity30(d), v: 31 }),
  // v32: the town grows (wishes, levels, deeds, work): content/city.ts upgradeCity31.
  31: (d) => ({ ...upgradeCity31(d), v: 32 }),
  // v33: the third giant, Веріті (a ball by day, a giant by night). The one that is up stays up; it has not come yet.
  32: (d) => {
    const b = (d.boss as Raw) ?? {};
    return { ...d, v: 33, boss: { ...b, levels: { ...((b.levels as object) ?? {}), verity: 1 } } };
  },
};

export function migrate(raw: Raw): SaveData {
  let d = raw;
  let v = typeof d.v === 'number' ? d.v : 1;
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`no migration from save v${v}`);
    d = step(d);
    v = d.v as number;
  }
  const slice = <T extends object>(fresh: T, raw: unknown): T => ({ ...fresh, ...(raw && typeof raw === 'object' ? raw : {}) });
  return { ...freshSave(), ...d, tales: normalTales(d.tales), city: normalCity(d.city), wind: normalWind(d.wind), home: normHome(d.home), kitchen: slice(freshKitchen(), d.kitchen), news: slice(freshNews(), d.news), chess: slice(freshChess(), d.chess) } as SaveData;
}

/**
 * When the terrain generator changed, natural ground moved under old edits.
 * Kept: everything built by the child and the house; dropped: holes dug into
 * the old ground, which would now float in the air.
 */
export function reconcileTerrain(d: SaveData, isBuilt: (id: number) => boolean): SaveData {
  if (d.terrainV === TERRAIN_VERSION) return d;
  const edits: Record<string, number> = {};
  for (const [k, id] of Object.entries(d.edits)) if (id !== 0 && isBuilt(id)) edits[k] = id;
  return { ...d, edits, terrainV: TERRAIN_VERSION };
}

function read(key: string): SaveData | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  return migrate(JSON.parse(raw) as Raw);
}

export function loadSave(): SaveData {
  try {
    const main = read(KEY) ?? read(LEGACY_KEY);
    if (main) {
      localStorage.setItem(SPARE, JSON.stringify(main));
      return main;
    }
  } catch (e) {
    console.warn('[save] main save unreadable, trying the spare', e);
    try {
      const spare = read(SPARE);
      if (spare) return spare;
    } catch {
      // fall through to a fresh game
    }
  }
  return freshSave();
}

/** The save as it is stored, untouched (?savefile=1). */
export function saveFileText(): string | null {
  try {
    return localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage full or blocked: the game keeps running, progress just isn't kept.
  }
}

/** A new story on the same world: everything starts over but sound and difficulty. */
export function restartSave(old: SaveData): SaveData {
  return { ...freshSave(), difficulty: old.difficulty, soundOn: old.soundOn };
}

/** «Почати знову»: writes a new story and keeps the old one aside (BEFORE_RESTART). */
export function startOver(old: SaveData): void {
  try {
    localStorage.setItem(BEFORE_RESTART, JSON.stringify(old));
    // the spare must not bring the old story back
    localStorage.removeItem(SPARE);
  } catch {
    // storage blocked: the new story still starts, it just isn't kept
  }
  writeSave(restartSave(old));
}

/** Asks the browser not to evict our storage when the tablet runs low on space. */
export function persistStorage(): void {
  void navigator.storage?.persist?.().catch(() => undefined);
}
