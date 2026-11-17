import { describe, expect, it } from 'vitest';
import {
  CITY, PRODUCT_PRICES, UPGRADES, advanceJob, arrive, buyProduct, canUpgrade, claimHall, collectJar, dishCount, finishMeal, freshCity, freshTown,
  mealPrice, nextDish, normalCity, pantrySize, places, reserveMeal, seats, spend, startJob, stockCount, townAt, transfer, upgrade, upgradeCity30,
  type CityObject, type Resident, type Stock, type Town, type Wallet,
} from './city';
import { OWN_DISHES, RECIPES } from './recipes';
import { migrate, freshSave, SAVE_VERSION } from '../systems/save';
import { tileAt, tileKey } from './townRoads';

const wallet = (coins = 0, inv: Stock = {}): Wallet => ({ coins, inv, city: freshCity() });
const restaurant = (stock: Stock = {}, level = 0): CityObject => ({ uid: 'city-9', kind: 'city_restaurant', level, stock, job: null, jar: 0 });
const house = (uid = 'city-1', level = 0): CityObject => ({ uid, kind: 'city_house', level, stock: {}, job: null, jar: 0 });
const resident = (id: number, over: Partial<Resident> = {}): Resident => ({ id, home: 'city-1', look: 0, hunger: CITY.mealSeconds, meal: null, ...over });
const townOf = (residents: Resident[] = []): Town => ({ ...freshTown(1), residents });
const sum = (s: Stock | undefined): number => Object.values(s ?? {}).reduce((a, b) => a + (b ?? 0), 0);

describe('town: stock and money', () => {
  it('transfer moves all or nothing', () => {
    const from: Stock = { apple: 3 };
    const to: Stock = {};
    expect(transfer(from, to, 'apple', 2)).toBe(true);
    expect(from.apple).toBe(1);
    expect(to.apple).toBe(2);
    expect(transfer(from, to, 'apple', 2)).toBe(false);
    expect(from.apple).toBe(1);
    expect(to.apple).toBe(2);
    for (const n of [0, -1, 1.5, NaN]) expect(transfer(from, to, 'apple', n)).toBe(false);
    expect(transfer(from, to, 'carrot', 1)).toBe(false);
    expect(from).toEqual({ apple: 1 });
    expect(to).toEqual({ apple: 2 });
  });
  it('transfer respects the capacity of the receiving store', () => {
    const from: Stock = { apple: 10 };
    const to: Stock = { carrot: 5 };
    expect(transfer(from, to, 'apple', 6, 10)).toBe(false);
    expect(from.apple).toBe(10);
    expect(transfer(from, to, 'apple', 5, 10)).toBe(true);
    expect(stockCount(to)).toBe(10);
    expect(transfer(from, to, 'apple', 1, 10)).toBe(false);
    const full: Stock = { apple: CITY.capacity };
    expect(transfer({ carrot: 1 }, full, 'carrot', 1)).toBe(false);
  });
  it('spend takes coins once and counts them', () => {
    const w = wallet(10);
    expect(spend(w, 4)).toBe(true);
    expect(w.coins).toBe(6);
    expect(w.city.spent).toBe(4);
    expect(spend(w, 7)).toBe(false);
    expect(w.coins).toBe(6);
    expect(w.city.spent).toBe(4);
    expect(spend(w, -1)).toBe(false);
    expect(spend(w, 1.5)).toBe(false);
    expect(spend(w, 6)).toBe(true);
    expect(w.coins).toBe(0);
  });
  it('buyProduct pays the price and gives one product', () => {
    const w = wallet(10);
    expect(buyProduct(w, 'apple')).toBe(true);
    expect(w.coins).toBe(10 - PRODUCT_PRICES.apple);
    expect(w.inv.apple).toBe(1);
    expect(buyProduct(w, 'babusia_pie')).toBe(false); // not for sale
    expect(w.inv.babusia_pie).toBeUndefined();
    const poor = wallet(PRODUCT_PRICES.honey - 1);
    expect(buyProduct(poor, 'honey')).toBe(false);
    expect(poor.inv.honey).toBeUndefined();
    expect(poor.coins).toBe(PRODUCT_PRICES.honey - 1);
  });
  it('upgrade costs by level, stops at the top, and only houses, restaurants and towers have it', () => {
    const w = wallet(1000);
    const h = house();
    expect(canUpgrade(h)).toBe(true);
    expect(upgrade(w, h)).toBe(true);
    expect(h.level).toBe(1);
    expect(w.coins).toBe(1000 - UPGRADES[0]);
    expect(upgrade(w, h)).toBe(true);
    expect(h.level).toBe(2);
    expect(w.coins).toBe(1000 - UPGRADES[0] - UPGRADES[1]);
    expect(canUpgrade(h)).toBe(false);
    expect(upgrade(w, h)).toBe(false);
    expect(h.level).toBe(2);
    expect(w.coins).toBe(1000 - UPGRADES[0] - UPGRADES[1]);
    const r = restaurant();
    const t: CityObject = { ...house('city-3'), kind: 'city_tower' };
    expect(upgrade(w, r) && upgrade(w, t)).toBe(true);
    for (const kind of ['city_hall', 'city_well'] as const) {
      const o: CityObject = { ...house('city-4'), kind };
      expect(canUpgrade(o)).toBe(false);
      expect(upgrade(w, o)).toBe(false);
      expect(o.level).toBe(0);
    }
  });
  it('upgrade does nothing when the child cannot pay', () => {
    const w = wallet(UPGRADES[0] - 1);
    const h = house();
    expect(upgrade(w, h)).toBe(false);
    expect(h.level).toBe(0);
    expect(w.coins).toBe(UPGRADES[0] - 1);
    expect(w.city.spent).toBe(0);
  });
});

describe('town: the cook', () => {
  it('picks a book recipe when the pantry has its products', () => {
    expect(nextDish({ potato: 1, carrot: 1 })).toEqual({ dish: 'borscht', used: ['potato', 'carrot'] });
    expect(nextDish({ egg: 1, honey: 1 })).toEqual({ dish: 'honey_pancakes', used: ['honey', 'egg'] });
    const r = nextDish({ cherry: 2, apple: 4 })!;
    expect(r.dish).toBe(RECIPES.varenyky.dish);
    expect(r.used).toEqual(['cherry', 'cherry']);
  });
  it('makes a stew from any two products when no recipe fits', () => {
    const s = nextDish({ cherry: 1, mushroom_brown: 1 })!;
    expect(s.used).toEqual(['cherry', 'mushroom_brown']);
    expect(OWN_DISHES).toContain(s.dish);
    const same = nextDish({ mushroom_brown: 2 })!;
    expect(same.used).toEqual(['mushroom_brown', 'mushroom_brown']);
    expect(OWN_DISHES).toContain(same.dish);
  });
  it('gives null with fewer than two products, and ignores ready dishes', () => {
    expect(nextDish({})).toBeNull();
    expect(nextDish({ apple: 1 })).toBeNull();
    expect(nextDish({ borscht: 5, apple: 1 })).toBeNull();
  });
  it('startJob takes exactly the products used', () => {
    const o = restaurant({ potato: 2, carrot: 1, apple: 3 });
    expect(startJob(o)).toBe(true);
    expect(o.job).toEqual({ dish: 'borscht', used: ['potato', 'carrot'], left: CITY.jobSeconds });
    expect(o.stock).toEqual({ potato: 1, carrot: 0, apple: 3 });
  });
  it('startJob refuses while a job runs, with no products, for other kinds and when portions wait', () => {
    const o = restaurant({ potato: 4, carrot: 4 });
    expect(startJob(o)).toBe(true);
    const before = JSON.parse(JSON.stringify(o.stock));
    expect(startJob(o)).toBe(false);
    expect(o.stock).toEqual(before);
    expect(startJob(restaurant({ apple: 1 }))).toBe(false);
    expect(startJob({ ...house(), stock: { potato: 1, carrot: 1 } })).toBe(false);
    const full = restaurant({ borscht: CITY.dishes, potato: 1, carrot: 1 });
    expect(dishCount(full)).toBe(CITY.dishes);
    expect(startJob(full)).toBe(false);
    expect(full.stock.potato).toBe(1);
    const almost = restaurant({ borscht: CITY.dishes - 1, potato: 1, carrot: 1 });
    expect(startJob(almost)).toBe(true);
  });
  it('advanceJob gives the portions exactly once', () => {
    const o = restaurant({ potato: 1, carrot: 1 });
    startJob(o);
    expect(advanceJob(o, CITY.jobSeconds - 1)).toBeNull();
    expect(o.stock.borscht).toBeUndefined();
    expect(advanceJob(o, 1)).toBe('borscht');
    expect(o.stock.borscht).toBe(CITY.portions);
    expect(o.job).toBeNull();
    expect(advanceJob(o, 100)).toBeNull();
    expect(o.stock.borscht).toBe(CITY.portions);
  });
  it('advanceJob with a big step still gives only one batch', () => {
    const o = restaurant({ potato: 4, carrot: 4 });
    startJob(o);
    expect(advanceJob(o, 1000)).toBe('borscht');
    expect(o.stock.borscht).toBe(CITY.portions);
  });
});

describe('town: meals and the jar', () => {
  it('reserveMeal needs hunger, a dish, a free seat and room in the jar, and takes one portion', () => {
    const at = restaurant({ borscht: 2 });
    const r = resident(1);
    expect(reserveMeal(townOf([r]), r, at)).toBe(true);
    expect(at.stock.borscht).toBe(1);
    expect(r.meal).toEqual({ at: at.uid, dish: 'borscht', left: CITY.eatSeconds, seat: 0 });
    expect(reserveMeal(townOf([r]), r, at)).toBe(false); // already eating
    expect(at.stock.borscht).toBe(1);
  });
  it('reserveMeal refuses when not hungry enough, without a dish, in a full jar or at a non-restaurant', () => {
    const at = restaurant({ borscht: 2 });
    const calm = resident(1, { hunger: CITY.mealSeconds - 1 });
    expect(reserveMeal(townOf([calm]), calm, at)).toBe(false);
    const r = resident(2);
    expect(reserveMeal(townOf([r]), r, restaurant({ potato: 5 }))).toBe(false);
    const jarFull = restaurant({ borscht: 2 });
    jarFull.jar = CITY.jar;
    expect(reserveMeal(townOf([r]), r, jarFull)).toBe(false);
    expect(reserveMeal(townOf([r]), r, { ...house(), stock: { borscht: 2 } })).toBe(false);
    expect(at.stock.borscht).toBe(2);
    expect(r.meal).toBeNull();
  });
  it('reserveMeal gives each diner their own seat and stops when the seats are taken', () => {
    const at = restaurant({ borscht: 9 });
    const people = [1, 2, 3].map((i) => resident(i));
    const t = townOf(people);
    expect(seats(at)).toBe(2);
    expect(reserveMeal(t, people[0], at)).toBe(true);
    expect(reserveMeal(t, people[1], at)).toBe(true);
    expect(people[0].meal!.seat).not.toBe(people[1].meal!.seat);
    expect(reserveMeal(t, people[2], at)).toBe(false);
    expect(at.stock.borscht).toBe(7);
    // another restaurant's diners do not take these seats
    const other = restaurant({ borscht: 1 });
    other.uid = 'city-10';
    expect(reserveMeal(t, people[2], other)).toBe(true);
  });
  it('finishMeal pays the price into the jar once', () => {
    const at = restaurant({ borscht: 1 });
    const r = resident(1);
    reserveMeal(townOf([r]), r, at);
    expect(finishMeal(at, r)).toBe(0); // still eating
    expect(at.jar).toBe(0);
    r.meal!.left = 0;
    const price = mealPrice('borscht');
    expect(price).toBeGreaterThan(0);
    expect(finishMeal(at, r)).toBe(price);
    expect(at.jar).toBe(price);
    expect(r.meal).toBeNull();
    expect(r.hunger).toBe(0);
    expect(finishMeal(at, r)).toBe(0);
    expect(at.jar).toBe(price);
  });
  it('finishMeal never takes the jar above its limit', () => {
    const at = restaurant({ borscht: 1 });
    at.jar = CITY.jar - 1;
    const r = resident(1, { meal: { at: at.uid, dish: 'borscht', left: 0, seat: 0 } });
    expect(finishMeal(at, r)).toBe(1);
    expect(at.jar).toBe(CITY.jar);
    const r2 = resident(2, { meal: { at: at.uid, dish: 'borscht', left: 0, seat: 1 } });
    expect(finishMeal(at, r2)).toBe(0);
    expect(at.jar).toBe(CITY.jar);
    const elsewhere = resident(3, { meal: { at: 'city-77', dish: 'borscht', left: 0, seat: 0 } });
    expect(finishMeal(restaurant(), elsewhere)).toBe(0);
  });
  it('mealPrice: a book dish by its products, anything else a little', () => {
    expect(mealPrice('borscht')).toBe(Math.ceil((PRODUCT_PRICES.potato + PRODUCT_PRICES.carrot) / CITY.portions) + 1);
    expect(mealPrice('surprise_fast')).toBe(2);
  });
  it('collectJar moves the jar into coins once', () => {
    const w = wallet(5);
    const at = restaurant();
    at.jar = 12;
    expect(collectJar(w, at)).toBe(12);
    expect(w.coins).toBe(17);
    expect(w.city.earned).toBe(12);
    expect(at.jar).toBe(0);
    expect(collectJar(w, at)).toBe(0);
    expect(w.coins).toBe(17);
    expect(w.city.earned).toBe(12);
  });
});

describe('town: places, seats and newcomers', () => {
  it('places and seats grow with level and water', () => {
    expect(places(house('a', 0), false)).toBe(2);
    expect(places(house('a', 0), true)).toBe(3);
    expect(places(house('a', 1), false)).toBe(3);
    expect(places(house('a', 2), true)).toBe(5);
    expect(seats(restaurant({}, 0))).toBe(2);
    expect(seats(restaurant({}, 1))).toBe(3);
    expect(seats(restaurant({}, 2))).toBe(4);
    expect(seats(restaurant({}, 9))).toBe(4);
    expect(pantrySize(restaurant({}, 0))).toBe(CITY.capacity);
    expect(pantrySize(restaurant({}, 2))).toBe(CITY.capacity + 2 * CITY.capacityStep);
  });
  it('arrive cycles the looks, counts ids up and stops at the limit', () => {
    const t = freshTown(1);
    const home = house();
    const looks: number[] = [];
    for (let i = 0; i < CITY.residents; i++) {
      const r = arrive(t, home, true)!;
      expect(r).not.toBeNull();
      expect(r.id).toBe(i + 1);
      expect(r.home).toBe('city-1');
      expect(r.meal).toBeNull();
      looks.push(r.look);
    }
    expect(looks).toEqual(Array.from({ length: CITY.residents }, (_, i) => i % CITY.looks));
    expect(t.residents).toHaveLength(CITY.residents);
    expect(arrive(t, home, true)).toBeNull();
    expect(t.residents).toHaveLength(CITY.residents);
  });
  it('arrive wraps the look after the last one', () => {
    const t = { ...freshTown(1), nextResident: CITY.looks };
    expect(arrive(t, house(), true)!.look).toBe(CITY.looks - 1);
    expect(arrive(t, house(), true)!.look).toBe(0);
  });
  it('arrive refuses without a free place or for a non-house', () => {
    const t = freshTown(1);
    expect(arrive(t, house(), false)).toBeNull();
    expect(arrive(t, restaurant(), true)).toBeNull();
    expect(t.residents).toHaveLength(0);
    expect(t.nextResident).toBe(1);
  });
});

describe('town: the hall and the ground', () => {
  it('claimHall creates the first town where the hall stands', () => {
    const s = freshCity();
    const t = claimHall(s, 'city-1', 10, 20);
    expect(s.towns).toEqual([t]);
    expect(t).toMatchObject({ hall: 'city-1', x: 10, z: 20 });
  });
  it('claimHall moves the town and lets go of road tiles beyond the radius', () => {
    const s = freshCity();
    const t = claimHall(s, 'city-1', 10, 10);
    const near = tileAt(50, 10);
    const west = tileAt(-30, 10);
    const home = tileAt(10, 10);
    t.roads = [home, near, west];
    const again = claimHall(s, 'city-1', 20, 20);
    expect(again).toBe(t);
    expect(s.towns).toHaveLength(1);
    expect(t).toMatchObject({ x: 20, z: 20 });
    expect(t.roads).toEqual([home, near]);
    // a hall with another instance takes the same single town
    claimHall(s, 'city-2', 100, 100);
    expect(s.towns).toHaveLength(1);
    expect(s.towns[0].hall).toBe('city-2');
    expect(s.towns[0].roads).toEqual([]);
  });
  it('townAt: inside the radius, outside it, and with extra reach', () => {
    const s = freshCity();
    claimHall(s, 'city-1', 0, 0);
    expect(townAt(s, 10, 10)?.id).toBe(1);
    expect(townAt(s, CITY.radius, 0)?.id).toBe(1);
    expect(townAt(s, CITY.radius + 1, 0)).toBeNull();
    expect(townAt(s, CITY.radius + 1, 0, 2)?.id).toBe(1);
    expect(townAt(freshCity(), 0, 0)).toBeNull();
  });
});

describe('town: normalCity', () => {
  const raw = () => ({
    unlocked: true,
    next: 1,
    objects: {
      'city-1': { uid: 'city-1', kind: 'city_house', level: 7, stock: { apple: 3 }, job: null, jar: 5 },
      'city-2': { uid: 'city-2', kind: 'city_restaurant', level: 1, stock: { apple: 3, bogus: 2, carrot: -1, potato: 2.9 }, job: { dish: 'borscht', used: ['potato', 'nope', 'carrot'], left: 99 }, jar: 500 },
      'city-3': { uid: 'city-3', kind: 'city_kitchen', level: 0, stock: {}, job: null, jar: 0 },
      'bad-4': { uid: 'bad-4', kind: 'city_house', level: 0, stock: {}, job: null, jar: 0 },
      'city-5': { uid: 'city-5', kind: 'city_road', level: 0, stock: {}, job: null, jar: 0 },
      'city-6': { uid: 'city-6', kind: 'city_hall', level: 0, stock: {}, job: null, jar: 0 },
    },
    packed: ['city-1', 'city-3', 'nope'],
    earned: 4.7,
    spent: -2,
    towns: [{
      hall: 'city-1', // a house, not a hall
      x: 3, z: NaN, level: 99, joy: 99,
      roads: [tileKey(1, 1), tileKey(1, 1), -5, 1.5, 'x', tileKey(2, 2)],
      nextResident: 1,
      residents: [
        { id: 1, home: 'city-1', look: 40, hunger: 999, meal: null },
        { id: 2, home: 'city-2', look: 1, hunger: 1, meal: null }, // home is a restaurant
        { id: 3, home: 'city-77', look: 1, hunger: 1, meal: null }, // dangling
        { id: 4, home: 'city-1', look: 2, hunger: 5, meal: { at: 'city-1', dish: 'borscht', left: 3, seat: 0 } }, // a meal at a house
        { id: 5, home: 'city-1', look: 3, hunger: 5, meal: { at: 'city-2', dish: 'borscht', left: 3, seat: 1 } },
        { id: 6, home: 'city-1', look: 3, hunger: 5, meal: { at: 'city-2', dish: 'apple', left: 3, seat: 1 } }, // not a dish
      ],
    }, null],
  });
  it('drops unknown kinds, bad uids, dangling residents and meals at a non-restaurant', () => {
    const c = normalCity(raw());
    expect(Object.keys(c.objects).sort()).toEqual(['city-1', 'city-2', 'city-6']);
    expect(c.objects['city-1'].stock).toEqual({});
    expect(c.objects['city-1'].jar).toBe(0);
    expect(c.objects['city-1'].level).toBe(UPGRADES.length);
    expect(c.objects['city-2'].stock).toEqual({ apple: 3, potato: 2 });
    expect(c.objects['city-2'].jar).toBe(CITY.jar);
    expect(c.objects['city-2'].job).toEqual({ dish: 'borscht', used: ['potato', 'carrot'], left: CITY.jobSeconds });
    expect(c.packed).toEqual(['city-1']);
    expect(c.next).toBeGreaterThan(6);
    expect(c.earned).toBe(4);
    expect(c.spent).toBe(0);
    expect(c.towns).toHaveLength(1);
    const t = c.towns[0];
    expect(t.hall).toBeNull();
    expect(t.z).toBe(0);
    expect(t.level).toBe(4);
    expect(t.joy).toBe(8);
    expect(t.residents.map((r) => r.home)).toEqual(['city-1', 'city-1', 'city-1', 'city-1']);
    expect(t.residents.map((r) => r.id)).toEqual([1, 2, 3, 4]);
    expect(t.residents[0].look).toBe(CITY.looks - 1);
    expect(t.residents[0].hunger).toBe(CITY.mealSeconds);
    expect(t.residents[1].meal).toBeNull();
    expect(t.residents[2].meal).toMatchObject({ at: 'city-2', dish: 'borscht', seat: 1 });
    expect(t.residents[3].meal).toBeNull();
  });
  it('keeps only valid, distinct road tiles', () => {
    expect(normalCity(raw()).towns[0].roads).toEqual([tileKey(1, 1), tileKey(2, 2)]);
  });
  it('is idempotent', () => {
    const once = normalCity(raw());
    expect(normalCity(once)).toEqual(once);
    expect(normalCity(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
  it('gives a fresh town for garbage', () => {
    for (const bad of [null, undefined, 5, 'x']) expect(normalCity(bad)).toEqual(freshCity());
  });
  it('keeps a hall that is a hall', () => {
    const r = raw();
    r.towns[0]!.hall = 'city-6';
    expect(normalCity(r).towns[0].hall).toBe('city-6');
  });
});

// ─── v30 → v31 ──────────────────────────────────────────────────────────────

type Loose = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const rec = (id: string, x: number, z: number, uid?: string) => ({ ...(uid ? { uid } : {}), id, x, y: 0, z, rot: 0 });
const oldObj = (kind: string, level = 0, stock: Record<string, number> = {}, job: { recipe: string } | null = null) => ({ kind, level, stock, job });

/** Every product and dish as one unit, wherever it sits. The old shapes count what they hold by the old rules. */
function units(d: Loose, old: boolean): number {
  let n = sum(d.inv);
  for (const o of Object.values(d.city.objects ?? {}) as Loose[]) {
    n += sum(o.stock);
    if (o.job) n += old ? RECIPES[o.job.recipe as keyof typeof RECIPES].needs.length : o.job.used.length;
  }
  if (old) {
    n += (d.city.residents ?? []).filter((r: Loose) => r.meal).length;
    n += d.city.event?.reserved ?? 0;
  } else {
    for (const t of d.city.towns as Town[]) n += t.residents.filter((r) => r.meal).length;
  }
  return n;
}

const base = (city: Loose, over: Loose = {}): Loose => ({
  ...freshSave(), v: 30, coins: 100, inv: { apple: 1 }, kit: {}, placed: [], city, ...over,
});

/** The big one: a hall, a house, a working kitchen, a dining area, a packed kitchen, roads, pipes, a feast, a meal under way. */
function fullTown(): { save: Loose; refund: number } {
  const city = {
    unlocked: true, next: 6, earned: 7, spent: 9,
    objects: {
      'city-1': oldObj('city_hall'),
      'city-2': oldObj('city_house', 1),
      'city-3': oldObj('city_kitchen', 2, { apple: 5, potato: 2 }, { recipe: 'borscht' }),
      'city-4': oldObj('city_dining', 1, { borscht: 2 }),
      'city-5': oldObj('city_kitchen', 1, { honey: 1 }),
    },
    packed: ['city-5'],
    residents: [
      { id: 1, home: 'city-2', hunger: 10, meal: null },
      { id: 2, home: 'city-2', hunger: 30, meal: { dining: 'city-4', dish: 'borscht' } },
    ],
    event: { dish: 'varenyky', reserved: 2 },
  };
  const placed = [
    rec('city_hall', 10, 10, 'city-1'), rec('city_house', 20, 10, 'city-2'), rec('city_dining', 30, 10, 'city-4'), rec('city_kitchen', 40, 10, 'city-3'),
    rec('city_road', 1, 1), rec('city_road', 2, 1), rec('city_road', 3, 1), rec('city_pipe', 5, 5), rec('tent', 50, 50),
  ];
  const kit = { city_road: 3, city_pipe: 1, city_kitchen: 1, city_dining: 1, tent: 2 };
  // roads in the box ×2, pipes placed and in the box ×4, kitchens placed and in the box ×40, paid levels 30/60
  const refund = 3 * 2 + 4 + 4 + 40 + 40 + (30 + 60) + 30;
  return { save: base(city, { placed, kit }), refund };
}

describe('town: upgradeCity30', () => {
  it('conserves every product and dish and refunds the old pieces in coins', () => {
    const { save, refund } = fullTown();
    const out = upgradeCity30(clone(save)) as Loose;
    expect(units(out, false)).toBe(units(save, true));
    expect(out.coins).toBe(save.coins + refund);
  });
  it('turns the dining area into the restaurant everywhere and drops the old pieces', () => {
    const { save } = fullTown();
    const out = upgradeCity30(clone(save)) as Loose;
    const kinds = Object.values(out.city.objects).map((o: Loose) => o.kind);
    expect(kinds).not.toContain('city_dining');
    expect(kinds).not.toContain('city_kitchen');
    expect(kinds.filter((k) => k === 'city_restaurant')).toHaveLength(1);
    const ids = out.placed.map((p: Loose) => p.id);
    for (const gone of ['city_kitchen', 'city_pipe', 'city_road', 'city_dining']) expect(ids).not.toContain(gone);
    expect(ids).toContain('city_restaurant');
    expect(ids).toContain('tent');
    for (const gone of ['city_kitchen', 'city_pipe', 'city_road', 'city_dining']) expect(out.kit).not.toHaveProperty(gone);
    expect(out.kit.city_restaurant).toBe(1);
    expect(out.kit.tent).toBe(2);
    const placedRestaurant = out.placed.find((p: Loose) => p.id === 'city_restaurant');
    expect(out.city.objects[placedRestaurant.uid].kind).toBe('city_restaurant');
    expect(out.city.objects['city-4'].level).toBe(1);
  });
  it('moves the kitchens pantry and the stove into the restaurant, and returns the meal and the feast', () => {
    const { save } = fullTown();
    const out = upgradeCity30(clone(save)) as Loose;
    const r = out.city.objects['city-4'];
    // 2 dishes + 1 returned meal + (5 apples, 2 potatoes, 1 honey) + borscht's potato and carrot on the stove
    expect(r.stock).toEqual({ borscht: 3, apple: 5, potato: 3, honey: 1, carrot: 1 });
    expect(r.job).toBeNull();
    expect(out.inv).toEqual({ apple: 1, varenyky: 2 });
    for (const t of out.city.towns as Town[]) for (const x of t.residents) expect(x.meal).toBeNull();
  });
  it('keeps residents with their homes and gives each a look in range', () => {
    const { save } = fullTown();
    const out = upgradeCity30(clone(save)) as Loose;
    const town = out.city.towns[0] as Town;
    expect(town.hall).toBe('city-1');
    expect(town.residents).toHaveLength(2);
    for (const r of town.residents) {
      expect(r.home).toBe('city-2');
      expect(r.look).toBeGreaterThanOrEqual(0);
      expect(r.look).toBeLessThan(CITY.looks);
    }
    expect(town.residents.map((r) => r.hunger)).toEqual([10, 30]);
    expect(town.nextResident).toBe(3);
    expect(town.x).toBe(11.5);
    expect(town.z).toBe(11.5);
    expect(out.city.packed).toEqual([]);
    expect(out.city.earned).toBe(7);
    expect(out.city.spent).toBe(9);
  });
  it('turns standing road pieces into tiles (odd and even coordinates share one)', () => {
    const city = { unlocked: true, next: 2, objects: { 'city-1': oldObj('city_hall') } };
    const placed = [rec('city_hall', 0, 0, 'city-1')];
    const spots: [number, number][] = [[-3, -3], [-2, -2], [-1, -1], [0, 0], [1, 1], [2, 2], [3, 3]];
    for (const [x, z] of spots) placed.push(rec('city_road', x, z));
    const out = upgradeCity30(clone(base(city, { placed }))) as Loose;
    const want = [[-1, -1], [0, 0], [1, 1], [2, 2]].map(([a, b]) => tileKey(a, b)).sort((a, b) => a - b);
    expect([...out.city.towns[0].roads].sort((a: number, b: number) => a - b)).toEqual(want);
    expect(out.coins).toBe(100); // each tile stands, nothing is refunded
    expect(out.placed.map((p: Loose) => p.id)).toEqual(['city_hall']);
  });
  it('refunds road tiles when no hall stands', () => {
    const city = { unlocked: true, next: 2, objects: { 'city-1': oldObj('city_house') } };
    const placed = [rec('city_house', 5, 5, 'city-1'), rec('city_road', 1, 1), rec('city_road', 2, 1), rec('city_road', 9, 9)];
    const out = upgradeCity30(clone(base(city, { placed }))) as Loose;
    expect(out.coins).toBe(100 + 2 * 2); // two distinct tiles
    expect(out.city.towns[0].roads).toEqual([]);
    expect(out.city.towns[0].hall).toBeNull();
    expect(out.placed.map((p: Loose) => p.id)).toEqual(['city_house']);
  });
  it('refunds road tiles with no hall even when the town was never unlocked', () => {
    const out = upgradeCity30(clone(base({ unlocked: false }, { placed: [rec('city_road', 1, 1)] }))) as Loose;
    expect(out.coins).toBe(102);
    expect(out.city.towns).toEqual([]);
  });
  it('fits a kitchen stock into the restaurant and gives the rest to the party', () => {
    const city = {
      unlocked: true, next: 4,
      objects: {
        'city-1': oldObj('city_hall'),
        'city-2': oldObj('city_dining', 0, { borscht: 30 }),
        'city-3': oldObj('city_kitchen', 0, { apple: 20 }),
      },
    };
    const placed = [rec('city_hall', 0, 0, 'city-1'), rec('city_dining', 9, 0, 'city-2'), rec('city_kitchen', 18, 0, 'city-3')];
    const save = base(city, { placed });
    const out = upgradeCity30(clone(save)) as Loose;
    const r = out.city.objects['city-2'];
    expect(stockCount(r.stock)).toBe(pantrySize(r));
    expect(r.stock.borscht).toBe(30);
    expect(r.stock.apple).toBe(6);
    expect(out.inv.apple).toBe(1 + 14);
    expect(units(out, false)).toBe(units(save, true));
    expect(out.coins).toBe(100 + 40);
  });
  it('gives the whole kitchen stock to the party when no restaurant exists', () => {
    const city = { unlocked: true, next: 3, objects: { 'city-1': oldObj('city_hall'), 'city-2': oldObj('city_kitchen', 1, { apple: 4 }, { recipe: 'compote' }) } };
    const save = base(city, { placed: [rec('city_hall', 0, 0, 'city-1'), rec('city_kitchen', 9, 0, 'city-2')] });
    const out = upgradeCity30(clone(save)) as Loose;
    expect(out.inv).toEqual({ apple: 1 + 4 + 1, cherry: 1 });
    expect(units(out, false)).toBe(units(save, true));
    expect(out.coins).toBe(100 + 40 + 30);
  });
  it('a running feast with reserved dishes gives them back and loses nothing', () => {
    const city = { unlocked: true, next: 2, objects: { 'city-1': oldObj('city_hall') }, event: { dish: 'uzvar', reserved: 3 } };
    const save = base(city, { placed: [rec('city_hall', 0, 0, 'city-1')] });
    const out = upgradeCity30(clone(save)) as Loose;
    expect(out.inv.uzvar).toBe(3);
    expect(units(out, false)).toBe(units(save, true));
    expect(out.coins).toBe(100);
  });
  it('a resident mid-meal at a dining area puts the portion back on its counter', () => {
    const city = {
      unlocked: true, next: 4,
      objects: { 'city-1': oldObj('city_hall'), 'city-2': oldObj('city_house'), 'city-3': oldObj('city_dining', 0, { borscht: 1 }) },
      residents: [{ id: 1, home: 'city-2', hunger: 0, meal: { dining: 'city-3', dish: 'borscht' } }, { id: 2, home: 'city-2', hunger: 0, meal: { dining: 'city-gone', dish: 'compote' } }],
    };
    const save = base(city, { placed: [rec('city_hall', 0, 0, 'city-1'), rec('city_house', 9, 0, 'city-2'), rec('city_dining', 18, 0, 'city-3')] });
    const out = upgradeCity30(clone(save)) as Loose;
    expect(out.city.objects['city-3'].stock.borscht).toBe(2);
    expect(out.inv.compote).toBe(1); // its dining area is gone: the party gets it
    expect(units(out, false)).toBe(units(save, true));
  });
  it('a packed kitchen in the box refunds its price and levels once', () => {
    const city = { unlocked: true, next: 3, objects: { 'city-1': oldObj('city_hall'), 'city-2': oldObj('city_kitchen', 2, { egg: 2 }) }, packed: ['city-2'] };
    const save = base(city, { placed: [rec('city_hall', 0, 0, 'city-1')], kit: { city_kitchen: 1 } });
    const out = upgradeCity30(clone(save)) as Loose;
    expect(out.coins).toBe(100 + 40 + 30 + 60);
    expect(out.kit).not.toHaveProperty('city_kitchen');
    expect(Object.keys(out.city.objects)).toEqual(['city-1']);
    expect(out.inv.egg).toBe(2);
    expect(units(out, false)).toBe(units(save, true));
  });
  it('buildings in the box and standing, packed or placed, keep their instance and level', () => {
    const city = {
      unlocked: true, next: 4,
      objects: { 'city-1': oldObj('city_hall'), 'city-2': oldObj('city_house', 2), 'city-3': oldObj('city_well', 1) },
      packed: ['city-3'],
    };
    const out = upgradeCity30(clone(base(city, { placed: [rec('city_hall', 0, 0, 'city-1'), rec('city_house', 9, 0, 'city-2')], kit: { city_well: 1 } }))) as Loose;
    expect(out.city.objects['city-2'].level).toBe(2);
    expect(out.city.objects['city-3'].level).toBe(1);
    expect(out.city.packed).toEqual(['city-3']);
    expect(out.kit.city_well).toBe(1);
  });
  it('a standing building with no instance gets one, and the next id stays above every uid', () => {
    const city = { unlocked: true, next: 1, objects: { 'city-7': oldObj('city_hall') } };
    const out = upgradeCity30(clone(base(city, { placed: [rec('city_hall', 0, 0, 'city-7'), rec('city_house', 9, 0)] }))) as Loose;
    const house = out.placed.find((p: Loose) => p.id === 'city_house');
    expect(out.city.objects[house.uid].kind).toBe('city_house');
    expect(out.city.next).toBeGreaterThan(8);
    expect(new Set(Object.keys(out.city.objects)).size).toBe(2);
  });
  it('output through normalCity loses nothing', () => {
    const { save } = fullTown();
    const out = upgradeCity30(clone(save)) as Loose;
    expect(normalCity(clone(out.city))).toEqual(out.city);
    const lone = upgradeCity30(clone(base({ unlocked: true, next: 2, objects: { 'city-1': oldObj('city_hall') } }, { placed: [rec('city_hall', 0, 0, 'city-1')] }))) as Loose;
    expect(normalCity(clone(lone.city))).toEqual(lone.city);
  });
  it('a save with no town at all comes out as a fresh one', () => {
    const out = upgradeCity30({ coins: 3 }) as Loose;
    expect(out.coins).toBe(3);
    expect(out.city).toEqual(freshCity());
  });
});

describe('town: through the real save chain', () => {
  it('a minimal v28 save comes out as v31 with no town', () => {
    const old = { ...freshSave(), v: 28 } as Loose;
    delete old.city;
    const s = migrate(clone(old));
    expect(s.v).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBe(31);
    expect(s.city).toEqual(freshCity());
    expect(s.city.towns).toEqual([]);
  });
  it('a v30 save with an old town comes out as v31 with towns and nothing lost', () => {
    const { save, refund } = fullTown();
    const s = migrate(clone(save));
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.city.towns).toHaveLength(1);
    expect(s.city.towns[0].hall).toBe('city-1');
    expect(s.city.towns[0].roads).toEqual([tileKey(1, 1), tileKey(2, 1)]);
    expect(s.coins).toBe(save.coins + refund);
    expect(units(s, false)).toBe(units(save, true));
    expect(s.placed.map((p) => p.id)).not.toContain('city_dining');
    expect(migrate(clone(s) as Loose)).toEqual(s);
  });
  it('a v30 save that never had a town stays townless', () => {
    const s = migrate(clone(base(freshCity())));
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.city.towns).toEqual([]);
    expect(s.coins).toBe(100);
  });
});
