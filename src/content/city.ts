/** The town economy. Pure operations: every transfer, meal and job changes one saved snapshot. */
import { ITEMS, type ItemId } from './items';
import { PRODUCTS, RECIPES, type RecipeCard } from './recipes';

export const CITY_KINDS = ['city_hall', 'city_house', 'city_dining', 'city_kitchen', 'city_well', 'city_tower', 'city_pipe', 'city_road'] as const;
export type CityKind = typeof CITY_KINDS[number];
export const isCity = (id: string): id is CityKind => (CITY_KINDS as readonly string[]).includes(id);
export type Stock = Partial<Record<ItemId, number>>;
export const CITY = { radius: 64, reach: 7, residents: 6, capacity: 36, mealSeconds: 60, eatSeconds: 5, jobSeconds: 8 };
export const CITY_LINES = ['first_city_hall','first_city_house','first_city_dining','first_city_kitchen','first_city_well','first_city_tower','first_city_pipe','first_city_road','city_ready','city_need_water','city_need_power','city_need_food','city_need_path','city_cooked','city_meal','city_done','city_buy','city_no','city_confirm','city_invite','new_city','city_wait'] as const;
export const CITY_PRICES: Record<CityKind, number> = { city_hall: 0, city_house: 48, city_dining: 40, city_kitchen: 40, city_well: 24, city_tower: 24, city_pipe: 4, city_road: 2 };
export const CITY_GARDEN_PRICE = 16;
export const PRODUCT_PRICES: Record<string, number> = { apple: 3, cherry: 4, potato: 3, carrot: 3, mushroom_brown: 4, honey: 5, egg: 4 };
export const TRADE_ITEMS = ['flower_yellow', 'flower_blue', 'feather', 'crystal_red', 'crystal_blue', 'crystal_green', 'crystal_purple', 'crystal_yellow', 'mushroom_red'] as const satisfies readonly ItemId[];
export const CITY_START: Partial<Record<CityKind, number>> = { city_hall: 1, city_house: 1, city_dining: 1, city_kitchen: 1, city_well: 1, city_tower: 1, city_pipe: 6, city_road: 8 };
export interface CityObject { uid: string; kind: CityKind; level: number; stock: Stock; water: number; job: { recipe: string; left: number; paidWater: boolean } | null }
export interface Resident { id: number; home: string; race: 'elf' | 'gnome' | 'robot'; hunger: number; meal: { dining: string; dish: ItemId; left: number; seat?: number } | null }
export interface CityEvent { kind: 'lunch' | 'music'; dish: ItemId; need: number; reserved: number; phase: 'prepare' | 'running'; left: number; paid: boolean }
export interface CitySave { unlocked: boolean; next: number; objects: Record<string, CityObject>; packed: string[]; residents: Resident[]; earned: number; spent: number; eventsDone: number; event: CityEvent | null }
export const freshCity = (): CitySave => ({ unlocked: false, next: 1, objects: {}, packed: [], residents: [], earned: 0, spent: 0, eventsDone: 0, event: null });
const amount = (v: unknown, max = 1000000): number => typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;
const continuous = (v: unknown, max: number): number => typeof v === 'number' && Number.isFinite(v) ? Math.min(max,Math.max(0,v)) : 0;
export function normalCity(raw: unknown): CitySave {
  const s = freshCity();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Partial<CitySave>;
  s.unlocked = r.unlocked === true; s.next = Math.max(1, amount(r.next));
  for (const [uid, o] of Object.entries(r.objects ?? {}).slice(0, 256)) {
    if (!o || !isCity(o.kind) || !/^city-\d+$/.test(uid)) continue;
    const stock: Stock = {};
    for (const [id, n] of Object.entries(o.stock ?? {})) if (id in ITEMS) stock[id as ItemId] = amount(n, CITY.capacity+amount(o.level,2)*12);
    const recipe = o.job && Object.values(RECIPES).find(x => x.id === o.job?.recipe);
    s.objects[uid] = { uid, kind: o.kind, level: amount(o.level, 2), stock, water: continuous(o.water,60 + amount(o.level, 2) * 30), job: recipe ? { recipe: recipe.id, left: continuous(o.job!.left,CITY.jobSeconds), paidWater: !!o.job!.paidWater } : null };
    s.next = Math.max(s.next, Number(uid.slice(5)) + 1);
  }
  s.packed = [...new Set((r.packed ?? []).filter(id => !!s.objects[id]))];
  s.residents = (r.residents ?? []).slice(0, CITY.residents).filter(x => x && s.objects[x.home]?.kind === 'city_house').map((x, i) => ({ id: i + 1, home: x.home, race: ['elf','gnome','robot'].includes(x.race) ? x.race : 'gnome', hunger: amount(x.hunger, CITY.mealSeconds), meal: x.meal && s.objects[x.meal.dining]?.kind === 'city_dining' && isDish(x.meal.dish) ? { ...x.meal, left: amount(x.meal.left, CITY.eatSeconds) } : null }));
  s.earned = amount(r.earned); s.spent = amount(r.spent); s.eventsDone = amount(r.eventsDone);
  const e = r.event;
  if (e && ['lunch','music'].includes(e.kind) && isDish(e.dish)) s.event = { kind: e.kind, dish: e.dish, need: Math.max(3, amount(e.need, 18)), reserved: amount(e.reserved, 18), phase: e.phase === 'running' ? 'running' : 'prepare', left: amount(e.left, 30), paid: !!e.paid };
  return s;
}
export interface Wallet { coins: number; inv: Stock; city: CitySave }
export function newCityObject(s: CitySave, kind: CityKind): CityObject {
  const uid = `city-${s.next++}`;
  const o: CityObject = { uid, kind, level: 0, stock: {}, water: 0, job: null };
  s.objects[uid] = o; return o;
}
export const stockCount = (stock: Stock) => Object.values(stock).reduce((a, b) => a + (b ?? 0), 0);
export function transfer(from: Stock, to: Stock, id: ItemId, n: number, capacity = CITY.capacity): boolean {
  if (!Number.isInteger(n) || n <= 0 || (from[id] ?? 0) < n || stockCount(to) + n > capacity) return false;
  from[id] = (from[id] ?? 0) - n; to[id] = (to[id] ?? 0) + n; return true;
}
export function spend(w: Wallet, n: number): boolean {
  if (!Number.isInteger(n) || n < 0 || w.coins < n) return false;
  w.coins -= n; w.city.spent += n; return true;
}
export function buyProduct(w: Wallet, id: ItemId): boolean {
  const price = PRODUCT_PRICES[id];
  if (!price || !spend(w, price)) return false;
  w.inv[id] = (w.inv[id] ?? 0) + 1; return true;
}
export function barter(w: Wallet, id: ItemId, product: ItemId): boolean {
  if (!(TRADE_ITEMS as readonly string[]).includes(id) || !PRODUCTS.includes(product) || (w.inv[id] ?? 0) < 1) return false;
  w.inv[id] = (w.inv[id] ?? 0) - 1; w.inv[product] = (w.inv[product] ?? 0) + 1; return true;
}
export function upgrade(w: Wallet, o: CityObject): boolean {
  if (o.level >= 2 || !['city_house','city_dining','city_kitchen','city_tower'].includes(o.kind) || !spend(w, 30 * (o.level + 1))) return false;
  o.level++; return true;
}
export function isDish(id: string): id is ItemId {
  return Object.values(RECIPES).some(r => r.dish === id) || id.startsWith('surprise_') && id in ITEMS || id === 'babusia_pie' || id === 'babusia_cutlet';
}
export const recipeById = (id: string): RecipeCard | undefined => Object.values(RECIPES).find(r => r.id === id);
export function startJob(o: CityObject, recipe: RecipeCard): boolean {
  if (o.kind !== 'city_kitchen' || o.job || stockCount(o.stock) - recipe.needs.length + 3 > CITY.capacity + o.level * 12) return false;
  const needs: Stock = {};
  for (const id of recipe.needs) needs[id] = (needs[id] ?? 0) + 1;
  if (Object.entries(needs).some(([id,n]) => (o.stock[id as ItemId] ?? 0) < n!)) return false;
  for (const id of recipe.needs) o.stock[id] = (o.stock[id] ?? 0) - 1;
  o.job = { recipe: recipe.id, left: CITY.jobSeconds, paidWater: false }; return true;
}
export function cancelJob(o: CityObject): void {
  const r = o.job && recipeById(o.job.recipe);
  if (r) for (const id of r.needs) o.stock[id] = (o.stock[id] ?? 0) + 1;
  o.job = null;
}
export function advanceJob(o: CityObject, dt: number, powered: boolean, takeWater: () => boolean): boolean {
  const j = o.job; if (!j || !powered) return false;
  if (!j.paidWater) { if (!takeWater()) return false; j.paidWater = true; }
  j.left = Math.max(0, j.left - dt);
  if (j.left > 0) return false;
  const recipe = recipeById(j.recipe);
  if (recipe) o.stock[recipe.dish] = (o.stock[recipe.dish] ?? 0) + 3;
  o.job = null; return true;
}
export const mealPrice = (id: ItemId): number => {
  const r = Object.values(RECIPES).find(r => r.dish === id);
  return r ? Math.ceil(r.needs.reduce((n, id) => n + (PRODUCT_PRICES[id] ?? 3), 0) / 3) + 1 : 0;
};
export function reserveMeal(s: CitySave, r: Resident, dining: CityObject): boolean {
  if (r.meal || r.hunger < CITY.mealSeconds || s.residents.filter(x => x.meal?.dining === dining.uid).length >= 2 + dining.level) return false;
  const id = (Object.keys(dining.stock) as ItemId[]).find(id => isDish(id) && (dining.stock[id] ?? 0) > 0);
  if (!id) return false;
  const used=new Set(s.residents.flatMap(x=>x.meal?.dining===dining.uid?[x.meal.seat??0]:[]));
  const seat=[0,1,2,3].find(i=>!used.has(i));if(seat===undefined)return false;
  dining.stock[id]!--; r.meal = { dining: dining.uid, dish: id, left: CITY.eatSeconds, seat }; return true;
}
export function finishMeal(w: Wallet, r: Resident): number {
  if (!r.meal || r.meal.left > 0) return 0;
  const price = mealPrice(r.meal.dish); w.coins += price; w.city.earned += price;
  r.meal = null; r.hunger = 0; return price;
}
export function offerEvent(s: CitySave, kind: CityEvent['kind'], dish: ItemId): boolean {
  if (s.event || !isDish(dish)) return false;
  s.event = { kind, dish, need: 3 + (s.eventsDone % 4) * 3, reserved: 0, phase: 'prepare', left: 30, paid: false }; return true;
}
export function reserveEvent(w: Wallet): boolean {
  const e = w.city.event; if (!e || e.phase !== 'prepare') return false;
  const n = Math.min(e.need - e.reserved, w.inv[e.dish] ?? 0); if (n <= 0) return false;
  w.inv[e.dish] = (w.inv[e.dish] ?? 0) - n; e.reserved += n; return true;
}
export function cancelEvent(w: Wallet): boolean {
  const e = w.city.event; if (!e || e.phase !== 'prepare') return false;
  w.inv[e.dish] = (w.inv[e.dish] ?? 0) + e.reserved; w.city.event = null; return true;
}
export function launchEvent(w: Wallet, ready: boolean): boolean {
  const e = w.city.event;
  if (!e || e.phase !== 'prepare' || e.reserved !== e.need || !ready || !spend(w, e.kind === 'music' ? 12 : 0)) return false;
  e.phase = 'running'; return true;
}
export function advanceEvent(w: Wallet, dt: number, ready: boolean): boolean {
  const e = w.city.event; if (!e || e.phase !== 'running' || !ready) return false;
  e.left = Math.max(0, e.left - dt); if (e.left) return false;
  if (e.kind === 'lunch' && !e.paid) { const n = e.need * mealPrice(e.dish); w.coins += n; w.city.earned += n; e.paid = true; }
  w.city.eventsDone++; w.city.event = null; return true;
}
