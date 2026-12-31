/**
 * The rules of the boss fight, without any 3D: what breaks the armour, when
 * the mouth opens, when it stomps, when it comes back, where it lives. The
 * scene side (systems/boss.ts) moves the model and asks this brain what to do.
 *
 * Three giants share these rules and take turns (`nextBossKind`): «Пожирач
 * земель», the stone Land Eater of a dry wasteland, «Шелохмаське чудовисько»,
 * the lake monster, and «Веріті», a yellow ball by day that stands up into a
 * tall grinning giant at night. Only the bait differs — lanterns crack the
 * Eater's stone and Веріті's dark, fish lure the lake monster out of its water.
 *
 * The fight, as a child plays it:
 *   1. armour  — arrows and bolts bounce off («дзинь»), no damage;
 *   2. bait    — each bait placed in its lair cracks the armour; 3 break it;
 *   3. mouth   — then it opens its cave mouth now and then; shots into the open mouth hurt;
 *   4. stomp   — a hero close by sees a ring of cracks, then the ground jumps (1 heart).
 * It never wins: out of hearts the hero naps at home, the boss keeps its wounds.
 */
import { hash2, mulberry32 } from '../world/rng';

/** The two bosses: who they are is a profile; how they fight is one brain. */
export type BossKind = 'eater' | 'nessie' | 'verity';

export interface BossProfile {
  /** The model file (assets/parts/<model>.ts). */
  model: string;
  /** The building whose placing in the lair cracks the armour (content/buildings.ts). */
  bait: 'lantern' | 'fish';
  /** Its lair: dry land it eats into a wasteland, or a lake it floats in. */
  water: boolean;
  /** It eats its lair bare and takes bites out of the ground (only the Eater does). */
  bitesGround: boolean;
  /** A giant only by night: by day it is a harmless ball that rolls about its lair (Веріті). */
  nightOnly?: boolean;
  /** The bricks it crumbles into when defeated. */
  crumble: string[];
  /** The map mark icon and the boss-bar face sprite (ui/hudSprites.ts). */
  icon: string;
  face: string;
}

export const BOSS_KINDS: Record<BossKind, BossProfile> = {
  eater: {
    model: 'landEater',
    bait: 'lantern',
    water: false,
    bitesGround: true,
    crumble: ['#5d646e', '#717a84', '#565c66', '#9aa1aa', '#6e9a3c'],
    icon: 'boss',
    face: 'boss-face',
  },
  nessie: {
    model: 'nessie',
    bait: 'fish',
    water: true,
    bitesGround: false,
    crumble: ['#4a9683', '#5fb39c', '#37705f', '#9fd8c6', '#2f918b'],
    icon: 'nessie',
    face: 'nessie-face',
  },
  verity: {
    model: 'verity',
    bait: 'lantern',
    water: false,
    bitesGround: false,
    nightOnly: true,
    crumble: ['#f2c230', '#d9a11c', '#ffd85a', '#fff1c9', '#f2c230'],
    icon: 'verity',
    face: 'verity-face',
  },
};

/**
 * Which giant comes back after a defeat (Льоша's call, 2026-12-31): Веріті every other time,
 * after each of the other two; after Веріті, whichever of the Eater and the lake monster has
 * come fewer times (the Eater on a tie: it came first). Eater → Веріті → lake → Веріті → Eater…
 * Their levels count their visits: the Eater starts at 1 having come, the others at 1 unseen.
 */
export function nextBossKind(prev: BossKind, levels: Record<BossKind, number>): BossKind {
  if (prev !== 'verity') return 'verity';
  return levels.nessie - 1 < levels.eater ? 'nessie' : 'eater';
}

/** Night enough for a night-only giant to stand up (as for the night monsters, systems/monsters.ts). */
export const isNightFor = (daylight: number): boolean => daylight < 0.35;

export const BOSS = {
  /** The wasteland around the lair, in blocks. */
  zoneRadius: 22,
  /** The lair is this far from the house. */
  siteMin: 140,
  siteMax: 180,
  /** A lake may lie further than a lair: the search goes out this far from the house. */
  lakeReach: 360,
  /** The search stops at this many good spots: the nearest lakes. */
  lakeChoice: 4,
  baseHp: 30,
  /** Each return: +30% health, +10% size. */
  hpPerLevel: 0.3,
  sizePerLevel: 0.1,
  /** Baits (lanterns by the Eater, fish by the lake) that break the armour. */
  baits: 3,
  /** Seconds between mouth openings / how long it stays open (divided by the difficulty's tempo). */
  mouthEvery: 5,
  mouthOpen: 1.6,
  /** A stomp every [min, max] s while a hero is within `stompRange`; it warns `stompWarn` s ahead. */
  stompEvery: [7, 9] as [number, number],
  stompRange: 8,
  stompRadius: 5,
  stompWarn: 1,
  /** It bites the ground in front of it this often, at most `bitesPerLevel` × level times per visit. */
  biteEvery: 2.6,
  bitesPerLevel: 30,
  /** In-game days until it comes back after a defeat. */
  returnDays: 3,
  /** It turns towards a hero this close; the HUD bar shows this close. */
  sight: 12,
  /** Music reaching it: it dances this long (no stomp, no bite, mouth shut), then music can't move it for `danceRest`. */
  danceFor: 6,
  danceRest: 30,
  barRange: 30,
  roamSpeed: 0.85,
  coins: 30,
};

export const bossMaxHp = (level: number, hpMul: number): number => Math.max(1, Math.round(BOSS.baseHp * hpMul * (1 + BOSS.hpPerLevel * (level - 1))));
export const bossScale = (level: number): number => 1 + BOSS.sizePerLevel * (level - 1);
export const shouldReturn = (day: number, defeatedDay: number | null): boolean => defeatedDay !== null && day - defeatedDay >= BOSS.returnDays;

/**
 * Where the lair is for this world and this level: the same every time.
 * Candidates lie 140–180 blocks from home in a direction picked by the seed;
 * `good` says whether a spot is dry open land (the first one that is wins).
 */
export function pickSite(seed: number, level: number, home: { x: number; z: number }, good: (x: number, z: number) => boolean): [number, number] {
  const rand = mulberry32(hash2(seed, 0xb055, level));
  let first: [number, number] | null = null;
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2;
    const d = BOSS.siteMin + 6 + rand() * (BOSS.siteMax - BOSS.siteMin - 12);
    const x = Math.round(home.x + Math.sin(a) * d);
    const z = Math.round(home.z + Math.cos(a) * d);
    first ??= [x, z];
    if (good(x, z)) return [x, z];
  }
  return first!;
}

/** Every place worth a look for a lake, ring by ring out from the house. */
export function lakeSpots(home: { x: number; z: number }): [number, number][] {
  const out: [number, number][] = [];
  for (let r = BOSS.siteMin; r <= BOSS.lakeReach; r += 20) {
    const n = Math.round((Math.PI * 2 * r) / 20);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push([Math.round(home.x + Math.sin(a) * r), Math.round(home.z + Math.cos(a) * r)]);
    }
  }
  return out;
}

/** One of the nearest lakes found (they come ring by ring), for this level: the same every time, another one each return. */
export const pickLake = <T>(lakes: T[], level: number): T | null => (lakes.length ? lakes[(level * 7) % Math.min(lakes.length, BOSS.lakeChoice)] : null);

export type BossEvent = 'mouth-open' | 'mouth-close' | 'stomp-warn' | 'stomp' | 'dance' | 'dance-end';
export type HitResult = 'bounce' | 'hurt' | 'defeated';

export interface BrainInit {
  maxHp: number;
  hp?: number | null;
  baits?: string[];
  /** Difficulty tempo (1 = normal). */
  tempo: number;
  rand?: () => number;
}

export class BossBrain {
  readonly maxHp: number;
  hp: number;
  /** Bait spots ("x,y,z") that have cracked the armour so far. */
  baits: string[];
  tempo: number;
  mouthOpen = false;
  /** Seconds left of the stomp warning (0 = no stomp coming). */
  stompWarn = 0;
  /** Seconds left of a dance to the music (0 = not dancing), and of the rest after one. */
  dance = 0;
  danceRest = 0;
  private mouthT: number;
  private stompT: number;
  private rand: () => number;

  constructor(o: BrainInit) {
    this.maxHp = o.maxHp;
    this.hp = Math.min(o.maxHp, Math.max(0, o.hp ?? o.maxHp));
    this.baits = [...(o.baits ?? [])].slice(0, BOSS.baits);
    this.tempo = o.tempo;
    this.rand = o.rand ?? Math.random;
    this.mouthT = this.mouthEvery * 0.6;
    this.stompT = this.nextStomp();
  }

  get armored(): boolean {
    return this.baits.length < BOSS.baits;
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  get mouthEvery(): number {
    return BOSS.mouthEvery / this.tempo;
  }

  get mouthOpenTime(): number {
    return BOSS.mouthOpen / this.tempo;
  }

  private nextStomp(): number {
    const [lo, hi] = BOSS.stompEvery;
    return (lo + this.rand() * (hi - lo)) / this.tempo;
  }

  /** A bait placed in the zone (keyed by its spot, so one place counts once). */
  addBait(key: string): 'crack' | 'broken' | null {
    if (!this.armored || !this.alive || this.baits.includes(key)) return null;
    this.baits.push(key);
    if (this.armored) return 'crack';
    // the armour just broke: the first opening comes soon
    this.mouthT = Math.min(this.mouthT, 1.2);
    return 'broken';
  }

  /** A shot landed on the mouth or on the stone. Only the open mouth of an unarmoured boss is hurt. */
  hit(where: 'mouth' | 'body', damage: number): HitResult {
    if (!this.alive || this.armored || where !== 'mouth' || !this.mouthOpen) return 'bounce';
    this.hp = Math.max(0, this.hp - damage);
    return this.hp <= 0 ? 'defeated' : 'hurt';
  }

  /**
   * Advances the timers; `heroDist` is the nearest hero's distance in blocks (scaled to size by the caller),
   * `music` whether a playing speaker's dance circle reaches it.
   */
  step(dt: number, heroDist: number, stompRange = BOSS.stompRange, music = false): BossEvent[] {
    const ev: BossEvent[] = [];
    if (!this.alive) return ev;

    // music: a short dance (a breather, never a win), then it shakes it off and won't dance for a while
    if (this.dance > 0) {
      this.dance -= dt;
      if (this.dance <= 0) {
        this.dance = 0;
        this.danceRest = BOSS.danceRest;
        ev.push('dance-end');
      }
      return ev;
    }
    this.danceRest = Math.max(0, this.danceRest - dt);
    if (music && this.danceRest <= 0 && !this.mouthOpen && this.stompWarn <= 0) {
      this.dance = BOSS.danceFor;
      ev.push('dance');
      return ev;
    }

    if (!this.armored) {
      this.mouthT -= dt;
      if (this.mouthT <= 0) {
        this.mouthOpen = !this.mouthOpen;
        this.mouthT = this.mouthOpen ? this.mouthOpenTime : this.mouthEvery;
        ev.push(this.mouthOpen ? 'mouth-open' : 'mouth-close');
      }
    } else if (this.mouthOpen) {
      this.mouthOpen = false;
      ev.push('mouth-close');
    }

    if (this.stompWarn > 0) {
      this.stompWarn -= dt;
      if (this.stompWarn <= 0) {
        this.stompWarn = 0;
        this.stompT = this.nextStomp();
        ev.push('stomp');
      }
    } else if (heroDist < stompRange) {
      // the stomp clock only runs while someone is close
      this.stompT -= dt;
      if (this.stompT <= 0) {
        this.stompWarn = BOSS.stompWarn;
        ev.push('stomp-warn');
      }
    }
    return ev;
  }

  /** Test switch / screenshots: open the mouth now (unarmoured only). */
  forceMouth(): void {
    if (this.armored || this.mouthOpen) return;
    this.mouthT = 0;
  }

  forceStomp(): void {
    if (this.stompWarn <= 0) this.stompT = 0;
  }
}

/** Ground height of a column (feet level), as the world reports it. */
export type GroundAt = (x: number, z: number) => number;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * Whether a hero standing on column (x, z) is shut in a hole: walking with one-block hops
 * (down any height) never leads `reach` columns away. `open` columns (water) count as a way out.
 */
export function trapped(ground: GroundAt, x: number, z: number, reach = 5, open?: (x: number, z: number) => boolean): boolean {
  const seen = new Set<string>([`${x},${z}`]);
  const todo: [number, number][] = [[x, z]];
  while (todo.length) {
    const [cx, cz] = todo.pop()!;
    if (Math.max(Math.abs(cx - x), Math.abs(cz - z)) >= reach || open?.(cx, cz)) return false;
    const g = ground(cx, cz);
    for (const [dx, dz] of SIDES) {
      const nx = cx + dx;
      const nz = cz + dz;
      const k = `${nx},${nz}`;
      if (seen.has(k) || ground(nx, nz) > g + 1) continue;
      seen.add(k);
      todo.push([nx, nz]);
    }
  }
  return true;
}

/**
 * Where a bite at (x, z) lands so the ground never shuts anyone in: the spot itself, or else its
 * highest neighbour (the crater grows wider, not deeper); null when neither can go.
 */
export function biteSpot(ground: GroundAt, x: number, z: number, open?: (x: number, z: number) => boolean): [number, number] | null {
  const tries: [number, number][] = [[x, z], ...SIDES.map(([dx, dz]) => [x + dx, z + dz] as [number, number]).sort((a, b) => ground(b[0], b[1]) - ground(a[0], a[1]))];
  for (const [bx, bz] of tries) {
    const lowered: GroundAt = (cx, cz) => ground(cx, cz) - (cx === bx && cz === bz ? 1 : 0);
    if (!trapped(lowered, bx, bz, 5, open)) return [bx, bz];
  }
  return null;
}
