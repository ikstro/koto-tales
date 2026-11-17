/**
 * The townsfolk's wishes (DESIGN.md «Town»): what sends the child back into the world. Up to three
 * are open in a town, each a picture over its asker's head: bring a thing, put up a building the
 * child has, beat some monsters, defend the town, play music. A wish never runs out and never
 * punishes; granted, it pays a little and lights a stud of the hall's joy ring (`cheer` in city.ts).
 * Pure rules: what the next wish is comes from the town's own counter, so a reload changes nothing.
 */
import type { ItemId } from './items';
import { PRODUCTS } from './recipes';
import type { Resident, Stock, Town, Wallet, Wish, WishKind } from './city';

export const WISHES = {
  /** Open at once in a town. */
  open: 3,
  /** Seconds of town life between two new wishes. */
  every: 75,
  /** Music: seconds of it, heard within this far of the hall. */
  musicSeconds: 10,
  musicReach: 18,
  /** Monsters of a defence wave (two more a town level above the second), and where they come from, in blocks from the hall. */
  wave: 4,
  waveFrom: [20, 26] as [number, number],
  waveAtOnce: 3,
} as const;

/** Things a townsperson may ask for, with how many: products and what lies around in the world. */
export const WISH_THINGS: readonly { id: ItemId; goal: number }[] = [
  { id: 'apple', goal: 2 },
  { id: 'flower_yellow', goal: 3 },
  { id: 'carrot', goal: 2 },
  { id: 'feather', goal: 2 },
  { id: 'cherry', goal: 2 },
  { id: 'flower_blue', goal: 2 },
  { id: 'potato', goal: 2 },
  { id: 'honey', goal: 1 },
  { id: 'egg', goal: 2 },
  { id: 'crystal_blue', goal: 1 },
  { id: 'mushroom_brown', goal: 2 },
  { id: 'crystal_red', goal: 1 },
  { id: 'crystal_green', goal: 1 },
];

/** Kit buildings a townsperson may ask to have in the town (only ones the child has spare in the box). */
export const WISH_BUILDINGS: readonly string[] = [
  'lamp', 'swings', 'flowerbed', 'picnic', 'boombox', 'carousel', 'garland', 'birdfeeder',
  'trampoline', 'icecream', 'wickerchair', 'popcorn', 'candyfloss', 'discoball', 'dancefloor', 'tent',
];

/** Monsters to beat, with how many (only kinds the party has beaten before). */
export const WISH_MONSTERS: Readonly<Record<string, number>> = { zombie: 4, skeleton: 3, spider: 3, sirenhead: 2 };

/** What the game is like right now, as far as a wish cares. */
export interface WishWorld {
  /** Monster kinds the party has beaten at least once. */
  met: readonly string[];
  /** Buildings of `WISH_BUILDINGS` waiting in the box, none of which stands in the town. */
  spare: readonly string[];
  /** The child has something that plays music. */
  music: boolean;
}

/** The kinds by turns; one that cannot be asked now gives way to the next. */
const ROUND: readonly WishKind[] = ['bring', 'defeat', 'bring', 'place', 'music', 'bring', 'defend', 'place'];

export function possible(kind: WishKind, t: Pick<Town, 'level'>, world: WishWorld): boolean {
  if (kind === 'bring') return true;
  if (kind === 'defeat') return world.met.some((k) => k in WISH_MONSTERS);
  if (kind === 'place') return world.spare.some((id) => WISH_BUILDINGS.includes(id));
  if (kind === 'music') return world.music;
  return t.level >= 2;
}

/** Counts the seconds of town life; true when a new wish is due. */
export function wishDue(t: Town, dt: number): boolean {
  if (t.wishes.length >= WISHES.open) return false;
  t.wishIn = Math.max(0, t.wishIn - dt);
  return t.wishIn <= 0;
}

/**
 * A new wish for someone who may ask (`canAsk`: at home on the road, not at work) and has no wish yet.
 * Of the kinds other than «bring» only one is open at a time, and no two wishes ask for the same thing.
 */
export function nextWish(t: Town, world: WishWorld, canAsk: (r: Resident) => boolean): Wish | null {
  if (t.wishes.length >= WISHES.open) return null;
  const askers = t.residents.filter((r) => canAsk(r) && !t.wishes.some((w) => w.who === r.id));
  if (!askers.length) return null;
  const n = t.wished;
  let kind: WishKind = 'bring';
  for (let i = 0; i < ROUND.length; i++) {
    const k = ROUND[(n + i) % ROUND.length];
    if (!possible(k, t, world) || (k !== 'bring' && t.wishes.some((w) => w.kind === k))) continue;
    kind = k;
    break;
  }
  const asked = new Set(t.wishes.map((w) => w.what));
  const pick = <T>(list: readonly T[], key: (x: T) => string, stride: number): T => {
    for (let i = 0; i < list.length; i++) {
      const x = list[(n * stride + i) % list.length];
      if (!asked.has(key(x))) return x;
    }
    return list[n % list.length];
  };
  let what = '';
  let goal = 1;
  if (kind === 'bring') {
    const thing = pick(WISH_THINGS, (x) => x.id, 5);
    what = thing.id;
    goal = thing.goal;
  } else if (kind === 'place') {
    what = pick(world.spare.filter((id) => WISH_BUILDINGS.includes(id)), (x) => x, 1);
  } else if (kind === 'defeat') {
    what = pick(world.met.filter((k) => k in WISH_MONSTERS), (x) => x, 1);
    goal = WISH_MONSTERS[what];
  } else if (kind === 'defend') {
    goal = WISHES.wave + Math.max(0, t.level - 2) * 2;
  } else {
    goal = WISHES.musicSeconds;
  }
  const wish: Wish = { id: t.wishes.reduce((m, w) => Math.max(m, w.id), 0) + 1, who: askers[n % askers.length].id, kind, what, goal, have: 0 };
  t.wishes.push(wish);
  t.wished++;
  t.wishIn = WISHES.every;
  return wish;
}

export const wishDone = (w: Wish): boolean => w.have >= w.goal;
export const wishOf = (t: Town, who: number): Wish | undefined => t.wishes.find((w) => w.who === who);

/** «Bring»: the asker takes what the party carries towards the wish; how many they took. */
export function bringTo(w: Wish, inv: Stock): number {
  if (w.kind !== 'bring') return 0;
  const id = w.what as ItemId;
  const n = Math.min(w.goal - w.have, inv[id] ?? 0);
  if (n <= 0) return 0;
  inv[id] = (inv[id] ?? 0) - n;
  w.have += n;
  return n;
}

/** «Beat»: a monster of this kind was beaten by the party; true when a wish counted it. */
export function countDefeat(t: Town, kind: string): boolean {
  const w = t.wishes.find((x) => x.kind === 'defeat' && x.what === kind && !wishDone(x));
  if (!w) return false;
  w.have++;
  return true;
}

/** Adds to a wish that counts by itself (music seconds, monsters of a wave). */
export function addTo(w: Wish, n: number): void {
  w.have = Math.min(w.goal, w.have + Math.max(0, n));
}

/** A wish whose asker has left the town is forgotten. */
export function dropWishes(t: Town): boolean {
  const before = t.wishes.length;
  t.wishes = t.wishes.filter((w) => t.residents.some((r) => r.id === w.who));
  return t.wishes.length !== before;
}

/**
 * The thanks for a granted wish, once: coins (5…8), and every third time a product on top.
 * The wish is taken off the town's list; the joy ring's stud is the caller's (`cheer`).
 */
export function grant(w: Wallet, t: Town, wish: Wish, bonus = 0): { coins: number; item: ItemId | null } | null {
  const i = t.wishes.indexOf(wish);
  if (i < 0 || !wishDone(wish)) return null;
  t.wishes.splice(i, 1);
  // a town whose school works thanks with a few coins more
  const coins = 5 + ((t.wished + wish.id) % 4) + bonus;
  const item = t.wished % 3 === 0 ? PRODUCTS[(t.wished + wish.id) % PRODUCTS.length] : null;
  w.coins += coins;
  w.city.earned += coins;
  if (item) w.inv[item] = (w.inv[item] ?? 0) + 1;
  return { coins, item };
}
