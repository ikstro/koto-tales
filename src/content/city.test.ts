import { describe, expect, it } from 'vitest';
import {
  BAKERY_GIFT, CITY, CITY_KINDS, CITY_MOST, CITY_PRICES, CITY_OPEN, DECOR, isDecor, houseNeed, showCheers, soldierEvery, soldierWin, soldiersOf, trainTo, FARM_BASKET, JOBS, LEVELS, PRODUCT_PRICES, SELL_PRICES, UPGRADES, advanceJob, arrive, buyProduct, canUpgrade, cheer, claimHall,
  collectJar, dishCount, hallToRaise, finishMeal, flagOf, fountainCheers, freshCity, grantHall, hallFits, hallsAllowed, moveIn, freshTown, giftReady, guardWin, levelOf, mealPrice, nextDish, normalCity, pantrySize, places,
  reserveMeal, seats, sell, spend, staff, startJob, stockCount, takeGift, takesNewcomer, townAt, transfer, upgrade, upgradeCity30, upgradeCity31, workerOf,
  type CityKind, type CityObject, type CityThing, type Resident, type Stock, type Town, type Wallet,
} from './city';
import { WISHES, grant } from './townWishes';
import { OWN_DISHES, RECIPES } from './recipes';
import { migrate, freshSave, SAVE_VERSION } from '../systems/save';
import { tileAt, tileKey } from './townRoads';

const wallet = (coins = 0, inv: Stock = {}): Wallet => ({ coins, inv, city: freshCity() });
const restaurant = (stock: Stock = {}, level = 0): CityObject => ({ uid: 'city-9', kind: 'city_restaurant', level, stock, job: null, jar: 0, day: 0 });
const house = (uid = 'city-1', level = 0): CityObject => ({ uid, kind: 'city_house', level, stock: {}, job: null, jar: 0, day: 0 });
const resident = (id: number, over: Partial<Resident> = {}): Resident => ({ id, home: 'city-1', look: 0, hunger: CITY.mealSeconds, meal: null, job: null, ...over });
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
    // step 3: a hall with another instance begins another town
    claimHall(s, 'city-2', 100, 100);
    expect(s.towns).toHaveLength(2);
    expect(s.towns[1]).toMatchObject({ id: 2, hall: 'city-2' });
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
    expect(t.level).toBe(LEVELS.length);
    expect(t.joy).toBe(CITY.joy - 1);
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
    expect(normalCity(clone(out.city))).toEqual({ ...out.city, halls: 1 }); // the old save is given its one hall
    const lone = upgradeCity30(clone(base({ unlocked: true, next: 2, objects: { 'city-1': oldObj('city_hall') } }, { placed: [rec('city_hall', 0, 0, 'city-1')] }))) as Loose;
    expect(normalCity(clone(lone.city))).toEqual({ ...lone.city, halls: 1 });
  });
  it('a save with no town at all comes out as a fresh one', () => {
    const out = upgradeCity30({ coins: 3 }) as Loose;
    expect(out.coins).toBe(3);
    expect(out.city).toEqual(freshCity());
  });
});

describe('town: through the real save chain', () => {
  it('a minimal v28 save comes out as the current version with no town', () => {
    const old = { ...freshSave(), v: 28 } as Loose;
    delete old.city;
    const s = migrate(clone(old));
    expect(s.v).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBe(32);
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

// ─── step 2: work, the joy ring, the shop, gifts, levels ───────────────────

const thing = (kind: CityThing, uid: string, over: Partial<CityObject> = {}): CityObject => ({ uid, kind, level: 0, stock: {}, job: null, jar: 0, day: 0, ...over });
const spot = (uid: string, kind: CityKind) => ({ uid, kind: kind as CityThing });
const itemsOf = (w: Wallet): number => sum(w.inv);

describe('town: step 2', () => {
  it('the hall sells the first kinds, deeds open the rest', () => {
    expect(CITY_OPEN).toContain('city_hall');
    expect(CITY_OPEN).not.toContain('city_tower');
    expect(freshCity().open).toEqual([...CITY_OPEN]);
    expect(levelOf({ level: 0 })).toBe(LEVELS[0]);
    expect(levelOf({ level: 2 })).toBe(LEVELS[1]);
    expect(levelOf({ level: 99 })).toBe(LEVELS[LEVELS.length - 1]);
  });

  describe('work', () => {
    it('staff gives one free resident to each place of work, restaurants first, and ignores other buildings', () => {
      const t = townOf([resident(1), resident(2), resident(3)]);
      const places = [spot('city-10', 'city_shop'), spot('city-9', 'city_restaurant'), spot('city-11', 'city_well'), spot('city-12', 'city_house')];
      expect(staff(t, places, () => true)).toBe(true);
      expect(t.residents.map((r) => r.job)).toEqual(['city-9', 'city-10', null]);
      expect(workerOf(t, 'city-9')?.id).toBe(1);
      expect(workerOf(t, 'city-10')?.id).toBe(2);
      expect(workerOf(t, 'city-11')).toBeUndefined();
      expect(staff(t, places, () => true)).toBe(false);
    });
    it('every working kind has a job, in a fixed order, equal kinds by number', () => {
      for (const kind of ['city_restaurant', 'city_shop', 'city_bakery', 'city_farm', 'city_guard'] as const) expect(JOBS[kind]).toBeTruthy();
      const t = townOf([1, 2, 3].map((i) => resident(i)));
      staff(t, [spot('city-12', 'city_guard'), spot('city-11', 'city_guard'), spot('city-5', 'city_farm')], () => true);
      expect(t.residents.map((r) => r.job)).toEqual(['city-5', 'city-11', 'city-12']);
    });
    it('only free residents work', () => {
      const t = townOf([resident(1), resident(2), resident(3)]);
      staff(t, [spot('city-9', 'city_restaurant'), spot('city-10', 'city_shop')], (r) => r.id !== 1);
      expect(t.residents.map((r) => r.job)).toEqual([null, 'city-9', 'city-10']);
    });
    it('fewer residents than places: the rest wait empty', () => {
      const t = townOf([resident(1)]);
      staff(t, [spot('city-9', 'city_restaurant'), spot('city-10', 'city_shop')], () => true);
      expect(t.residents[0].job).toBe('city-9');
      expect(workerOf(t, 'city-10')).toBeUndefined();
    });
    it('a place that is gone frees its worker; a resident that is gone frees the job', () => {
      const t = townOf([resident(1), resident(2)]);
      const both = [spot('city-9', 'city_restaurant'), spot('city-10', 'city_shop')];
      staff(t, both, () => true);
      expect(staff(t, [both[1]], () => true)).toBe(true);
      expect(t.residents.map((r) => r.job)).toEqual([null, 'city-10']);
      // the restaurant is back: the free one takes it
      staff(t, both, () => true);
      expect(t.residents.map((r) => r.job)).toEqual(['city-9', 'city-10']);
      // a resident leaves: the other one keeps the shop, the restaurant waits
      t.residents.splice(0, 1);
      expect(staff(t, both, () => true)).toBe(false);
      expect(t.residents[0].job).toBe('city-10');
      expect(workerOf(t, 'city-9')).toBeUndefined();
      // not free any more (their house left the road): the job is freed
      expect(staff(t, [both[1]], () => false)).toBe(true);
      expect(t.residents[0].job).toBeNull();
    });
    it('never the same job twice', () => {
      const t = townOf([resident(1, { job: 'city-9' }), resident(2, { job: 'city-9' })]);
      const both = [spot('city-9', 'city_restaurant'), spot('city-10', 'city_shop')];
      expect(staff(t, both, () => true)).toBe(true);
      expect(t.residents.map((r) => r.job)).toEqual(['city-9', 'city-10']);
    });
    it('invariant over many shapes: one job per resident, one resident per place, only real places', () => {
      const kinds: CityKind[] = ['city_restaurant', 'city_shop', 'city_bakery', 'city_farm', 'city_guard', 'city_well', 'city_house'];
      for (let people = 0; people <= 6; people++) {
        for (let mask = 0; mask < 1 << kinds.length; mask++) {
          const places = kinds.flatMap((k, i) => (mask & (1 << i) ? [spot(`city-${20 + i}`, k)] : []));
          const t = townOf(Array.from({ length: people }, (_, i) => resident(i + 1)));
          staff(t, places, (r) => r.id % 5 !== 0);
          const jobs = t.residents.flatMap((r) => (r.job ? [r.job] : []));
          expect(new Set(jobs).size).toBe(jobs.length);
          for (const j of jobs) expect(places.some((p) => p.uid === j && JOBS[p.kind])).toBe(true);
          const staffed = places.filter((p) => JOBS[p.kind]).length;
          const freeFolk = t.residents.filter((r) => r.id % 5 !== 0).length;
          expect(jobs.length).toBe(Math.min(staffed, freeFolk));
        }
      }
    });
  });

  describe('the joy ring', () => {
    it('cheer lights studs, then raises the level at each full ring, then pays and starts again', () => {
      const w = wallet();
      const t = townOf();
      for (let round = 1; round < LEVELS.length; round++) {
        for (let i = 1; i < CITY.joy; i++) {
          expect(cheer(w, t)).toBe('stud');
          expect(t.joy).toBe(i);
        }
        expect(cheer(w, t)).toBe('level');
        expect(t.level).toBe(round + 1);
        expect(t.joy).toBe(0);
      }
      expect(w.coins).toBe(0);
      for (let i = 1; i < CITY.joy; i++) expect(cheer(w, t)).toBe('stud');
      expect(cheer(w, t)).toBe('ring');
      expect(t.level).toBe(LEVELS.length);
      expect(t.joy).toBe(0);
      expect(w.coins).toBe(CITY.joyCoins);
      expect(w.city.earned).toBe(CITY.joyCoins);
      for (let i = 1; i < CITY.joy; i++) expect(cheer(w, t)).toBe('stud');
      expect(w.coins).toBe(CITY.joyCoins);
      expect(cheer(w, t)).toBe('ring');
      expect(w.coins).toBe(2 * CITY.joyCoins);
    });
  });

  describe('the shop', () => {
    it('sell pays the price for each thing it buys, one at a time', () => {
      for (const [id, price] of Object.entries(SELL_PRICES) as [keyof typeof SELL_PRICES, number][]) {
        const w = wallet(3, { [id]: 2 });
        expect(sell(w, id)).toBe(price);
        expect(w.coins).toBe(3 + price);
        expect(w.inv[id]).toBe(1);
        expect(w.city.earned).toBe(price);
      }
    });
    it('sell refuses what is not carried and what it does not buy', () => {
      const w = wallet(3, { apple: 2, feather: 0 });
      expect(sell(w, 'feather')).toBe(0);
      expect(sell(w, 'crystal_red')).toBe(0);
      expect(sell(w, 'apple')).toBe(0);
      expect(w.coins).toBe(3);
      expect(w.inv).toEqual({ apple: 2, feather: 0 });
      expect(w.city.earned).toBe(0);
    });
  });

  describe('morning gifts, the fountain and the guard', () => {
    it('a bakery gives its pie once a day', () => {
      const w = wallet();
      const o = thing('city_bakery', 'city-8');
      expect(giftReady(o, 1)).toBe(true);
      expect(takeGift(w, o, 1)).toEqual([BAKERY_GIFT]);
      expect(w.inv[BAKERY_GIFT]).toBe(1);
      expect(o.day).toBe(2);
      expect(giftReady(o, 1)).toBe(false);
      expect(takeGift(w, o, 1)).toBeNull();
      expect(w.inv[BAKERY_GIFT]).toBe(1);
      expect(takeGift(w, o, 2)).toEqual([BAKERY_GIFT]);
      expect(w.inv[BAKERY_GIFT]).toBe(2);
    });
    it('a farm gives its basket once a day', () => {
      const w = wallet(0, { egg: 1 });
      const o = thing('city_farm', 'city-8');
      expect(takeGift(w, o, 3)).toEqual([...FARM_BASKET]);
      expect(w.inv.egg).toBe(2);
      expect(w.inv.carrot).toBe(1);
      expect(w.inv.potato).toBe(1);
      expect(takeGift(w, o, 3)).toBeNull();
      expect(itemsOf(w)).toBe(1 + FARM_BASKET.length);
    });
    it('a new building gives at once, on the very first day of a game too', () => {
      const w = wallet();
      expect(giftReady(thing('city_farm', 'city-8'), 0)).toBe(true);
      expect(takeGift(w, thing('city_bakery', 'city-9'), 0)).toEqual([BAKERY_GIFT]);
      expect(fountainCheers(thing('city_fountain', 'city-7'), 0)).toBe(true);
    });
    it('each building keeps its own day', () => {
      const w = wallet();
      const a = thing('city_bakery', 'city-8');
      const b = thing('city_bakery', 'city-9');
      takeGift(w, a, 1);
      expect(giftReady(b, 1)).toBe(true);
    });
    it('no other building has a gift', () => {
      const w = wallet();
      for (const kind of ['city_restaurant', 'city_shop', 'city_fountain', 'city_guard', 'city_house'] as const) {
        const o = thing(kind, 'city-8');
        expect(giftReady(o, 5)).toBe(false);
        expect(takeGift(w, o, 5)).toBeNull();
      }
      expect(w.inv).toEqual({});
    });
    it('a fountain cheers once a day, and only a fountain', () => {
      const f = thing('city_fountain', 'city-7');
      expect(fountainCheers(f, 1)).toBe(true);
      expect(f.day).toBe(2);
      expect(fountainCheers(f, 1)).toBe(false);
      expect(fountainCheers(f, 2)).toBe(true);
      expect(fountainCheers(thing('city_well', 'city-6'), 9)).toBe(false);
    });
    it('a guard win puts coins into the box up to the jar limit', () => {
      const g = thing('city_guard', 'city-5');
      expect(guardWin(g)).toBe(CITY.guardCoins);
      expect(g.jar).toBe(CITY.guardCoins);
      g.jar = CITY.jar - 1;
      expect(guardWin(g)).toBe(1);
      expect(g.jar).toBe(CITY.jar);
      expect(guardWin(g)).toBe(0);
      expect(g.jar).toBe(CITY.jar);
      expect(guardWin(thing('city_restaurant', 'city-4'))).toBe(0);
    });
    it('a guard box is emptied like a jar', () => {
      const w = wallet();
      const g = thing('city_guard', 'city-5');
      guardWin(g);
      guardWin(g);
      expect(collectJar(w, g)).toBe(2 * CITY.guardCoins);
      expect(w.coins).toBe(2 * CITY.guardCoins);
    });
  });

  describe('the bakery counter', () => {
    const bakery = () => thing('city_bakery', 'city-8');
    it('a bun takes nothing from a pantry, takes the window time and pays the snack price', () => {
      const at = bakery();
      const r = resident(1);
      const t = townOf([r]);
      expect(reserveMeal(t, r, at)).toBe(true);
      expect(at.stock).toEqual({});
      expect(r.meal).toEqual({ at: 'city-8', dish: BAKERY_GIFT, left: CITY.snackSeconds, seat: 0 });
      expect(finishMeal(at, r)).toBe(0); // still eating
      r.meal!.left = 0;
      expect(finishMeal(at, r)).toBe(CITY.snackPrice);
      expect(at.jar).toBe(CITY.snackPrice);
      expect(r.meal).toBeNull();
      expect(r.hunger).toBe(0);
      expect(finishMeal(at, r)).toBe(0);
      expect(at.jar).toBe(CITY.snackPrice);
    });
    it('two window seats, a full jar or a small hunger refuse', () => {
      const at = bakery();
      const folk = [1, 2, 3].map((i) => resident(i));
      const t = townOf(folk);
      expect(seats(at)).toBe(2);
      expect(reserveMeal(t, folk[0], at)).toBe(true);
      expect(reserveMeal(t, folk[1], at)).toBe(true);
      expect(reserveMeal(t, folk[2], at)).toBe(false);
      const full = bakery();
      full.jar = CITY.jar;
      const r = resident(4);
      expect(reserveMeal(townOf([r]), r, full)).toBe(false);
      const calm = resident(5, { hunger: 1 });
      expect(reserveMeal(townOf([calm]), calm, bakery())).toBe(false);
    });
    it('the jar never goes over its limit', () => {
      const at = bakery();
      at.jar = CITY.jar - 1;
      const r = resident(1, { meal: { at: at.uid, dish: BAKERY_GIFT, left: 0, seat: 0 } });
      expect(finishMeal(at, r)).toBe(1);
      const r2 = resident(2, { meal: { at: at.uid, dish: BAKERY_GIFT, left: 0, seat: 1 } });
      expect(finishMeal(at, r2)).toBe(0);
      expect(at.jar).toBe(CITY.jar);
    });
    it('the shop, the farm, a house and a guard tower are no places to eat', () => {
      for (const kind of ['city_shop', 'city_farm', 'city_house', 'city_guard'] as const) {
        const r = resident(1);
        expect(reserveMeal(townOf([r]), r, thing(kind, 'city-3', { stock: { borscht: 3 } }))).toBe(false);
      }
    });
  });

  describe('levels and newcomers', () => {
    const folk = (n: number) => Array.from({ length: n }, (_, i) => resident(i + 1, { home: 'city-0' }));
    it('level 1 holds the first residents without water, then stops', () => {
      const h = house('city-1', 2);
      const t = townOf(folk(LEVELS[0].residents - 1));
      expect(takesNewcomer(t, h, false)).toBe(true);
      t.residents.push(resident(99, { home: 'city-0' }));
      expect(takesNewcomer(t, h, false)).toBe(false);
      expect(takesNewcomer(t, h, true)).toBe(false);
    });
    it('from level 2 a house takes newcomers only with water', () => {
      const h = house();
      const t = { ...townOf(folk(LEVELS[0].residents)), level: 2 };
      expect(takesNewcomer(t, h, false)).toBe(false);
      expect(takesNewcomer(t, h, true)).toBe(true);
      const t3 = { ...townOf(folk(LEVELS[1].residents)), level: 3 };
      expect(takesNewcomer(t3, h, false)).toBe(false);
      expect(takesNewcomer(t3, h, true)).toBe(true);
    });
    it('the level caps the number of residents, never above the town limit', () => {
      const h = house('city-1', 2);
      const t2 = { ...townOf(folk(LEVELS[1].residents)), level: 2 };
      expect(takesNewcomer(t2, h, true)).toBe(false);
      const t3 = { ...townOf(folk(CITY.residents)), level: 3 };
      expect(takesNewcomer(t3, h, true)).toBe(false);
      expect(Math.max(...LEVELS.map((l) => l.residents))).toBeLessThanOrEqual(CITY.residents);
    });
    it('a house takes only as many as it has places, and only a house takes any', () => {
      const t = { ...townOf([resident(1), resident(2)]), level: 3 }; // both live in city-1
      expect(takesNewcomer(t, house('city-1', 0), false)).toBe(false); // 2 places
      expect(takesNewcomer(t, house('city-1', 0), true)).toBe(true); // 3 with water
      expect(takesNewcomer(t, house('city-1', 1), true)).toBe(true);
      expect(takesNewcomer(t, restaurant(), true)).toBe(false);
    });
  });

  describe('conservation', () => {
    it('sell: coins grow by the price, items fall by one', () => {
      const w = wallet(10, { crystal_blue: 1, apple: 2 });
      const [c, i] = [w.coins, itemsOf(w)];
      const price = sell(w, 'crystal_blue');
      expect(w.coins).toBe(c + price);
      expect(itemsOf(w)).toBe(i - 1);
      expect(sell(w, 'crystal_blue')).toBe(0);
      expect(w.coins).toBe(c + price);
      expect(itemsOf(w)).toBe(i - 1);
    });
    it('takeGift: only items grow, by the gift, and not twice a day', () => {
      for (const kind of ['city_bakery', 'city_farm'] as const) {
        const w = wallet(7, { apple: 1 });
        const o = thing(kind, 'city-8');
        const got = takeGift(w, o, 4)!;
        expect(w.coins).toBe(7);
        expect(itemsOf(w)).toBe(1 + got.length);
        takeGift(w, o, 4);
        expect(itemsOf(w)).toBe(1 + got.length);
      }
    });
    it('cheer: nothing changes until the ring is full at the top level, then exactly joyCoins', () => {
      const w = wallet(5, { apple: 1 });
      const t = { ...townOf(), level: LEVELS.length };
      for (let i = 1; i < CITY.joy; i++) {
        cheer(w, t);
        expect([w.coins, itemsOf(w)]).toEqual([5, 1]);
      }
      expect(cheer(w, t)).toBe('ring');
      expect([w.coins, itemsOf(w)]).toEqual([5 + CITY.joyCoins, 1]);
    });
    it('a level-up pays nothing', () => {
      const w = wallet(5);
      const t = townOf();
      for (let i = 0; i < CITY.joy; i++) cheer(w, t);
      expect(t.level).toBe(2);
      expect(w.coins).toBe(5);
    });
  });

  describe('normalCity of step 2', () => {
    const raw = (): Loose => ({
      unlocked: true,
      next: 1,
      objects: {
        'city-1': thing('city_house', 'city-1'),
        'city-2': thing('city_restaurant', 'city-2'),
        'city-3': thing('city_shop', 'city-3'),
        'city-4': thing('city_bakery', 'city-4', { jar: 500, stock: { apple: 2 }, day: 3 }),
        'city-5': thing('city_hall', 'city-5'),
      },
      packed: [],
      towns: [{
        hall: 'city-5', x: 0, z: 0, level: 2, joy: 3, roads: [], nextResident: 16, wished: 5, wishIn: 12,
        residents: [
          { id: 10, home: 'city-1', look: 0, hunger: 1, meal: null, job: 'city-2' },
          { id: 11, home: 'city-1', look: 1, hunger: 1, meal: null, job: 'city-2' }, // second worker of one place
          { id: 12, home: 'city-1', look: 2, hunger: 1, meal: null, job: 'city-1' }, // a house is no workplace
          { id: 13, home: 'city-1', look: 3, hunger: 1, meal: null, job: 'city-99' }, // dangling
          { id: 14, home: 'city-1', look: 4, hunger: 1, meal: { at: 'city-4', dish: 'babusia_pie', left: 2, seat: 1 }, job: 'city-3' },
          { id: 15, home: 'city-77', look: 5, hunger: 1, meal: null, job: null }, // dangling home
        ],
        wishes: [
          { id: 7, who: 10, kind: 'bring', what: 'apple', goal: 2, have: 5 },
          { id: 8, who: 11, kind: 'music', what: '', goal: 0, have: 0 },
          { id: 9, who: 14, kind: 'place', what: 'lamp', goal: 1, have: 0 },
        ],
      }],
      open: ['city_tower', 'city_road', 'bogus', 5, 'city_hall'],
      deeds: { city_tower: 4, city_bakery: 7.8, bogus: 1, city_road: 1 },
      counts: { watered: -3, harvests: 2.9, cooked: 'x' },
    });
    it('keeps valid workers, one a place, and drops the broken jobs', () => {
      const t = normalCity(raw()).towns[0];
      expect(t.residents.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
      expect(t.residents.map((r) => r.job)).toEqual(['city-2', null, null, null, 'city-3']);
    });
    it('a meal at the bakery is kept, a meal at the shop is not', () => {
      const t = normalCity(raw()).towns[0];
      expect(t.residents[4].meal).toMatchObject({ at: 'city-4', dish: 'babusia_pie', seat: 1 });
      const r = raw();
      r.towns[0].residents[4].meal.at = 'city-3';
      expect(normalCity(r).towns[0].residents[4].meal).toBeNull();
    });
    it('keeps valid wishes under the new number of their asker, and clamps the numbers', () => {
      const t = normalCity(raw()).towns[0];
      expect(t.wishes).toEqual([
        { id: 1, who: 1, kind: 'bring', what: 'apple', goal: 2, have: 2 },
        { id: 2, who: 2, kind: 'music', what: '', goal: 1, have: 0 },
        { id: 3, who: 5, kind: 'place', what: 'lamp', goal: 1, have: 0 },
      ]);
      expect(t.wishes.length).toBeLessThanOrEqual(WISHES.open);
      expect(t.level).toBe(2);
      expect(t.joy).toBe(3);
      expect(t.wished).toBe(5);
      expect(t.wishIn).toBe(12);
    });
    it('drops wishes of a bad kind, of unknown or gone askers and a second wish of one asker', () => {
      const r = raw();
      r.towns[0].wishes = [
        { id: 1, who: 10, kind: 'nope', what: 'apple', goal: 1, have: 0 },
        { id: 2, who: 99, kind: 'bring', what: 'apple', goal: 1, have: 0 },
        { id: 3, who: 15, kind: 'bring', what: 'apple', goal: 1, have: 0 },
      ];
      expect(normalCity(r).towns[0].wishes).toEqual([]);
      r.towns[0].wishes = [
        { id: 1, who: 10, kind: 'bring', what: 'apple', goal: 1, have: 0 },
        { id: 2, who: 10, kind: 'defend', what: '', goal: 4, have: 0 },
        { id: 3, who: 10, kind: 'music', what: '', goal: 4, have: 0 },
      ];
      expect(normalCity(r).towns[0].wishes).toHaveLength(1);
      r.towns[0].wishes = Array.from({ length: 6 }, (_, i) => ({ id: i, who: 10 + i, kind: 'music', what: '', goal: 4, have: 0 }));
      expect(normalCity(r).towns[0].wishes.length).toBeLessThanOrEqual(WISHES.open);
    });
    it('keeps the jars of coin holders and drops the stock of non-restaurants', () => {
      const c = normalCity(raw());
      expect(c.objects['city-4'].jar).toBe(CITY.jar);
      expect(c.objects['city-4'].stock).toEqual({});
      expect(c.objects['city-4'].day).toBe(3);
      expect(c.objects['city-3'].jar).toBe(0);
    });
    it('open always has the first kinds, takes only real kinds, and deeds exclude open ones', () => {
      const c = normalCity(raw());
      expect(c.open).toEqual([...CITY_OPEN, 'city_tower']);
      expect(c.deeds).toEqual({ city_bakery: 7 });
      expect(c.counts).toEqual({ watered: 0, harvests: 2, cooked: 0, waves: 0 });
    });
    it('is idempotent and survives JSON', () => {
      const once = normalCity(raw());
      expect(normalCity(once)).toEqual(once);
      expect(normalCity(JSON.parse(JSON.stringify(once)))).toEqual(once);
    });
  });

  describe('v31 to v32', () => {
    const v31 = (objects: Loose, over: Loose = {}, unlocked = true): Loose => base({ unlocked, next: 9, objects }, { v: 31, ...over });
    const hall = () => thing('city_hall', 'city-1');
    it('a water tower the child already owns keeps its kind open', () => {
      const placed = upgradeCity31(clone(v31({ 'city-1': hall(), 'city-2': thing('city_tower', 'city-2') }))) as Loose;
      expect(placed.city.open).toContain('city_tower');
      const inKit = upgradeCity31(clone(v31({ 'city-1': hall() }, { kit: { city_tower: 1 } }))) as Loose;
      expect(inKit.city.open).toContain('city_tower');
      const none = upgradeCity31(clone(v31({ 'city-1': hall() }))) as Loose;
      expect(none.city.open).not.toContain('city_tower');
    });
    it('a town that has begun gets a shop in the box, once', () => {
      const out = upgradeCity31(clone(v31({ 'city-1': hall() }))) as Loose;
      expect(out.kit.city_shop).toBe(1);
      const again = upgradeCity31(clone(out)) as Loose;
      expect(again.kit.city_shop).toBe(1);
    });
    it('no shop is added to a town that has one, to a shop already in the box, or to a town not begun', () => {
      const has = upgradeCity31(clone(v31({ 'city-1': hall(), 'city-3': thing('city_shop', 'city-3') }))) as Loose;
      expect(has.kit.city_shop).toBeUndefined();
      const boxed = upgradeCity31(clone(v31({ 'city-1': hall() }, { kit: { city_shop: 2 } }))) as Loose;
      expect(boxed.kit.city_shop).toBe(2);
      const unbegun = upgradeCity31(clone(v31({}, {}, false))) as Loose;
      expect(unbegun.kit.city_shop).toBeUndefined();
    });
    it('keeps the rest of the save and gives the new town fields', () => {
      const out = upgradeCity31(clone(v31({ 'city-1': hall() }, { coins: 77, inv: { apple: 3 } }))) as Loose;
      expect(out.coins).toBe(77);
      expect(out.inv).toEqual({ apple: 3 });
      expect(out.city.counts).toEqual({ watered: 0, harvests: 0, cooked: 0, waves: 0 });
      expect(out.city.open).toEqual([...CITY_OPEN]);
    });
    it('run twice gives the same result', () => {
      const once = upgradeCity31(clone(v31({ 'city-1': hall(), 'city-2': thing('city_tower', 'city-2') })));
      expect(upgradeCity31(clone(once))).toEqual(once);
    });
    it('migrate carries a v31 save to the current version', () => {
      const s = migrate(clone(v31({ 'city-1': hall(), 'city-2': thing('city_tower', 'city-2') })));
      expect(s.v).toBe(SAVE_VERSION);
      expect(s.city.open).toContain('city_tower');
      expect(s.kit.city_shop).toBe(1);
      expect(migrate(clone(s) as Loose)).toEqual(s);
    });
  });
});

describe('town: several towns', () => {
  const hallObj = (uid: string): CityObject => ({ uid, kind: 'city_hall', level: 0, stock: {}, job: null, jar: 0, day: 0 });
  const withTowns = (...towns: Town[]) => {
    const s = freshCity();
    s.unlocked = true;
    s.towns = towns;
    return s;
  };
  const at = (id: number, hall: string | null, x: number, z: number, over: Partial<Town> = {}): Town => ({ ...freshTown(id), hall, x, z, ...over });

  describe('claimHall', () => {
    it('the first hall makes town 1', () => {
      const s = freshCity();
      const t = claimHall(s, 'city-1', 10, 20);
      expect(s.towns).toHaveLength(1);
      expect(t).toMatchObject({ id: 1, hall: 'city-1', x: 10, z: 20 });
    });
    it('the same uid elsewhere moves that town, keeps its people, drops roads outside the new ground', () => {
      const s = freshCity();
      const t = claimHall(s, 'city-1', 0, 0);
      t.residents = [resident(1), resident(2)];
      t.roads = [tileAt(0, 0), tileAt(CITY.radius + 40, 0)];
      const moved = claimHall(s, 'city-1', 4, 4);
      expect(s.towns).toHaveLength(1);
      expect(moved.id).toBe(1);
      expect(moved).toMatchObject({ x: 4, z: 4 });
      expect(moved.residents).toHaveLength(2);
      expect(moved.roads).toEqual([tileAt(0, 0)]);
    });
    it('a different uid makes a new town with the next id', () => {
      const s = freshCity();
      claimHall(s, 'city-1', 0, 0);
      const b = claimHall(s, 'city-2', 200, 0);
      expect(s.towns.map((t) => [t.id, t.hall])).toEqual([[1, 'city-1'], [2, 'city-2']]);
      expect(b.id).toBe(2);
      expect(claimHall(s, 'city-3', 400, 0).id).toBe(3);
    });
    it('a town with no hall (an old save) is taken by the first hall put up', () => {
      const s = withTowns(at(1, null, 5, 5, { residents: [resident(1)] }));
      const t = claimHall(s, 'city-7', 50, 60);
      expect(s.towns).toHaveLength(1);
      expect(t).toMatchObject({ id: 1, hall: 'city-7', x: 50, z: 60 });
      expect(t.residents).toHaveLength(1);
    });
  });

  describe('hallFits', () => {
    it('is free with no towns', () => {
      expect(hallFits(freshCity(), null, 0, 0)).toBe(true);
    });
    it('refuses nearer than CITY.apart and allows exactly CITY.apart', () => {
      const s = withTowns(at(1, 'city-1', 0, 0));
      expect(hallFits(s, null, CITY.apart - 1, 0)).toBe(false);
      expect(hallFits(s, null, CITY.apart, 0)).toBe(true);
      expect(hallFits(s, 'city-2', 0, 0)).toBe(false);
    });
    it('the hall own town does not count when it is put up again', () => {
      const s = withTowns(at(1, 'city-1', 0, 0));
      expect(hallFits(s, 'city-1', 3, 3)).toBe(true);
    });
    it('a town with hall null does not count', () => {
      const s = withTowns(at(1, null, 0, 0));
      expect(hallFits(s, null, 1, 1)).toBe(true);
    });
  });

  describe('hallToRaise', () => {
    const packedHalls = (s: ReturnType<typeof withTowns>, ...uids: string[]) => {
      for (const uid of uids) s.objects[uid] = hallObj(uid);
      s.packed.push(...uids);
      return s;
    };
    it('on a sleeping town ground, its own hall wakes it (not the first one in the box)', () => {
      const s = packedHalls(withTowns(at(1, 'city-1', 0, 0), at(2, 'city-2', 200, 0)), 'city-1', 'city-2');
      expect(hallToRaise(s, 2, 203, 4)).toBe('city-2');
      expect(hallFits(s, 'city-2', 203, 4)).toBe(true);
      // the old way picked city-1, and town 2's own ground said «a town is already here»
      expect(hallFits(s, 'city-1', 203, 4)).toBe(false);
    });
    it('away from sleeping towns, a hall never put up begins a new town before a packed one moves', () => {
      const s = packedHalls(withTowns(at(1, 'city-1', 0, 0)), 'city-1');
      expect(hallToRaise(s, 2, 400, 0)).toBe(null);
      expect(hallToRaise(s, 1, 400, 0)).toBe('city-1');
    });
    it('with no packed hall, a new one', () => {
      expect(hallToRaise(withTowns(at(1, 'city-1', 0, 0)), 1, 400, 0)).toBe(null);
    });
  });

  describe('hallsAllowed / grantHall', () => {
    it('is 0 while the town is not unlocked, 1 at the start', () => {
      expect(hallsAllowed(freshCity())).toBe(0);
      expect(hallsAllowed(withTowns(at(1, 'city-1', 0, 0)))).toBe(1);
    });
    it('2 once any town is level 2, 3 once any is level 3, never above CITY.towns', () => {
      expect(hallsAllowed(withTowns(at(1, 'a', 0, 0), at(2, 'b', 200, 0, { level: 2 })))).toBe(2);
      expect(hallsAllowed(withTowns(at(1, 'a', 0, 0, { level: 3 })))).toBe(3);
      expect(hallsAllowed(withTowns(at(1, 'a', 0, 0, { level: 9 })))).toBeLessThanOrEqual(CITY.towns);
    });
    it('grantHall counts one at a time and says false when nothing is due', () => {
      const s = withTowns(at(1, 'a', 0, 0));
      s.halls = 1;
      expect(grantHall(s)).toBe(false);
      expect(s.halls).toBe(1);
      s.towns[0].level = 2;
      expect(grantHall(s)).toBe(true);
      expect(s.halls).toBe(2);
      expect(grantHall(s)).toBe(false);
    });
    it('at level 3 from 1 hall it gives two and then stops', () => {
      const s = withTowns(at(1, 'a', 0, 0, { level: 3 }));
      s.halls = 1;
      expect([grantHall(s), grantHall(s), grantHall(s)]).toEqual([true, true, false]);
      expect(s.halls).toBe(3);
    });
    it('a locked town grants nothing', () => {
      expect(grantHall(freshCity())).toBe(false);
    });
  });

  describe('flagOf', () => {
    it('ids 1, 2, 3 give 0, 1, 2 and any id stays inside 0…2', () => {
      expect([1, 2, 3].map((id) => flagOf({ id }))).toEqual([0, 1, 2]);
      for (const id of [-5, 0, 4, 7, 100]) {
        const f = flagOf({ id });
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThanOrEqual(2);
      }
    });
  });

  describe('moveIn', () => {
    const setup = () => {
      const a = at(1, 'h1', 0, 0, {
        residents: [resident(1, { home: 'city-1', job: 'city-2', meal: { at: 'city-3', dish: 'babusia_pie', left: 1, seat: 0 } }), resident(2, { home: 'city-4' }), resident(3, { home: 'city-1' })],
        wishes: [{ id: 1, who: 1, kind: 'music', what: '', goal: 1, have: 0 }, { id: 2, who: 2, kind: 'music', what: '', goal: 1, have: 0 }],
      });
      const b = at(2, 'h2', 200, 0, { residents: [resident(1, { home: 'city-9' }), resident(2, { home: 'city-9' })] });
      return { s: withTowns(a, b), a, b };
    };
    const total = (s: ReturnType<typeof freshCity>) => s.towns.reduce((n, t) => n + t.residents.length, 0);
    it('residents whose home is among the houses join this town fresh', () => {
      const { s, a, b } = setup();
      const before = total(s);
      expect(moveIn(s, b, ['city-1'])).toBe(2);
      expect(total(s)).toBe(before);
      expect(a.residents.map((r) => r.home)).toEqual(['city-4']);
      expect(b.residents).toHaveLength(4);
      const joined = b.residents.slice(2);
      expect(joined.map((r) => r.id)).toEqual([3, 4]);
      expect(new Set(b.residents.map((r) => r.id)).size).toBe(4);
      for (const r of joined) {
        expect(r.job).toBeNull();
        expect(r.meal).toBeNull();
      }
    });
    it('wishes of the movers are dropped in the old town, the others stay', () => {
      const { s, a, b } = setup();
      moveIn(s, b, ['city-1']);
      expect(a.wishes.map((w) => w.who)).toEqual([2]);
    });
    it('a house of this same town moves nobody', () => {
      const { s, b } = setup();
      const before = total(s);
      expect(moveIn(s, b, ['city-9'])).toBe(0);
      expect(total(s)).toBe(before);
    });
  });

  describe('normalCity halls', () => {
    const raw = (over: Record<string, unknown> = {}) => ({ unlocked: true, next: 1, objects: {}, packed: [], towns: [], ...over });
    it('a missing halls value in an unlocked save becomes 1, a locked save has 0', () => {
      expect(normalCity(raw()).halls).toBe(1);
      expect(normalCity(raw({ unlocked: false, halls: 2 })).halls).toBe(0);
    });
    it('values above CITY.towns are cut, a valid 2 is kept', () => {
      expect(normalCity(raw({ halls: 99 })).halls).toBe(CITY.towns);
      expect(normalCity(raw({ halls: 2 })).halls).toBe(2);
    });
  });

  describe('townAt with two towns', () => {
    const s = withTowns(at(1, 'a', 0, 0), at(2, 'b', CITY.apart, 0));
    it('each point belongs to the nearer town', () => {
      expect(townAt(s, 10, 0)?.id).toBe(1);
      expect(townAt(s, CITY.apart - 10, 0)?.id).toBe(2);
      expect(townAt(s, CITY.apart / 2 - 1, 0)?.id).toBe(1);
      expect(townAt(s, CITY.apart / 2 + 1, 0)?.id).toBe(2);
    });
    it('a point outside both radii belongs to none', () => {
      expect(townAt(s, 0, CITY.radius + 10)).toBeNull();
      expect(townAt(s, CITY.apart / 2, 1000)).toBeNull();
    });
  });
});

describe('town: the big town', () => {
  const objOf = (kind: CityObject['kind'], over: Partial<CityObject> = {}): CityObject => ({ uid: 'city-5', kind, level: 0, stock: {}, job: null, jar: 0, day: 0, ...over });
  const atLevel = (level: number, residents: Resident[] = []): Town => ({ ...freshTown(1), level, residents });
  const crowd = (n: number, home = 'city-1'): Resident[] => Array.from({ length: n }, (_, i) => resident(i + 1, { home }));

  describe('levels', () => {
    it('four levels: 4, 8, 14, 20 people; water from 2, light from 3, fun from 4', () => {
      expect(LEVELS.map((l) => l.residents)).toEqual([4, 8, 14, 20]);
      expect(LEVELS.map((l) => [l.water, l.light, l.fun])).toEqual([[false, false, false], [true, false, false], [true, true, false], [true, true, true]]);
      expect(CITY.residents).toBe(20);
      expect(levelOf({ level: 4 }).residents).toBe(20);
      expect(levelOf({ level: 9 }).residents).toBe(20);
      expect(levelOf({ level: 0 }).residents).toBe(4);
    });
    it('cheer raises a town to level 4 and at level 4 pays coins and starts the ring again', () => {
      const w = wallet();
      const t = atLevel(1);
      for (let level = 2; level <= 4; level++) {
        for (let i = 1; i < CITY.joy; i++) expect(cheer(w, t)).toBe('stud');
        expect(cheer(w, t)).toBe('level');
        expect(t.level).toBe(level);
        expect(t.joy).toBe(0);
      }
      expect(w.coins).toBe(0);
      for (let i = 1; i < CITY.joy; i++) expect(cheer(w, t)).toBe('stud');
      expect(cheer(w, t)).toBe('ring');
      expect(t.level).toBe(4);
      expect(t.joy).toBe(0);
      expect(w.coins).toBe(CITY.joyCoins);
      expect(w.city.earned).toBe(CITY.joyCoins);
    });
  });

  describe('newcomers and what a house needs', () => {
    const h = house();
    it('level 1 needs nothing, level 2 water, level 3 water and light, level 4 all three', () => {
      expect(takesNewcomer(atLevel(1), h, false, false, false)).toBe(true);
      expect(takesNewcomer(atLevel(2), h, false)).toBe(false);
      expect(takesNewcomer(atLevel(2), h, true, false, false)).toBe(true);
      expect(takesNewcomer(atLevel(3), h, true, false)).toBe(false);
      expect(takesNewcomer(atLevel(3), h, false, true)).toBe(false);
      expect(takesNewcomer(atLevel(3), h, true, true, false)).toBe(true);
      expect(takesNewcomer(atLevel(4), h, true, true, false)).toBe(false);
      expect(takesNewcomer(atLevel(4), h, true, false, true)).toBe(false);
      expect(takesNewcomer(atLevel(4), h, false, true, true)).toBe(false);
      expect(takesNewcomer(atLevel(4), h, true, true, true)).toBe(true);
    });
    it('light and fun default to true', () => {
      expect(takesNewcomer(atLevel(4), h, true)).toBe(true);
      expect(takesNewcomer(atLevel(4), h, false)).toBe(false);
    });
    it('the people of a town stop at the level number, at 20 at most', () => {
      expect(takesNewcomer(atLevel(4, crowd(19)), house('city-2'), true)).toBe(true);
      expect(takesNewcomer(atLevel(4, crowd(20)), house('city-2'), true)).toBe(false);
      expect(takesNewcomer(atLevel(3, crowd(14)), house('city-2'), true)).toBe(false);
      expect(takesNewcomer(atLevel(4, crowd(20)), house('city-2', 2), true)).toBe(false);
    });
    it('only a house takes someone', () => {
      expect(takesNewcomer(atLevel(4), objOf('city_post'), true)).toBe(false);
    });
    it('houseNeed names the first thing missing: water, then light, then fun', () => {
      expect(houseNeed(atLevel(1), false, false, false)).toBeNull();
      expect(houseNeed(atLevel(2), false, false, false)).toBe('water');
      expect(houseNeed(atLevel(2), true, false, false)).toBeNull();
      expect(houseNeed(atLevel(3), false, false, false)).toBe('water');
      expect(houseNeed(atLevel(3), true, false, false)).toBe('light');
      expect(houseNeed(atLevel(3), true, true, false)).toBeNull();
      expect(houseNeed(atLevel(4), false, false, false)).toBe('water');
      expect(houseNeed(atLevel(4), true, false, false)).toBe('light');
      expect(houseNeed(atLevel(4), true, true, false)).toBe('fun');
      expect(houseNeed(atLevel(4), true, true, true)).toBeNull();
    });
    it('houseNeed agrees with takesNewcomer', () => {
      for (let level = 1; level <= 4; level++) {
        for (const w of [false, true]) for (const l of [false, true]) for (const f of [false, true]) {
          expect(takesNewcomer(atLevel(level), h, w, l, f)).toBe(houseNeed(atLevel(level), w, l, f) === null);
        }
      }
    });
  });

  describe('the new kinds', () => {
    const NEW = ['city_power', 'city_barracks', 'city_post', 'city_hospital', 'city_station', 'city_school', 'city_fire', 'city_theatre', 'city_monument', 'city_bench', 'city_flag'] as const;
    it('every new kind is a kind and has a price; only the bench and the flag are sold from the start, the rest wait for their deeds', () => {
      for (const k of NEW) {
        expect(CITY_KINDS).toContain(k);
        expect(CITY_PRICES[k]).toBeGreaterThan(0);
        expect(CITY_OPEN.includes(k)).toBe(k === 'city_bench' || k === 'city_flag');
      }
      for (const k of CITY_KINDS) expect(CITY_PRICES[k]).toBeGreaterThanOrEqual(0);
      expect(new Set(CITY_KINDS).size).toBe(CITY_KINDS.length);
    });
    it('benches and flags: up to 6', () => {
      expect(CITY_MOST.city_bench).toBe(6);
      expect(CITY_MOST.city_flag).toBe(6);
    });
    it('the new places of work have their workers', () => {
      expect(JOBS.city_post).toBe('postman');
      expect(JOBS.city_hospital).toBe('doctor');
      expect(JOBS.city_school).toBe('teacher');
      expect(JOBS.city_fire).toBe('fireman');
      expect(JOBS.city_theatre).toBe('actor');
      expect(JOBS.city_barracks).toBeUndefined();
    });
    it('decor is the bench, the flag and the monument', () => {
      expect([...DECOR].sort()).toEqual(['city_bench', 'city_flag', 'city_monument']);
      for (const k of DECOR) expect(isDecor(k)).toBe(true);
      for (const k of ['city_house', 'city_hall', 'city_post', 'city_road', 'nonsense']) expect(isDecor(k)).toBe(false);
    });
    it('staff fills the places in order: restaurant, shop, bakery, farm, guard, hospital, post, fire, school, theatre', () => {
      const kinds = ['city_theatre', 'city_school', 'city_fire', 'city_post', 'city_hospital', 'city_guard', 'city_farm', 'city_bakery', 'city_shop', 'city_restaurant'] as const;
      const placesOf = kinds.map((kind, i) => ({ uid: `city-${i + 10}`, kind }));
      const t = atLevel(4, crowd(10));
      expect(staff(t, placesOf, () => true)).toBe(true);
      const order = ['city_restaurant', 'city_shop', 'city_bakery', 'city_farm', 'city_guard', 'city_hospital', 'city_post', 'city_fire', 'city_school', 'city_theatre'];
      order.forEach((kind, i) => expect(placesOf.find((p) => p.uid === t.residents[i].job)?.kind).toBe(kind));
      const few = atLevel(4, crowd(3));
      staff(few, placesOf, () => true);
      expect(few.residents.map((r) => placesOf.find((p) => p.uid === r.job)?.kind)).toEqual(['city_restaurant', 'city_shop', 'city_bakery']);
    });
    it('a decor piece is no place of work', () => {
      const t = atLevel(1, crowd(2));
      expect(staff(t, [{ uid: 'city-7', kind: 'city_bench' }, { uid: 'city-8', kind: 'city_monument' }], () => true)).toBe(false);
      expect(t.residents.every((r) => r.job === null)).toBe(true);
    });
  });

  describe('soldiers and the barracks', () => {
    it('a barracks keeps 3 soldiers, one more at level 1; faster blows from level 2', () => {
      expect(soldiersOf({ level: 0 })).toBe(CITY.soldiers);
      expect(soldiersOf({ level: 1 })).toBe(CITY.soldiers + 1);
      expect(soldiersOf({ level: 2 })).toBe(CITY.soldiers + 1);
      expect(soldierEvery({ level: 0 })).toBe(CITY.soldierEvery);
      expect(soldierEvery({ level: 1 })).toBe(CITY.soldierEvery);
      expect(soldierEvery({ level: 2 })).toBe(CITY.soldierFast);
      expect(CITY.soldierFast).toBeLessThan(CITY.soldierEvery);
    });
    it('a soldier win puts coins into the box, never over the jar', () => {
      const b = objOf('city_barracks');
      expect(soldierWin(b)).toBe(CITY.guardCoins);
      expect(b.jar).toBe(CITY.guardCoins);
      b.jar = CITY.jar - 1;
      expect(soldierWin(b)).toBe(1);
      expect(b.jar).toBe(CITY.jar);
      expect(soldierWin(b)).toBe(0);
      expect(b.jar).toBe(CITY.jar);
    });
    it('only a barracks gets a soldier win', () => {
      for (const k of ['city_guard', 'city_house', 'city_post', 'city_hall'] as const) {
        const o = objOf(k);
        expect(soldierWin(o)).toBe(0);
        expect(o.jar).toBe(0);
      }
    });
    it('a barracks can be bettered twice, like a tower', () => {
      expect(canUpgrade(objOf('city_barracks', { level: 0 }))).toBe(true);
      expect(canUpgrade(objOf('city_barracks', { level: 1 }))).toBe(true);
      expect(canUpgrade(objOf('city_barracks', { level: UPGRADES.length }))).toBe(false);
      expect(canUpgrade(objOf('city_post'))).toBe(false);
      expect(canUpgrade(objOf('city_theatre'))).toBe(false);
    });
  });

  describe('the theatre', () => {
    it('cheers the town once a day', () => {
      const th = objOf('city_theatre');
      expect(showCheers(th, 3)).toBe(true);
      expect(th.day).toBe(4);
      expect(showCheers(th, 3)).toBe(false);
      expect(showCheers(th, 4)).toBe(true);
      expect(th.day).toBe(5);
    });
    it('a new theatre (day 0) cheers on the first day; a later day catches up', () => {
      expect(showCheers(objOf('city_theatre'), 0)).toBe(true);
      const late = objOf('city_theatre', { day: 2 });
      expect(showCheers(late, 10)).toBe(true);
      expect(late.day).toBe(11);
    });
    it('same day-due rule as the fountain', () => {
      for (const day of [0, 1, 5]) for (const due of [0, 1, 5, 6]) {
        const a = objOf('city_theatre', { day: due });
        const b = objOf('city_fountain', { day: due });
        expect(showCheers(a, day)).toBe(fountainCheers(b, day));
        expect(a.day).toBe(b.day);
      }
    });
    it('only a theatre', () => {
      for (const k of ['city_fountain', 'city_post', 'city_house'] as const) {
        const o = objOf(k);
        expect(showCheers(o, 5)).toBe(false);
        expect(o.day).toBe(0);
      }
    });
  });

  describe('the train', () => {
    const standing = (id: number, hall: string | null = `city-${id}`): Town => ({ ...freshTown(id), hall });
    it('goes to the next town in turn whose hall stands', () => {
      const s = freshCity();
      s.towns.push(standing(1), standing(2), standing(3));
      expect(trainTo(s, s.towns[0], () => true)).toBe(s.towns[1]);
      expect(trainTo(s, s.towns[1], () => true)).toBe(s.towns[2]);
    });
    it('wraps round with three', () => {
      const s = freshCity();
      s.towns.push(standing(1), standing(2), standing(3));
      expect(trainTo(s, s.towns[2], () => true)).toBe(s.towns[0]);
    });
    it('with two towns it goes there and back', () => {
      const s = freshCity();
      s.towns.push(standing(1), standing(2));
      expect(trainTo(s, s.towns[0], () => true)).toBe(s.towns[1]);
      expect(trainTo(s, s.towns[1], () => true)).toBe(s.towns[0]);
    });
    it('null with no other town', () => {
      const s = freshCity();
      s.towns.push(standing(1));
      expect(trainTo(s, s.towns[0], () => true)).toBeNull();
    });
    it('skips a town whose hall is packed or not standing', () => {
      const s = freshCity();
      s.towns.push(standing(1), standing(2, null), standing(3));
      expect(trainTo(s, s.towns[0], () => true)).toBe(s.towns[2]);
      s.towns[1].hall = 'city-2';
      expect(trainTo(s, s.towns[0], (t) => t.id !== 2)).toBe(s.towns[2]);
      expect(trainTo(s, s.towns[0], (t) => t.id === 1)).toBeNull();
    });
  });

  describe('the school thanks', () => {
    it('the bonus is added to the coins and to earned', () => {
      const mk = () => ({ w: wallet(), t: { ...freshTown(1), wished: 1 } as Town });
      const wish = { id: 1, who: 1, kind: 'bring' as const, what: 'apple', goal: 1, have: 1 };
      const a = mk();
      a.t.wishes = [{ ...wish }];
      const plain = grant(a.w, a.t, a.t.wishes[0])!;
      const b = mk();
      b.t.wishes = [{ ...wish }];
      const bonus = grant(b.w, b.t, b.t.wishes[0], CITY.schoolCoins)!;
      expect(bonus.coins).toBe(plain.coins + CITY.schoolCoins);
      expect(b.w.coins).toBe(plain.coins + CITY.schoolCoins);
      expect(b.w.city.earned).toBe(b.w.coins);
      expect(a.w.city.earned).toBe(a.w.coins);
    });
  });

  describe('normalCity', () => {
    const raw = (over: Record<string, unknown> = {}) => ({ unlocked: true, halls: 1, ...over }) as unknown;
    const withHouse = { 'city-1': { uid: 'city-1', kind: 'city_house' } };
    it('keeps counts.waves, level 4 and a barracks jar; unknown kinds and a level above 4 are cut', () => {
      const c = normalCity(raw({
        counts: { waves: 3, watered: 2 },
        objects: { ...withHouse, 'city-2': { uid: 'city-2', kind: 'city_barracks', jar: 30 }, 'city-3': { uid: 'city-3', kind: 'city_wat', jar: 5 } },
        towns: [{ level: 9 }],
      }));
      expect(c.counts).toEqual({ watered: 2, harvests: 0, cooked: 0, waves: 3 });
      expect(c.objects['city-2'].jar).toBe(30);
      expect(c.objects['city-3']).toBeUndefined();
      expect(c.towns[0].level).toBe(4);
    });
    it('a jar is kept for coin-holders only and never above the cap', () => {
      const c = normalCity(raw({ objects: { 'city-2': { uid: 'city-2', kind: 'city_barracks', jar: 9999 }, 'city-3': { uid: 'city-3', kind: 'city_post', jar: 7 } } }));
      expect(c.objects['city-2'].jar).toBe(CITY.jar);
      expect(c.objects['city-3'].jar).toBe(0);
    });
    it('keeps up to 20 residents and drops the rest', () => {
      const residents = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, home: 'city-1', look: 0, hunger: 10, meal: null, job: null }));
      const c = normalCity(raw({ objects: withHouse, towns: [{ level: 4, residents }] }));
      expect(c.towns[0].residents).toHaveLength(20);
    });
    it('a new kind opened by a deed is kept open', () => {
      const c = normalCity(raw({ open: ['city_post', 'city_bench', 'bogus'] }));
      expect(c.open).toEqual(expect.arrayContaining([...CITY_OPEN, 'city_post', 'city_bench']));
      expect(c.open).not.toContain('bogus');
    });
    it('a save without counts.waves gets 0', () => {
      expect(normalCity(raw({ counts: { watered: 1 } })).counts.waves).toBe(0);
    });
  });
});
