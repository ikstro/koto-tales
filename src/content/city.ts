/**
 * The town (DESIGN.md «Town»). Pure rules: every hand-over, portion, meal and coin changes one saved
 * snapshot, so nothing can be paid twice or lost on a reload. A town begins with its hall; what stands
 * by a road that leads to the hall works (content/townRoads.ts). Townsfolk come by themselves into a
 * free place of a house on the road, eat at the restaurant and leave coins in its jar; some of them
 * work (a cook, a shopkeeper, a baker, a farmer, a guard). Their wishes (content/townWishes.ts) light
 * the hall's joy ring, a full ring raises the town's level, and deeds (content/townDeeds.ts) open
 * new kinds of buildings.
 */
import { ITEMS, type ItemId } from './items';
import { OWN_DISHES, PRODUCTS, RECIPES, RECIPE_ORDER, canCook, surpriseOf, type RecipeCard } from './recipes';
import { tileCentre, tileKey, validTile } from './townRoads';

export const CITY_KINDS = [
  'city_hall', 'city_house', 'city_restaurant', 'city_well', 'city_tower', 'city_road', 'city_shop', 'city_bakery', 'city_farm', 'city_fountain', 'city_guard',
  // the big town (step 4)
  'city_power', 'city_barracks', 'city_post', 'city_hospital', 'city_station', 'city_school', 'city_fire', 'city_theatre', 'city_monument', 'city_bench', 'city_flag',
] as const;
export type CityKind = (typeof CITY_KINDS)[number];
export const isCity = (id: string): id is CityKind => (CITY_KINDS as readonly string[]).includes(id);
/** The road is ground cover, not a building: it has no instance of its own. */
export type CityThing = Exclude<CityKind, 'city_road'>;
const isThing = (id: unknown): id is CityThing => typeof id === 'string' && isCity(id) && id !== 'city_road';

export type Stock = Partial<Record<ItemId, number>>;

export const CITY = {
  /** A town's ground: this far around its hall. */
  radius: 48,
  /** How many towns there may be, and how far apart their halls stand (their grounds never meet). */
  towns: 3,
  apart: 96,
  /** Road tiles a town may have. */
  roads: 300,
  /** Houses and townsfolk a town may have, and how many walk about at once (the rest are at home). */
  houses: 4,
  residents: 20,
  walkers: 8,
  /** Different looks of a townsperson (assets/parts/townsfolk.ts). */
  looks: 12,
  /** Seconds between two newcomers. */
  arrive: 20,
  /** A restaurant's pantry (more per level), and how many ready portions it keeps before the cook rests. */
  capacity: 36,
  capacityStep: 12,
  dishes: 12,
  /** Seconds: between a townsperson's meals, at the table, at the stove. */
  mealSeconds: 60,
  eatSeconds: 5,
  jobSeconds: 8,
  portions: 3,
  /** The coin jar: how much it holds (a full jar closes the restaurant until it is emptied), and from where it asks to be emptied. */
  jar: 60,
  jarShow: 20,
  /** The most buildings of the town a save holds. */
  things: 64,
  /** Studs of the hall's joy ring; a full ring raises the town's level. */
  joy: 8,
  /** Coins for a full ring at the highest level. */
  joyCoins: 20,
  /** A bun at the bakery: seconds at its window, coins into its jar. */
  snackSeconds: 3,
  snackPrice: 1,
  /** Coins a guard's win puts into the tower's box. */
  guardCoins: 2,
  /** The barracks: its soldiers (one more at its first level), and seconds between a soldier's blows (faster at its second). */
  soldiers: 3,
  soldierEvery: 1,
  soldierFast: 0.7,
  /** Coins more for a granted wish in a town whose school works. */
  schoolCoins: 3,
  /** Seconds of the theatre's show, and of the town's festival. */
  show: 12,
  festival: 25,
} as const;

/**
 * A town's levels (DESIGN.md «Town»): how many people it holds, and what a house needs to take
 * someone new — water from level 2, light from level 3, fun from level 4.
 */
export const LEVELS: readonly { residents: number; water: boolean; light: boolean; fun: boolean }[] = [
  { residents: 4, water: false, light: false, fun: false },
  { residents: 8, water: true, light: false, fun: false },
  { residents: 14, water: true, light: true, fun: false },
  { residents: 20, water: true, light: true, fun: true },
];
export const levelOf = (t: Pick<Town, 'level'>) => LEVELS[Math.min(LEVELS.length, Math.max(1, t.level)) - 1];

/** Every line of the town (the registry checks them; a line without its card is not said). */
export const CITY_LINES = [
  'first_city_hall', 'first_city_house', 'first_city_restaurant', 'first_city_well', 'first_city_tower', 'first_city_road',
  'city_ready', 'city_need_hall', 'city_need_road', 'city_far', 'city_wait', 'city_buy', 'city_no_coins',
  'city_basket', 'city_basket_empty', 'city_cooked', 'city_jar', 'city_upgrade', 'city_water', 'city_no_water', 'city_changed',
  'town_hello_m', 'town_hello_f', 'town_arrive_m', 'town_arrive_f', 'town_hungry_m', 'town_hungry_f', 'town_yum_m', 'town_yum_f',
  'town_home_m', 'town_home_f', 'town_cook_thanks', 'town_cook_need', 'new_city2',
  // step 2: wishes, the joy ring, levels, deeds, work
  'first_city_shop', 'first_city_bakery', 'first_city_farm', 'first_city_fountain', 'first_city_guard',
  'wish_bring_m', 'wish_bring_f', 'wish_place_m', 'wish_place_f', 'wish_defeat_m', 'wish_defeat_f', 'wish_defend_m', 'wish_defend_f',
  'wish_music_m', 'wish_music_f', 'wish_thanks_m', 'wish_thanks_f', 'wish_first', 'wish_wave', 'wish_wave_done',
  'town_joy', 'town_level_2', 'town_level_3', 'town_ring',
  'deed_city_tower', 'deed_city_bakery', 'deed_city_farm', 'deed_city_fountain', 'deed_city_guard', 'deed_done',
  'town_need_worker', 'town_need_water', 'town_alarm', 'town_shop', 'town_shop_empty', 'town_keeper', 'town_baker', 'town_farmer', 'town_guard',
  'town_bakery_gift', 'town_farm_gift', 'town_guard_box', 'town_fountain', 'town_fountain_dry', 'new_city3',
  // step 3: several towns
  'town_new_hall', 'city_hall_close', 'new_city4',
  // step 4: the big town
  'first_city_power', 'first_city_barracks', 'first_city_post', 'first_city_hospital', 'first_city_station', 'first_city_school', 'first_city_fire',
  'first_city_theatre', 'first_city_monument', 'first_city_bench', 'first_city_flag', 'deed_city_power', 'deed_city_barracks', 'deed_city_post',
  'deed_city_hospital', 'deed_city_station', 'deed_city_school', 'deed_city_fire', 'deed_city_theatre', 'deed_city_monument', 'town_level_4',
  'town_need_light', 'town_need_fun', 'town_light_on', 'town_power_on', 'town_power_off', 'town_festival', 'town_postman',
  'town_post_mail', 'town_doctor', 'town_teacher', 'town_fireman', 'town_actor', 'town_show', 'town_soldier',
  'town_soldier_back', 'town_barracks_box', 'town_train', 'town_train_none', 'town_monument', 'album_town', 'new_city5',
] as const;

/** Coins for one more of a building at the hall (the road is free and never runs out). */
export const CITY_PRICES: Record<CityKind, number> = {
  city_hall: 0, city_house: 48, city_restaurant: 40, city_well: 24, city_tower: 24, city_road: 0,
  city_shop: 30, city_bakery: 45, city_farm: 45, city_fountain: 36, city_guard: 50,
  city_power: 60, city_barracks: 70, city_post: 50, city_hospital: 60, city_station: 80, city_school: 55, city_fire: 55, city_theatre: 70, city_monument: 100,
  city_bench: 8, city_flag: 10,
};
/** How many of each the child may own. */
export const CITY_MOST: Partial<Record<CityKind, number>> = { city_house: CITY.houses, city_restaurant: 2, city_well: 2, city_tower: 2, city_shop: 1, city_bakery: 1, city_farm: 1, city_fountain: 1, city_guard: 2, city_bench: 6, city_flag: 6 };
/** Kinds the hall sells from the first day; the others are opened by deeds (content/townDeeds.ts). */
export const CITY_OPEN: readonly CityThing[] = ['city_hall', 'city_house', 'city_restaurant', 'city_well', 'city_shop', 'city_bench', 'city_flag'];
/** Who works where: a place of work is open only while one of the townsfolk works in it. */
export type Job = 'cook' | 'keeper' | 'baker' | 'farmer' | 'guard' | 'postman' | 'doctor' | 'teacher' | 'fireman' | 'actor';
export const JOBS: Partial<Record<CityThing, Job>> = {
  city_restaurant: 'cook', city_shop: 'keeper', city_bakery: 'baker', city_farm: 'farmer', city_guard: 'guard',
  city_post: 'postman', city_hospital: 'doctor', city_school: 'teacher', city_fire: 'fireman', city_theatre: 'actor',
};
/** Small things for coins that need no road and no worker: they only make the town prettier. */
export const DECOR: readonly CityThing[] = ['city_bench', 'city_flag', 'city_monument'];
export const isDecor = (kind: string): boolean => (DECOR as readonly string[]).includes(kind);
/** What the shop pays for things found in the world. */
export const SELL_PRICES: Partial<Record<ItemId, number>> = {
  flower_yellow: 1, flower_blue: 1, mushroom_red: 1, feather: 2,
  crystal_red: 4, crystal_blue: 4, crystal_green: 4, crystal_yellow: 6, crystal_purple: 6,
};
/** What the farm's basket holds each morning: an egg and two vegetables. */
export const FARM_BASKET: readonly ItemId[] = ['egg', 'carrot', 'potato'];
/** What the bakery bakes for the party each morning. */
export const BAKERY_GIFT: ItemId = 'babusia_pie';
export const CITY_GARDEN_PRICE = 16;
export const CITY_GARDENS = 12;
export const PRODUCT_PRICES: Record<string, number> = { apple: 3, cherry: 4, potato: 3, carrot: 3, mushroom_brown: 4, honey: 5, egg: 4 };
/** What the first town comes with (once, with a few products to cook). */
export const CITY_START: Partial<Record<CityKind, number>> = { city_hall: 1, city_house: 1, city_restaurant: 1, city_well: 1, city_shop: 1 };
export const CITY_START_FOOD: readonly ItemId[] = ['carrot', 'potato', 'apple'];
/** Coins for one more level of a house (a place more), a restaurant (a seat more, a bigger pantry) or a tower (water further). */
export const UPGRADES: readonly number[] = [30, 60];

export interface CityJob {
  dish: ItemId;
  /** The products it took (a save from the stove gives them back if the dish no longer exists). */
  used: ItemId[];
  left: number;
}
export interface CityObject {
  uid: string;
  kind: CityThing;
  level: number;
  /** A restaurant's pantry: products and ready portions. */
  stock: Stock;
  job: CityJob | null;
  /** Coins waiting in a restaurant's or a bakery's jar, or in a guard tower's box. */
  jar: number;
  /** The day its morning gift was last taken (a bakery, a farm) or it last cheered the town (a fountain). */
  day: number;
}
export interface Meal {
  at: string;
  dish: ItemId;
  left: number;
  seat: number;
}
export interface Resident {
  id: number;
  home: string;
  look: number;
  /** Seconds since the last meal. */
  hunger: number;
  meal: Meal | null;
  /** The place they work in (its instance), or null. */
  job: string | null;
}
export type WishKind = 'bring' | 'place' | 'defeat' | 'defend' | 'music';
/** What one of the townsfolk asks for, shown as a picture over their head (content/townWishes.ts). */
export interface Wish {
  id: number;
  /** The townsperson who asks. */
  who: number;
  kind: WishKind;
  /** bring: the thing; place: the building; defeat: the monster; otherwise ''. */
  what: string;
  goal: number;
  have: number;
}
export interface Town {
  id: number;
  /** Its hall's instance (standing or packed); the town sleeps while the hall is packed. */
  hall: string | null;
  /** Where the hall stood last. */
  x: number;
  z: number;
  level: number;
  joy: number;
  roads: number[];
  residents: Resident[];
  nextResident: number;
  wishes: Wish[];
  /** Wishes made so far (what the next one is comes from it), and seconds of town life until the next. */
  wished: number;
  wishIn: number;
}
export interface CitySave {
  unlocked: boolean;
  next: number;
  objects: Record<string, CityObject>;
  /** Instances in the kit box: they keep their level, pantry and jar. */
  packed: string[];
  earned: number;
  spent: number;
  towns: Town[];
  /** Halls given so far: the first set's, then one for a town of level 2 and one for a town of level 3. */
  halls: number;
  /** Kinds of buildings the hall sells. */
  open: CityThing[];
  /** Deeds under way: the counter's value when the deed appeared. */
  deeds: Partial<Record<CityThing, number>>;
  /** Counted for deeds from the day the town began (`waves`: defences of a town beaten off). */
  counts: { watered: number; harvests: number; cooked: number; waves: number };
}

export const freshCity = (): CitySave => ({ unlocked: false, next: 1, objects: {}, packed: [], earned: 0, spent: 0, towns: [], halls: 0, open: [...CITY_OPEN], deeds: {}, counts: { watered: 0, harvests: 0, cooked: 0, waves: 0 } });
export const freshTown = (id: number): Town => ({ id, hall: null, x: 0, z: 0, level: 1, joy: 0, roads: [], residents: [], nextResident: 1, wishes: [], wished: 0, wishIn: 30 });
const WISH_KINDS: readonly WishKind[] = ['bring', 'place', 'defeat', 'defend', 'music'];
const holdsCoins = (kind: CityThing): boolean => kind === 'city_restaurant' || kind === 'city_bakery' || kind === 'city_guard' || kind === 'city_barracks';

const amount = (v: unknown, max = 1000000): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);
const real = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
const isItem = (id: unknown): id is ItemId => typeof id === 'string' && id in ITEMS;

function normalStock(raw: unknown): Stock {
  const stock: Stock = {};
  if (raw && typeof raw === 'object') for (const [id, n] of Object.entries(raw)) if (isItem(id) && amount(n, 999) > 0) stock[id] = amount(n, 999);
  return stock;
}

/** A save's town as the game can trust it: unknown kinds, broken numbers and dangling ids are dropped. */
export function normalCity(raw: unknown): CitySave {
  const s = freshCity();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Partial<CitySave>;
  s.unlocked = r.unlocked === true;
  s.next = Math.max(1, amount(r.next));
  for (const [uid, o] of Object.entries(r.objects ?? {}).slice(0, CITY.things * 2)) {
    if (!o || !isThing(o.kind) || !/^city-\d+$/.test(uid)) continue;
    const job = o.job && isDish(o.job.dish) ? { dish: o.job.dish, used: (Array.isArray(o.job.used) ? o.job.used : []).filter(isItem).slice(0, 3), left: real(o.job.left, CITY.jobSeconds) } : null;
    s.objects[uid] = { uid, kind: o.kind, level: amount(o.level, UPGRADES.length), stock: o.kind === 'city_restaurant' ? normalStock(o.stock) : {}, job: o.kind === 'city_restaurant' ? job : null, jar: holdsCoins(o.kind) ? amount(o.jar, CITY.jar) : 0, day: amount(o.day) };
    s.next = Math.max(s.next, Number(uid.slice(5)) + 1);
  }
  s.packed = [...new Set((Array.isArray(r.packed) ? r.packed : []).filter((id) => !!s.objects[id]))];
  s.earned = amount(r.earned);
  s.spent = amount(r.spent);
  s.open = [...new Set([...CITY_OPEN, ...(Array.isArray(r.open) ? r.open : []).filter(isThing)])];
  for (const [kind, start] of Object.entries(r.deeds ?? {})) if (isThing(kind) && !s.open.includes(kind)) s.deeds[kind] = amount(start);
  s.counts = { watered: amount(r.counts?.watered), harvests: amount(r.counts?.harvests), cooked: amount(r.counts?.cooked), waves: amount(r.counts?.waves) };
  for (const t of (Array.isArray(r.towns) ? r.towns : []).slice(0, 3)) {
    if (!t || typeof t !== 'object') continue;
    const town = freshTown(s.towns.length + 1);
    town.hall = typeof t.hall === 'string' && s.objects[t.hall]?.kind === 'city_hall' ? t.hall : null;
    town.x = Number.isFinite(t.x) ? t.x : 0;
    town.z = Number.isFinite(t.z) ? t.z : 0;
    town.level = Math.max(1, amount(t.level, LEVELS.length));
    town.joy = amount(t.joy, CITY.joy - 1);
    town.roads = [...new Set((Array.isArray(t.roads) ? t.roads : []).filter(validTile))].slice(0, CITY.roads);
    const renumbered = new Map<number, number>();
    for (const x of (Array.isArray(t.residents) ? t.residents : []).slice(0, CITY.residents)) {
      if (!x || s.objects[x.home]?.kind !== 'city_house') continue;
      const m = x.meal;
      const eatsAt = m ? s.objects[m.at]?.kind : undefined;
      const meal = m && (eatsAt === 'city_restaurant' || eatsAt === 'city_bakery') && isDish(m.dish) ? { at: m.at, dish: m.dish, left: real(m.left, CITY.eatSeconds), seat: amount(m.seat, 3) } : null;
      const work = typeof x.job === 'string' ? s.objects[x.job] : undefined;
      // one worker a place
      const job = work && JOBS[work.kind] && !town.residents.some((y) => y.job === work.uid) ? work.uid : null;
      // a wish finds its asker again by the number they had in the save
      renumbered.set(x.id, town.residents.length + 1);
      town.residents.push({ id: town.residents.length + 1, home: x.home, look: amount(x.look, CITY.looks - 1), hunger: real(x.hunger, CITY.mealSeconds), meal, job });
    }
    town.nextResident = Math.max(town.residents.length + 1, amount(t.nextResident));
    for (const w of Array.isArray(t.wishes) ? t.wishes : []) {
      if (town.wishes.length >= 3) break;
      if (!w || !WISH_KINDS.includes(w.kind) || typeof w.what !== 'string') continue;
      const who = renumbered.get(w.who);
      if (who === undefined || town.wishes.some((v) => v.who === who)) continue;
      const goal = Math.max(1, amount(w.goal, 99));
      town.wishes.push({ id: town.wishes.length + 1, who, kind: w.kind, what: w.what, goal, have: Math.min(goal, real(w.have, 99)) });
    }
    town.wished = amount(t.wished);
    town.wishIn = real(t.wishIn, 600);
    s.towns.push(town);
  }
  // a save from before several towns has been given one hall
  s.halls = s.unlocked ? Math.max(1, Math.min(CITY.towns, amount(r.halls))) : 0;
  return s;
}

export interface Wallet {
  coins: number;
  inv: Stock;
  city: CitySave;
}

export function newCityObject(s: CitySave, kind: CityThing): CityObject {
  const uid = `city-${s.next++}`;
  const o: CityObject = { uid, kind, level: 0, stock: {}, job: null, jar: 0, day: 0 };
  s.objects[uid] = o;
  return o;
}

/** The town a point belongs to (inside its ground), nearest hall first. */
export function townAt(s: CitySave, x: number, z: number, extra = 0): Town | null {
  let best: Town | null = null;
  let bestD = Infinity;
  for (const t of s.towns) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d <= CITY.radius + extra && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** The hall is put up: the town is where it stands now (a first hall begins the town). Roads left outside its ground are let go. */
export function claimHall(s: CitySave, uid: string, x: number, z: number): Town {
  // a hall put up again is its own town, moved; a new hall begins a new town
  let town = s.towns.find((t) => t.hall === uid) ?? s.towns.find((t) => t.hall === null);
  if (!town) {
    town = freshTown(s.towns.reduce((n, t) => Math.max(n, t.id), 0) + 1);
    s.towns.push(town);
  }
  town.hall = uid;
  town.x = x;
  town.z = z;
  town.roads = town.roads.filter((k) => {
    const [cx, cz] = tileCentre(k);
    return Math.hypot(cx - x, cz - z) <= CITY.radius;
  });
  return town;
}

/** A hall may stand here: no other town's hall is nearer than `CITY.apart` (`uid`: the hall being put up again, if it has stood before). */
export const hallFits = (s: CitySave, uid: string | null, x: number, z: number): boolean =>
  s.towns.every((t) => t.hall === null || t.hall === uid || Math.hypot(t.x - x, t.z - z) >= CITY.apart);

/**
 * Which hall from the box goes up at (x, z): on the ground of a town whose hall is packed, that town's own hall (it wakes
 * there); elsewhere a hall never put up yet when the box has one (a new town begins, no town is moved); otherwise the
 * first packed hall (its town moves here). `inBox`: halls in the kit box. Null: a hall that has never stood.
 */
export function hallToRaise(s: CitySave, inBox: number, x: number, z: number): string | null {
  const packed = s.packed.filter((uid) => s.objects[uid]?.kind === 'city_hall');
  const here = townAt(s, x, z);
  if (here?.hall && packed.includes(here.hall)) return here.hall;
  if (inBox > packed.length) return null;
  return packed[0] ?? null;
}

/** Halls the child may have been given: one; a second once a town is of level 2; a third once a town is of level 3. */
export const hallsAllowed = (s: CitySave): number =>
  s.unlocked ? Math.min(CITY.towns, 1 + (s.towns.some((t) => t.level >= 2) ? 1 : 0) + (s.towns.some((t) => t.level >= 3) ? 1 : 0)) : 0;

/** One more hall is due: it is counted as given, and the caller puts it into the box. */
export function grantHall(s: CitySave): boolean {
  if (s.halls >= hallsAllowed(s)) return false;
  s.halls++;
  return true;
}

/** The colour a town flies, 0 … 2 (its hall's pennant and its mark on the map). */
export const flagOf = (t: Pick<Town, 'id'>): number => (((t.id - 1) % CITY.towns) + CITY.towns) % CITY.towns;

/**
 * A house packed away and put up in another town takes its people along: those of other towns whose
 * home now stands here (`houses`) join this town, without their job, meal or wish. How many moved.
 */
export function moveIn(s: CitySave, t: Town, houses: readonly string[]): number {
  let moved = 0;
  for (const other of s.towns) {
    if (other === t) continue;
    const going = other.residents.filter((r) => houses.includes(r.home));
    if (!going.length) continue;
    other.residents = other.residents.filter((r) => !going.includes(r));
    other.wishes = other.wishes.filter((w) => other.residents.some((r) => r.id === w.who));
    for (const r of going) {
      t.residents.push({ ...r, id: t.residents.reduce((n, x) => Math.max(n, x.id), 0) + 1, job: null, meal: null });
      moved++;
    }
  }
  return moved;
}

export const stockCount = (stock: Stock): number => Object.values(stock).reduce((a, b) => a + (b ?? 0), 0);
export const pantrySize = (o: CityObject): number => CITY.capacity + o.level * CITY.capacityStep;

/** Moves `n` of a thing from one store to another, all or nothing. */
export function transfer(from: Stock, to: Stock, id: ItemId, n: number, capacity: number = CITY.capacity): boolean {
  if (!Number.isInteger(n) || n <= 0 || (from[id] ?? 0) < n || stockCount(to) + n > capacity) return false;
  from[id] = (from[id] ?? 0) - n;
  to[id] = (to[id] ?? 0) + n;
  return true;
}

export function spend(w: Wallet, n: number): boolean {
  if (!Number.isInteger(n) || n < 0 || w.coins < n) return false;
  w.coins -= n;
  w.city.spent += n;
  return true;
}

export function buyProduct(w: Wallet, id: ItemId): boolean {
  const price = PRODUCT_PRICES[id];
  if (!price || !spend(w, price)) return false;
  w.inv[id] = (w.inv[id] ?? 0) + 1;
  return true;
}

export const canUpgrade = (o: CityObject): boolean =>
  o.level < UPGRADES.length && (o.kind === 'city_house' || o.kind === 'city_restaurant' || o.kind === 'city_tower' || o.kind === 'city_barracks');
export const upgradePrice = (o: CityObject): number => UPGRADES[o.level] ?? 0;
export function upgrade(w: Wallet, o: CityObject): boolean {
  if (!canUpgrade(o) || !spend(w, upgradePrice(o))) return false;
  o.level++;
  return true;
}

/** Every recipe's dish, the own stews and the grandmothers' pie and cutlet: what a townsperson eats. */
export function isDish(id: unknown): id is ItemId {
  return isItem(id) && (Object.values(RECIPES).some((r) => r.dish === id) || OWN_DISHES.includes(id) || id === 'babusia_pie' || id === 'babusia_cutlet');
}
/** What the child may hand to the cook: products and ready dishes. */
export const cookTakes = (id: ItemId): boolean => PRODUCTS.includes(id) || isDish(id);

export const dishCount = (o: CityObject): number => (Object.keys(o.stock) as ItemId[]).reduce((n, id) => n + (isDish(id) ? (o.stock[id] ?? 0) : 0), 0);
export const dishesOf = (o: CityObject): ItemId[] => (Object.keys(o.stock) as ItemId[]).filter((id) => isDish(id) && (o.stock[id] ?? 0) > 0);

/**
 * What the cook makes next from the pantry: the first dish of the book it has everything for;
 * otherwise a plain stew from any two products, so nothing handed over is ever wrong.
 */
export function nextDish(stock: Stock): { dish: ItemId; used: ItemId[] } | null {
  for (const id of RECIPE_ORDER) {
    const r: RecipeCard = RECIPES[id];
    if (canCook(r, stock)) return { dish: r.dish, used: [...r.needs] };
  }
  const have: ItemId[] = [];
  for (const id of PRODUCTS) for (let n = 0; n < (stock[id] ?? 0) && have.length < 2; n++) have.push(id);
  return have.length === 2 ? { dish: surpriseOf(have), used: have } : null;
}

/** The cook takes the products of the next dish and starts on it. */
export function startJob(o: CityObject): boolean {
  if (o.kind !== 'city_restaurant' || o.job || dishCount(o) >= CITY.dishes) return false;
  const next = nextDish(o.stock);
  if (!next) return false;
  for (const id of next.used) o.stock[id] = (o.stock[id] ?? 0) - 1;
  o.job = { ...next, left: CITY.jobSeconds };
  return true;
}

/** The stove's clock; the dish it finished (three portions onto the counter), or null. */
export function advanceJob(o: CityObject, dt: number): ItemId | null {
  const j = o.job;
  if (!j) return null;
  j.left = Math.max(0, j.left - dt);
  if (j.left > 0) return null;
  o.stock[j.dish] = (o.stock[j.dish] ?? 0) + CITY.portions;
  o.job = null;
  return j.dish;
}

/** Coins a townsperson leaves for a portion: a book dish by its products, a stew or a gift dish a little. */
export const mealPrice = (id: ItemId): number => {
  const r = Object.values(RECIPES).find((x) => x.dish === id);
  return r ? Math.ceil(r.needs.reduce((n, p) => n + (PRODUCT_PRICES[p] ?? 3), 0) / CITY.portions) + 1 : 2;
};

/** How many live in a house: two, one more per level, one more with water. */
export const places = (o: CityObject, water: boolean): number => 2 + o.level + (water ? 1 : 0);
export const seats = (o: CityObject): number => (o.kind === 'city_bakery' ? 2 : Math.min(4, 2 + o.level));

/**
 * A hungry townsperson takes a free seat and a portion; the portion is theirs from now on.
 * At a bakery it is a bun at the window: nothing is taken from a pantry, and it costs a coin.
 */
export function reserveMeal(t: Town, r: Resident, at: CityObject): boolean {
  const bakery = at.kind === 'city_bakery';
  if ((at.kind !== 'city_restaurant' && !bakery) || r.meal || r.hunger < CITY.mealSeconds || at.jar >= CITY.jar) return false;
  const taken = new Set(t.residents.flatMap((x) => (x.meal?.at === at.uid ? [x.meal.seat] : [])));
  if (taken.size >= seats(at)) return false;
  const dish = bakery ? BAKERY_GIFT : dishesOf(at)[0];
  const seat = [0, 1, 2, 3].find((i) => !taken.has(i));
  if (!dish || seat === undefined) return false;
  if (!bakery) at.stock[dish] = (at.stock[dish] ?? 0) - 1;
  r.meal = { at: at.uid, dish, left: bakery ? CITY.snackSeconds : CITY.eatSeconds, seat };
  return true;
}

/** The meal is eaten: its coins go into the jar of the place, once. */
export function finishMeal(at: CityObject, r: Resident): number {
  if (!r.meal || r.meal.left > 0 || r.meal.at !== at.uid) return 0;
  const price = Math.min(at.kind === 'city_bakery' ? CITY.snackPrice : mealPrice(r.meal.dish), CITY.jar - at.jar);
  at.jar += price;
  r.meal = null;
  r.hunger = 0;
  return price;
}

/** The party empties the jar. */
export function collectJar(w: Wallet, o: CityObject): number {
  const n = o.jar;
  if (n <= 0) return 0;
  o.jar = 0;
  w.coins += n;
  w.city.earned += n;
  return n;
}

/**
 * Whether a house on the road takes one more: a free place, room in the town, and what the town's
 * level asks for — water from the second level on, light from the third, fun from the fourth.
 */
export function takesNewcomer(t: Town, home: CityObject, water: boolean, light = true, fun = true): boolean {
  if (home.kind !== 'city_house' || t.residents.length >= Math.min(CITY.residents, levelOf(t).residents)) return false;
  const level = levelOf(t);
  if ((level.water && !water) || (level.light && !light) || (level.fun && !fun)) return false;
  return t.residents.filter((r) => r.home === home.uid).length < places(home, water);
}

/** What a house of this town is short of, the first thing first (null: nothing). */
export function houseNeed(t: Town, water: boolean, light: boolean, fun: boolean): 'water' | 'light' | 'fun' | null {
  const level = levelOf(t);
  if (level.water && !water) return 'water';
  if (level.light && !light) return 'light';
  return level.fun && !fun ? 'fun' : null;
}

/** A newcomer for a house with a free place. */
export function arrive(t: Town, home: CityObject, free: boolean): Resident | null {
  if (home.kind !== 'city_house' || !free || t.residents.length >= CITY.residents) return null;
  const id = t.residents.reduce((n, r) => Math.max(n, r.id), 0) + 1;
  const r: Resident = { id, home: home.uid, look: (t.nextResident - 1) % CITY.looks, hunger: CITY.mealSeconds / 2, meal: null, job: null };
  t.nextResident++;
  t.residents.push(r);
  return r;
}

// ─── work ───────────────────────────────────────────────────────────────────

const JOB_ORDER: readonly CityThing[] = ['city_restaurant', 'city_shop', 'city_bakery', 'city_farm', 'city_guard', 'city_hospital', 'city_post', 'city_fire', 'city_school', 'city_theatre'];

/**
 * Who works where. `places` are the places of work that stand by the road; `free(r)` says whether a
 * townsperson can work (their house is on the road). A worker whose place is gone is free again; an
 * empty place takes the first free townsperson, restaurants first. True when anything changed.
 */
export function staff(t: Town, places: readonly Pick<CityObject, 'uid' | 'kind'>[], free: (r: Resident) => boolean): boolean {
  let any = false;
  const open = new Set(places.filter((p) => JOBS[p.kind]).map((p) => p.uid));
  const taken = new Set<string>();
  for (const r of t.residents) {
    if (r.job && (!open.has(r.job) || taken.has(r.job) || !free(r))) {
      r.job = null;
      any = true;
    }
    if (r.job) taken.add(r.job);
  }
  const order = [...places].filter((p) => JOBS[p.kind] && !taken.has(p.uid)).sort((a, b) => JOB_ORDER.indexOf(a.kind) - JOB_ORDER.indexOf(b.kind) || Number(a.uid.slice(5)) - Number(b.uid.slice(5)));
  for (const p of order) {
    const r = t.residents.find((x) => !x.job && free(x));
    if (!r) break;
    r.job = p.uid;
    any = true;
  }
  return any;
}
export const workerOf = (t: Town, uid: string): Resident | undefined => t.residents.find((r) => r.job === uid);

// ─── the joy ring and the town's level ──────────────────────────────────────

/**
 * One more stud of the hall's joy ring. A full ring raises the town's level ('level'); at the
 * highest level it pays coins and starts again ('ring'). Otherwise 'stud'.
 */
export function cheer(w: Wallet, t: Town): 'stud' | 'level' | 'ring' {
  t.joy++;
  if (t.joy < CITY.joy) return 'stud';
  t.joy = 0;
  if (t.level < LEVELS.length) {
    t.level++;
    return 'level';
  }
  w.coins += CITY.joyCoins;
  w.city.earned += CITY.joyCoins;
  return 'ring';
}

// ─── the shop, the bakery, the farm, the fountain, the guard ────────────────

/** The shop buys a thing found in the world. */
export function sell(w: Wallet, id: ItemId): number {
  const price = SELL_PRICES[id];
  if (!price || (w.inv[id] ?? 0) < 1) return 0;
  w.inv[id] = (w.inv[id] ?? 0) - 1;
  w.coins += price;
  w.city.earned += price;
  return price;
}

/**
 * A bakery's pie or a farm's basket waits since this morning (the very first at once).
 * `o.day` is the day the next one is due: 0 for a new building, so it is due on any day.
 */
export const giftReady = (o: CityObject, day: number): boolean => (o.kind === 'city_bakery' || o.kind === 'city_farm') && o.day <= day;

/** The party takes the morning gift: what went into their things, or null. */
export function takeGift(w: Wallet, o: CityObject, day: number): ItemId[] | null {
  if (!giftReady(o, day)) return null;
  o.day = day + 1;
  const got: ItemId[] = o.kind === 'city_bakery' ? [BAKERY_GIFT] : [...FARM_BASKET];
  for (const id of got) w.inv[id] = (w.inv[id] ?? 0) + 1;
  return got;
}

/** A fountain with water cheers the town once a day. */
export function fountainCheers(o: CityObject, day: number): boolean {
  if (o.kind !== 'city_fountain' || o.day > day) return false;
  o.day = day + 1;
  return true;
}

/** A guard's win: coins into the tower's box (they never count for deeds or wishes). */
export function guardWin(o: CityObject): number {
  if (o.kind !== 'city_guard') return 0;
  const n = Math.min(CITY.guardCoins, CITY.jar - o.jar);
  o.jar += n;
  return n;
}

// ─── the big town: soldiers, the theatre, the train ────────────────────────

/** How many soldiers a barracks keeps, and how often each strikes. */
export const soldiersOf = (o: Pick<CityObject, 'level'>): number => CITY.soldiers + (o.level >= 1 ? 1 : 0);
export const soldierEvery = (o: Pick<CityObject, 'level'>): number => (o.level >= 2 ? CITY.soldierFast : CITY.soldierEvery);

/** A soldier's win in the town: coins into the barracks' box (never a deed or a wish). */
export function soldierWin(o: CityObject): number {
  if (o.kind !== 'city_barracks') return 0;
  const n = Math.min(CITY.guardCoins, CITY.jar - o.jar);
  o.jar += n;
  return n;
}

/** The theatre's evening show cheers the town once a day. */
export function showCheers(o: CityObject, day: number): boolean {
  if (o.kind !== 'city_theatre' || o.day > day) return false;
  o.day = day + 1;
  return true;
}

/** Where the train goes from a town: the next town in turn whose hall stands (null: there is no other). */
export function trainTo(s: CitySave, from: Town, stands: (t: Town) => boolean): Town | null {
  const list = s.towns.filter((t) => t === from || (t.hall !== null && stands(t)));
  const i = list.indexOf(from);
  return list.length > 1 ? list[(i + 1) % list.length] : null;
}

// ─── the town of saves before v31 ───────────────────────────────────────────

/** What the old pieces cost at the hall: they come back as coins. */
const OLD_PRICE = { kitchen: 40, pipe: 4, road: 2 };

interface OldObject {
  uid?: string;
  kind?: string;
  level?: number;
  stock?: Record<string, number>;
  job?: { recipe?: string } | null;
}
interface OldCity {
  unlocked?: boolean;
  next?: number;
  objects?: Record<string, OldObject>;
  packed?: string[];
  residents?: { id?: number; home?: string; hunger?: number; meal?: { dining?: string; dish?: string } | null }[];
  earned?: number;
  spent?: number;
  event?: { dish?: string; reserved?: number } | null;
}
interface OldPlaced {
  uid?: string;
  id: string;
  x: number;
  y: number;
  z: number;
  rot: number;
}
type Raw = Record<string, unknown>;

/**
 * v30 → v31: the town by the old rules becomes a town by the new ones, and nothing is lost on the way.
 * Road pieces standing become road tiles; pieces in the box, water pipes and kitchens come back as
 * coins; a dining area becomes the restaurant and takes the kitchens' pantry (what does not fit goes
 * to the party); a meal or a feast under way gives its portions back; the old neighbours stay as townsfolk.
 */
export function upgradeCity30(d: Raw): Raw {
  const old = (d.city && typeof d.city === 'object' ? d.city : {}) as OldCity;
  const kit = { ...((d.kit as Record<string, number> | undefined) ?? {}) };
  const inv = { ...((d.inv as Stock | undefined) ?? {}) };
  let coins = amount(d.coins);
  const give = (id: unknown, n: number) => {
    if (isItem(id) && n > 0) inv[id] = (inv[id] ?? 0) + n;
  };
  const oldObjects = old.objects ?? {};
  const city = freshCity();
  city.unlocked = old.unlocked === true;
  city.next = Math.max(1, amount(old.next));
  city.earned = amount(old.earned);
  city.spent = amount(old.spent);

  // a feast being prepared or running: its portions go back to the party
  give(old.event?.dish, amount(old.event?.reserved));

  const pool: Stock = {};
  const pour = (id: unknown, n: number) => {
    if (isItem(id) && n > 0) pool[id] = (pool[id] ?? 0) + n;
  };
  for (const [uid, o] of Object.entries(oldObjects)) {
    if (!o || !/^city-\d+$/.test(uid)) continue;
    city.next = Math.max(city.next, Number(uid.slice(5)) + 1);
    const level = amount(o.level, UPGRADES.length);
    if (o.kind === 'city_kitchen') {
      // the kitchen's pantry and what is on its stove move to the restaurant; its levels come back as coins
      for (const [id, n] of Object.entries(o.stock ?? {})) pour(id, amount(n));
      const recipe = Object.values(RECIPES).find((r) => r.id === o.job?.recipe);
      if (recipe) for (const id of recipe.needs) pour(id, 1);
      for (let l = 0; l < level; l++) coins += UPGRADES[l];
    } else if (o.kind === 'city_dining') {
      city.objects[uid] = { uid, kind: 'city_restaurant', level, stock: normalStock(o.stock), job: null, jar: 0, day: 0 };
    } else if (isThing(o.kind)) {
      city.objects[uid] = { uid, kind: o.kind, level, stock: {}, job: null, jar: 0, day: 0 };
    }
  }
  // a meal under way: the portion goes back onto the counter it came from
  for (const r of old.residents ?? []) {
    const at = r.meal?.dining ? city.objects[r.meal.dining] : undefined;
    if (r.meal && at && isItem(r.meal.dish)) at.stock[r.meal.dish] = (at.stock[r.meal.dish] ?? 0) + 1;
    else give(r.meal?.dish, r.meal ? 1 : 0);
  }

  const tiles = new Set<number>();
  const placed: OldPlaced[] = [];
  let hall: OldPlaced | null = null;
  for (const rec of (d.placed as OldPlaced[] | undefined) ?? []) {
    if (rec.id === 'city_road') tiles.add(tileKey(Math.floor((rec.x + 1) / 2), Math.floor((rec.z + 1) / 2)));
    else if (rec.id === 'city_pipe') coins += OLD_PRICE.pipe;
    else if (rec.id === 'city_kitchen') coins += OLD_PRICE.kitchen;
    else if (isCity(rec.id) || rec.id === 'city_dining') {
      const kind: CityThing = rec.id === 'city_dining' ? 'city_restaurant' : (rec.id as CityThing);
      // a building that never got its instance gets one now
      const uid = rec.uid && city.objects[rec.uid]?.kind === kind ? rec.uid : newCityObject(city, kind).uid;
      const next = { ...rec, id: kind, uid };
      placed.push(next);
      if (kind === 'city_hall' && !hall) hall = next;
    } else placed.push(rec);
  }
  coins += amount(kit.city_road) * OLD_PRICE.road + amount(kit.city_pipe) * OLD_PRICE.pipe + amount(kit.city_kitchen) * OLD_PRICE.kitchen;
  if (amount(kit.city_dining)) kit.city_restaurant = amount(kit.city_restaurant) + amount(kit.city_dining);
  delete kit.city_road;
  delete kit.city_pipe;
  delete kit.city_kitchen;
  delete kit.city_dining;
  // road tiles with no hall standing have nowhere to belong: they come back as coins too
  if (!hall) {
    coins += tiles.size * OLD_PRICE.road;
    tiles.clear();
  }

  const standing = new Set(placed.flatMap((p) => (p.uid ? [p.uid] : [])));
  city.packed = Object.keys(city.objects).filter((uid) => !standing.has(uid));

  // the kitchens' pantry: into a restaurant (a standing one first), the rest to the party
  const restaurants = Object.values(city.objects).filter((o) => o.kind === 'city_restaurant').sort((a, b) => Number(standing.has(b.uid)) - Number(standing.has(a.uid)));
  for (const [id, n] of Object.entries(pool) as [ItemId, number][]) {
    let left = n;
    for (const o of restaurants) {
      const fit = Math.min(left, pantrySize(o) - stockCount(o.stock));
      if (fit > 0 && transfer({ [id]: fit }, o.stock, id, fit, pantrySize(o))) left -= fit;
    }
    give(id, left);
  }

  if (city.unlocked) {
    const town = freshTown(1);
    const hallObject = hall?.uid ?? Object.values(city.objects).find((o) => o.kind === 'city_hall')?.uid ?? null;
    town.hall = hallObject;
    if (hall) {
      town.x = hall.x + 1.5;
      town.z = hall.z + 1.5;
    }
    town.roads = [...tiles].slice(0, CITY.roads);
    coins += Math.max(0, tiles.size - CITY.roads) * OLD_PRICE.road;
    for (const r of old.residents ?? []) {
      if (!r || typeof r.home !== 'string' || city.objects[r.home]?.kind !== 'city_house' || town.residents.length >= CITY.residents) continue;
      const id = town.residents.length + 1;
      town.residents.push({ id, home: r.home, look: (id - 1) % CITY.looks, hunger: real(r.hunger, CITY.mealSeconds), meal: null, job: null });
    }
    town.nextResident = town.residents.length + 1;
    city.towns.push(town);
  }
  return { ...d, coins, inv, kit, placed, city };
}

/**
 * v31 → v32: the town gets wishes, levels, deeds and work. A water tower the child already has stays
 * theirs (its deed is done); a town that has begun gets its first shop into the box, once.
 */
export function upgradeCity31(d: Raw): Raw {
  const city = normalCity(d.city);
  const kit = { ...((d.kit as Record<string, number> | undefined) ?? {}) };
  const hasTower = amount(kit.city_tower) > 0 || Object.values(city.objects).some((o) => o.kind === 'city_tower');
  if (hasTower && !city.open.includes('city_tower')) city.open.push('city_tower');
  if (city.unlocked && !Object.values(city.objects).some((o) => o.kind === 'city_shop') && !amount(kit.city_shop)) kit.city_shop = 1;
  return { ...d, kit, city };
}
