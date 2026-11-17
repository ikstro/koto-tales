/**
 * The town (DESIGN.md «Town»). Pure rules: every hand-over, portion, meal and coin changes one saved
 * snapshot, so nothing can be paid twice or lost on a reload. A town begins with its hall; what stands
 * by a road that leads to the hall works (content/townRoads.ts). Townsfolk come by themselves into a
 * free place of a house on the road, eat at the restaurant and leave coins in its jar.
 */
import { ITEMS, type ItemId } from './items';
import { OWN_DISHES, PRODUCTS, RECIPES, RECIPE_ORDER, canCook, surpriseOf, type RecipeCard } from './recipes';
import { tileCentre, tileKey, validTile } from './townRoads';

export const CITY_KINDS = ['city_hall', 'city_house', 'city_restaurant', 'city_well', 'city_tower', 'city_road'] as const;
export type CityKind = (typeof CITY_KINDS)[number];
export const isCity = (id: string): id is CityKind => (CITY_KINDS as readonly string[]).includes(id);
/** The road is ground cover, not a building: it has no instance of its own. */
export type CityThing = Exclude<CityKind, 'city_road'>;
const isThing = (id: unknown): id is CityThing => typeof id === 'string' && isCity(id) && id !== 'city_road';

export type Stock = Partial<Record<ItemId, number>>;

export const CITY = {
  /** A town's ground: this far around its hall. */
  radius: 48,
  /** Road tiles a town may have. */
  roads: 300,
  /** Houses and townsfolk a town may have, and how many walk about at once (the rest are at home). */
  houses: 4,
  residents: 12,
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
} as const;

/** Every line of the town (the registry checks them; a line without its card is not said). */
export const CITY_LINES = [
  'first_city_hall', 'first_city_house', 'first_city_restaurant', 'first_city_well', 'first_city_tower', 'first_city_road',
  'city_ready', 'city_need_hall', 'city_need_road', 'city_far', 'city_wait', 'city_buy', 'city_no_coins',
  'city_basket', 'city_basket_empty', 'city_cooked', 'city_jar', 'city_upgrade', 'city_water', 'city_no_water', 'city_changed',
  'town_hello_m', 'town_hello_f', 'town_arrive_m', 'town_arrive_f', 'town_hungry_m', 'town_hungry_f', 'town_yum_m', 'town_yum_f',
  'town_home_m', 'town_home_f', 'town_cook_thanks', 'town_cook_need', 'new_city2',
] as const;

/** Coins for one more of a building at the hall (the road is free and never runs out). */
export const CITY_PRICES: Record<CityKind, number> = { city_hall: 0, city_house: 48, city_restaurant: 40, city_well: 24, city_tower: 24, city_road: 0 };
/** How many of each the child may own. */
export const CITY_MOST: Partial<Record<CityKind, number>> = { city_house: CITY.houses, city_restaurant: 2, city_well: 2, city_tower: 2 };
export const CITY_GARDEN_PRICE = 16;
export const CITY_GARDENS = 12;
export const PRODUCT_PRICES: Record<string, number> = { apple: 3, cherry: 4, potato: 3, carrot: 3, mushroom_brown: 4, honey: 5, egg: 4 };
/** What the first town comes with (once, with a few products to cook). */
export const CITY_START: Partial<Record<CityKind, number>> = { city_hall: 1, city_house: 1, city_restaurant: 1, city_well: 1 };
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
  /** Coins waiting in a restaurant's jar. */
  jar: number;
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
}

export const freshCity = (): CitySave => ({ unlocked: false, next: 1, objects: {}, packed: [], earned: 0, spent: 0, towns: [] });
export const freshTown = (id: number): Town => ({ id, hall: null, x: 0, z: 0, level: 1, joy: 0, roads: [], residents: [], nextResident: 1 });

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
    s.objects[uid] = { uid, kind: o.kind, level: amount(o.level, UPGRADES.length), stock: o.kind === 'city_restaurant' ? normalStock(o.stock) : {}, job: o.kind === 'city_restaurant' ? job : null, jar: o.kind === 'city_restaurant' ? amount(o.jar, CITY.jar) : 0 };
    s.next = Math.max(s.next, Number(uid.slice(5)) + 1);
  }
  s.packed = [...new Set((Array.isArray(r.packed) ? r.packed : []).filter((id) => !!s.objects[id]))];
  s.earned = amount(r.earned);
  s.spent = amount(r.spent);
  for (const t of (Array.isArray(r.towns) ? r.towns : []).slice(0, 3)) {
    if (!t || typeof t !== 'object') continue;
    const town = freshTown(s.towns.length + 1);
    town.hall = typeof t.hall === 'string' && s.objects[t.hall]?.kind === 'city_hall' ? t.hall : null;
    town.x = Number.isFinite(t.x) ? t.x : 0;
    town.z = Number.isFinite(t.z) ? t.z : 0;
    town.level = Math.max(1, amount(t.level, 4));
    town.joy = amount(t.joy, 8);
    town.roads = [...new Set((Array.isArray(t.roads) ? t.roads : []).filter(validTile))].slice(0, CITY.roads);
    for (const x of (Array.isArray(t.residents) ? t.residents : []).slice(0, CITY.residents)) {
      if (!x || s.objects[x.home]?.kind !== 'city_house') continue;
      const m = x.meal;
      const meal = m && s.objects[m.at]?.kind === 'city_restaurant' && isDish(m.dish) ? { at: m.at, dish: m.dish, left: real(m.left, CITY.eatSeconds), seat: amount(m.seat, 3) } : null;
      town.residents.push({ id: town.residents.length + 1, home: x.home, look: amount(x.look, CITY.looks - 1), hunger: real(x.hunger, CITY.mealSeconds), meal });
    }
    town.nextResident = Math.max(town.residents.length + 1, amount(t.nextResident));
    s.towns.push(town);
  }
  return s;
}

export interface Wallet {
  coins: number;
  inv: Stock;
  city: CitySave;
}

export function newCityObject(s: CitySave, kind: CityThing): CityObject {
  const uid = `city-${s.next++}`;
  const o: CityObject = { uid, kind, level: 0, stock: {}, job: null, jar: 0 };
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
  let town = s.towns.find((t) => t.hall === uid) ?? s.towns[0];
  if (!town) {
    town = freshTown(1);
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

export const canUpgrade = (o: CityObject): boolean => o.level < UPGRADES.length && (o.kind === 'city_house' || o.kind === 'city_restaurant' || o.kind === 'city_tower');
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
export const seats = (o: CityObject): number => Math.min(4, 2 + o.level);

/** A hungry townsperson takes a free seat and a portion; the portion is theirs from now on. */
export function reserveMeal(t: Town, r: Resident, at: CityObject): boolean {
  if (at.kind !== 'city_restaurant' || r.meal || r.hunger < CITY.mealSeconds || at.jar >= CITY.jar) return false;
  const taken = new Set(t.residents.flatMap((x) => (x.meal?.at === at.uid ? [x.meal.seat] : [])));
  if (taken.size >= seats(at)) return false;
  const dish = dishesOf(at)[0];
  const seat = [0, 1, 2, 3].find((i) => !taken.has(i));
  if (!dish || seat === undefined) return false;
  at.stock[dish] = (at.stock[dish] ?? 0) - 1;
  r.meal = { at: at.uid, dish, left: CITY.eatSeconds, seat };
  return true;
}

/** The meal is eaten: its coins go into the restaurant's jar, once. */
export function finishMeal(at: CityObject, r: Resident): number {
  if (!r.meal || r.meal.left > 0 || r.meal.at !== at.uid) return 0;
  const price = Math.min(mealPrice(r.meal.dish), CITY.jar - at.jar);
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

/** A newcomer for a house with a free place. */
export function arrive(t: Town, home: CityObject, free: boolean): Resident | null {
  if (home.kind !== 'city_house' || !free || t.residents.length >= CITY.residents) return null;
  const id = t.residents.reduce((n, r) => Math.max(n, r.id), 0) + 1;
  const r: Resident = { id, home: home.uid, look: (t.nextResident - 1) % CITY.looks, hunger: CITY.mealSeconds / 2, meal: null };
  t.nextResident++;
  t.residents.push(r);
  return r;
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
      city.objects[uid] = { uid, kind: 'city_restaurant', level, stock: normalStock(o.stock), job: null, jar: 0 };
    } else if (isThing(o.kind)) {
      city.objects[uid] = { uid, kind: o.kind, level, stock: {}, job: null, jar: 0 };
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
      town.residents.push({ id, home: r.home, look: (id - 1) % CITY.looks, hunger: real(r.hunger, CITY.mealSeconds), meal: null });
    }
    town.nextResident = town.residents.length + 1;
    city.towns.push(town);
  }
  return { ...d, coins, inv, kit, placed, city };
}
