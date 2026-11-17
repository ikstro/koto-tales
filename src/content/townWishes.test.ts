import { describe, expect, it } from 'vitest';
import { freshCity, freshTown, type Resident, type Stock, type Town, type Wallet, type Wish, type WishKind } from './city';
import { PRODUCTS } from './recipes';
import {
  WISHES, WISH_BUILDINGS, WISH_MONSTERS, WISH_THINGS, addTo, bringTo, countDefeat, dropWishes, grant, nextWish, possible, wishDone, wishDue, wishOf,
  type WishWorld,
} from './townWishes';

const folk = (n: number): Resident[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, home: 'city-1', look: 0, hunger: 0, meal: null, job: null }));
const townOf = (people = 5, level = 1): Town => ({ ...freshTown(1), level, residents: folk(people) });
const wallet = (coins = 0, inv: Stock = {}): Wallet => ({ coins, inv, city: freshCity() });
const wish = (over: Partial<Wish> = {}): Wish => ({ id: 1, who: 1, kind: 'bring', what: 'apple', goal: 2, have: 0, ...over });
const FULL: WishWorld = { met: ['zombie', 'skeleton'], spare: ['lamp', 'tent'], music: true };
const EMPTY: WishWorld = { met: [], spare: [], music: false };
const anyone = () => true;
/** The kind asked at turn `n` of a town with no other wishes. */
function kindAt(n: number, level: number, world: WishWorld): Wish {
  const t = townOf(5, level);
  t.wished = n;
  return nextWish(t, world, anyone)!;
}

describe('wishes: what can be asked', () => {
  it('bring is always possible', () => {
    expect(possible('bring', { level: 1 }, EMPTY)).toBe(true);
  });
  it('defeat needs a monster the party has beaten and a wish for it', () => {
    expect(possible('defeat', { level: 1 }, EMPTY)).toBe(false);
    expect(possible('defeat', { level: 1 }, { ...EMPTY, met: ['dragon'] })).toBe(false);
    expect(possible('defeat', { level: 1 }, { ...EMPTY, met: ['dragon', 'spider'] })).toBe(true);
  });
  it('place needs a spare building the wishes know', () => {
    expect(possible('place', { level: 1 }, EMPTY)).toBe(false);
    expect(possible('place', { level: 1 }, { ...EMPTY, spare: ['rocket'] })).toBe(false);
    expect(possible('place', { level: 1 }, { ...EMPTY, spare: ['rocket', 'swings'] })).toBe(true);
  });
  it('music needs something that plays', () => {
    expect(possible('music', { level: 3 }, EMPTY)).toBe(false);
    expect(possible('music', { level: 1 }, { ...EMPTY, music: true })).toBe(true);
  });
  it('defend needs the second level', () => {
    expect(possible('defend', { level: 1 }, FULL)).toBe(false);
    expect(possible('defend', { level: 2 }, EMPTY)).toBe(true);
    expect(possible('defend', { level: 3 }, EMPTY)).toBe(true);
  });
  it('the turns follow the round when everything is possible', () => {
    const want: WishKind[] = ['bring', 'defeat', 'bring', 'place', 'music', 'bring', 'defend', 'place'];
    for (let n = 0; n < 24; n++) expect(kindAt(n, 3, FULL).kind).toBe(want[n % want.length]);
  });
  it('a kind that cannot be asked gives way: with nothing in the world only bring is asked (and defend from level 2)', () => {
    for (let n = 0; n < 24; n++) expect(kindAt(n, 1, EMPTY).kind).toBe('bring');
    for (let n = 0; n < 24; n++) expect(kindAt(n, 2, EMPTY).kind).toBe(n % 8 === 6 ? 'defend' : 'bring');
  });
  it('each kind carries its own thing and goal', () => {
    const bring = kindAt(0, 1, FULL);
    expect(WISH_THINGS.find((x) => x.id === bring.what)?.goal).toBe(bring.goal);
    const defeat = kindAt(1, 1, FULL);
    expect(defeat.kind).toBe('defeat');
    expect(FULL.met).toContain(defeat.what);
    expect(defeat.goal).toBe(WISH_MONSTERS[defeat.what]);
    const place = kindAt(3, 1, FULL);
    expect(place.kind).toBe('place');
    expect(FULL.spare).toContain(place.what);
    expect(WISH_BUILDINGS).toContain(place.what);
    expect(place.goal).toBe(1);
    const music = kindAt(4, 1, FULL);
    expect(music.kind).toBe('music');
    expect(music.goal).toBe(WISHES.musicSeconds);
    expect(music.what).toBe('');
  });
  it('a defence wave grows two monsters a level above the second', () => {
    expect(kindAt(6, 2, FULL).goal).toBe(WISHES.wave);
    expect(kindAt(6, 3, FULL).goal).toBe(WISHES.wave + 2);
  });
  it('defeat asks only for monsters that were met, place only for spare buildings the town knows', () => {
    const world: WishWorld = { met: ['zombie', 'dragon'], spare: ['rocket', 'swings'], music: false };
    for (let k = 0; k < 8; k++) {
      expect(kindAt(1 + 8 * k, 1, world).what).toBe('zombie');
      expect(kindAt(3 + 8 * k, 1, world).what).toBe('swings');
    }
  });
});

describe('wishes: the list of a town', () => {
  it('a wish gets the next id, a resident without a wish, a counter step and the pause', () => {
    const t = townOf();
    t.wishIn = 0;
    const a = nextWish(t, FULL, anyone)!;
    expect(a).toMatchObject({ id: 1, have: 0 });
    expect(t.wishes).toEqual([a]);
    expect(t.wished).toBe(1);
    expect(t.wishIn).toBe(WISHES.every);
    const b = nextWish(t, FULL, anyone)!;
    expect(b.id).toBe(2);
    expect(b.who).not.toBe(a.who);
  });
  it('at most WISHES.open wishes are open at once', () => {
    const t = townOf(8, 3);
    for (let i = 0; i < 10; i++) nextWish(t, FULL, anyone);
    expect(t.wishes).toHaveLength(WISHES.open);
    expect(nextWish(t, FULL, anyone)).toBeNull();
    expect(t.wished).toBe(WISHES.open);
  });
  it('one wish per resident', () => {
    const t = townOf(2);
    expect(nextWish(t, FULL, anyone)).not.toBeNull();
    expect(nextWish(t, FULL, anyone)).not.toBeNull();
    expect(nextWish(t, FULL, anyone)).toBeNull();
    expect(new Set(t.wishes.map((w) => w.who)).size).toBe(2);
    expect(wishOf(t, t.wishes[0].who)).toBe(t.wishes[0]);
    expect(wishOf(t, 99)).toBeUndefined();
  });
  it('only residents who can ask are asked', () => {
    const t = townOf(3);
    expect(nextWish(t, FULL, () => false)).toBeNull();
    expect(t.wished).toBe(0);
    expect(t.wishes).toEqual([]);
    const w = nextWish(t, FULL, (r) => r.id === 3)!;
    expect(w.who).toBe(3);
    expect(nextWish(t, FULL, (r) => r.id === 3)).toBeNull();
    expect(nextWish(townOf(0), FULL, anyone)).toBeNull();
  });
  it('no two open wishes ask for the same thing', () => {
    const t = townOf();
    t.wished = 0;
    const a = nextWish(t, EMPTY, anyone)!;
    t.wished = 13; // the same place in the list of things
    const b = nextWish(t, EMPTY, anyone)!;
    expect(a.kind).toBe('bring');
    expect(b.kind).toBe('bring');
    expect(b.what).not.toBe(a.what);
  });
  it('of the kinds other than bring only one is open at a time', () => {
    const t = townOf();
    t.wishes.push(wish({ id: 1, who: 1, kind: 'place', what: 'lamp', goal: 1 }));
    t.wished = 3; // the turn of «place»
    const w = nextWish(t, FULL, anyone)!;
    expect(w.kind).toBe('music');
    const t2 = townOf();
    t2.wishes.push(wish({ id: 1, who: 1, kind: 'place', what: 'lamp', goal: 1 }));
    t2.wished = 3;
    expect(nextWish(t2, { ...FULL, music: false }, anyone)!.kind).toBe('bring');
  });
  it('every wish over many turns and worlds is possible, has a valid asker and starts empty', () => {
    for (let mask = 0; mask < 8; mask++) {
      const world: WishWorld = { met: mask & 1 ? ['zombie', 'sirenhead'] : [], spare: mask & 2 ? ['swings', 'rocket'] : [], music: !!(mask & 4) };
      for (let level = 1; level <= 3; level++) {
        for (let n = 0; n < 20; n++) {
          const t = townOf(6, level);
          t.wished = n;
          const seen = new Set<number>();
          while (t.wishes.length < WISHES.open) {
            const w = nextWish(t, world, anyone);
            if (!w) break;
            expect(possible(w.kind, t, world)).toBe(true);
            expect(w.goal).toBeGreaterThanOrEqual(1);
            expect(w.have).toBe(0);
            expect(t.residents.some((r) => r.id === w.who)).toBe(true);
            expect(seen.has(w.who)).toBe(false);
            seen.add(w.who);
          }
          expect(t.wishes.length).toBeLessThanOrEqual(WISHES.open);
          expect(t.wishes.filter((w) => w.kind !== 'bring' && t.wishes.filter((v) => v.kind === w.kind).length > 1)).toEqual([]);
        }
      }
    }
  });
});

describe('wishes: timing', () => {
  it('wishDue counts the seconds down and says when a wish is due', () => {
    const t = townOf();
    t.wishIn = 30;
    expect(wishDue(t, 29)).toBe(false);
    expect(t.wishIn).toBe(1);
    expect(wishDue(t, 1)).toBe(true);
    expect(t.wishIn).toBe(0);
    expect(wishDue(t, 5)).toBe(true);
    expect(t.wishIn).toBe(0);
  });
  it('wishDue stands still while the list is full', () => {
    const t = townOf();
    t.wishIn = 10;
    t.wishes = [1, 2, 3].map((i) => wish({ id: i, who: i }));
    expect(wishDue(t, 100)).toBe(false);
    expect(t.wishIn).toBe(10);
    t.wishes.pop();
    expect(wishDue(t, 10)).toBe(true);
  });
  it('a new wish starts the pause again', () => {
    const t = townOf();
    t.wishIn = 0;
    nextWish(t, FULL, anyone);
    expect(wishDue(t, WISHES.every - 1)).toBe(false);
    expect(wishDue(t, 1)).toBe(true);
  });
});

describe('wishes: bringing things', () => {
  it('bringTo takes what is carried, up to the goal, and counts it', () => {
    const w = wish({ goal: 3 });
    const inv: Stock = { apple: 2, carrot: 5 };
    expect(bringTo(w, inv)).toBe(2);
    expect(w).toMatchObject({ have: 2 });
    expect(inv).toEqual({ apple: 0, carrot: 5 });
    expect(wishDone(w)).toBe(false);
    inv.apple = 4;
    expect(bringTo(w, inv)).toBe(1);
    expect(inv.apple).toBe(3);
    expect(w.have).toBe(3);
    expect(wishDone(w)).toBe(true);
  });
  it('bringTo never takes more than the goal and never when nothing is carried or the wish is done', () => {
    const w = wish({ goal: 2 });
    const inv: Stock = { apple: 10 };
    expect(bringTo(w, inv)).toBe(2);
    expect(inv.apple).toBe(8);
    expect(bringTo(w, inv)).toBe(0);
    expect(inv.apple).toBe(8);
    const none = wish({ what: 'honey' });
    const before = { apple: 3 };
    expect(bringTo(none, before)).toBe(0);
    expect(before).toEqual({ apple: 3 });
    expect(none.have).toBe(0);
  });
  it('bringTo is only for bring wishes', () => {
    for (const kind of ['place', 'defeat', 'defend', 'music'] as const) {
      const inv: Stock = { apple: 3 };
      const w = wish({ kind, what: 'apple' });
      expect(bringTo(w, inv)).toBe(0);
      expect(inv.apple).toBe(3);
      expect(w.have).toBe(0);
    }
  });
  it('bringing keeps the sum of carried and brought', () => {
    const w = wish({ goal: 5 });
    const inv: Stock = { apple: 3 };
    for (let i = 0; i < 4; i++) {
      const before = (inv.apple ?? 0) + w.have;
      bringTo(w, inv);
      expect((inv.apple ?? 0) + w.have).toBe(before);
    }
  });
});

describe('wishes: counting', () => {
  it('countDefeat counts only the wished monster', () => {
    const t = townOf();
    t.wishes = [wish({ id: 1, who: 1, kind: 'defeat', what: 'zombie', goal: 2 }), wish({ id: 2, who: 2, kind: 'bring', what: 'zombie', goal: 2 })];
    expect(countDefeat(t, 'spider')).toBe(false);
    expect(t.wishes[0].have).toBe(0);
    expect(countDefeat(t, 'zombie')).toBe(true);
    expect(t.wishes[0].have).toBe(1);
    expect(t.wishes[1].have).toBe(0);
    expect(countDefeat(t, 'zombie')).toBe(true);
    expect(t.wishes[0].have).toBe(2);
  });
  it('countDefeat stops at the goal', () => {
    const t = townOf();
    t.wishes = [wish({ kind: 'defeat', what: 'zombie', goal: 1 })];
    expect(countDefeat(t, 'zombie')).toBe(true);
    expect(countDefeat(t, 'zombie')).toBe(false);
    expect(t.wishes[0].have).toBe(1);
    expect(countDefeat(townOf(), 'zombie')).toBe(false);
  });
  it('addTo adds, never past the goal and never backwards', () => {
    const w = wish({ kind: 'music', what: '', goal: 10 });
    addTo(w, 4);
    expect(w.have).toBe(4);
    addTo(w, -3);
    expect(w.have).toBe(4);
    addTo(w, 100);
    expect(w.have).toBe(10);
    expect(wishDone(w)).toBe(true);
  });
});

describe('wishes: leaving and thanks', () => {
  it('dropWishes forgets the wishes of residents who left', () => {
    const t = townOf(3);
    t.wishes = [wish({ id: 1, who: 1 }), wish({ id: 2, who: 2 }), wish({ id: 3, who: 3 })];
    expect(dropWishes(t)).toBe(false);
    expect(t.wishes).toHaveLength(3);
    t.residents = t.residents.filter((r) => r.id !== 2);
    expect(dropWishes(t)).toBe(true);
    expect(t.wishes.map((w) => w.who)).toEqual([1, 3]);
    t.residents = [];
    expect(dropWishes(t)).toBe(true);
    expect(t.wishes).toEqual([]);
    expect(dropWishes(t)).toBe(false);
  });
  it('grant pays 5 to 8 coins, removes the wish and counts the earnings', () => {
    for (let wished = 0; wished < 24; wished++) {
      for (let id = 1; id <= 4; id++) {
        const t = townOf();
        t.wished = wished;
        const w = wish({ id, have: 2 });
        t.wishes = [w];
        const wal = wallet(10);
        const got = grant(wal, t, w)!;
        expect(got.coins).toBeGreaterThanOrEqual(5);
        expect(got.coins).toBeLessThanOrEqual(8);
        expect(wal.coins).toBe(10 + got.coins);
        expect(wal.city.earned).toBe(got.coins);
        expect(t.wishes).toEqual([]);
      }
    }
  });
  it('grant gives a product every third time', () => {
    for (let wished = 0; wished < 24; wished++) {
      const t = townOf();
      t.wished = wished;
      const w = wish({ have: 2 });
      t.wishes = [w];
      const wal = wallet();
      const got = grant(wal, t, w)!;
      if (wished % 3 === 0) {
        expect(PRODUCTS).toContain(got.item);
        expect(wal.inv[got.item!]).toBe(1);
        expect(Object.values(wal.inv).reduce((a, b) => a + (b ?? 0), 0)).toBe(1);
      } else {
        expect(got.item).toBeNull();
        expect(wal.inv).toEqual({});
      }
    }
  });
  it('grant cannot be done twice, before the wish is done, or for a wish not in the list', () => {
    const t = townOf();
    const w = wish({ have: 1 });
    t.wishes = [w];
    const wal = wallet();
    expect(grant(wal, t, w)).toBeNull();
    expect(t.wishes).toEqual([w]);
    expect(wal.coins).toBe(0);
    w.have = 2;
    expect(grant(wal, t, { ...w })).toBeNull();
    expect(t.wishes).toEqual([w]);
    const first = grant(wal, t, w)!;
    expect(first).not.toBeNull();
    const coins = wal.coins;
    expect(grant(wal, t, w)).toBeNull();
    expect(wal.coins).toBe(coins);
  });
  it('grant takes only its own wish off the list', () => {
    const t = townOf();
    const a = wish({ id: 1, who: 1, have: 2 });
    const b = wish({ id: 2, who: 2, have: 0 });
    t.wishes = [a, b];
    grant(wallet(), t, a);
    expect(t.wishes).toEqual([b]);
  });
});
