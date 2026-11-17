import * as THREE from 'three';
import { SEA_LEVEL } from '../contracts';
import { type Hero, Monster, turnTowards, yawOf } from '../actors/entities';
import { placeOnGround, stepBody } from '../actors/physics';
import { centreOf, inSafeRing } from '../content/babusia';
import { inChessFence } from '../content/chess';
import { MONSTERS, MONSTER_ORDER, SPAWN, type MonsterCard, type MonsterKind } from '../content/monsters';
import type { Ctx } from '../core/ctx';
import { events } from '../core/events';
import { hurtHero, throwBone } from './combat';
import { citySafeAt, inCitySafe } from './citySafety';
import { homeDistance } from './house';
import { playingSpeakers } from './kit';
import { inLight, lightZones } from './power';
import { companionLight } from './companions';
import { lightAt, peaceAt } from './effects';
import { drumBeatAt, inFog } from './gadgets';
import { sfx } from '../voice/sfx';
import { sheltered } from './prizes';
import { inShow } from './signal';
import { redLight } from './defense';
import { tuneOf } from './tune';
import { inVillage } from './villages';

const spottedKinds = new Set<MonsterKind>();
let spawnTimer = 0;

const isNight = (ctx: Ctx) => ctx.clock.daylight < 0.35;

function pickKind(ctx: Ctx, x: number, z: number): MonsterKind | null {
  const night = isNight(ctx);
  const biome = ctx.world.biomeAt(x, z);
  const pool = MONSTER_ORDER.filter((k) => {
    const c: MonsterCard = MONSTERS[k];
    if (c.when === 'day' && night) return false;
    if (c.when === 'night' && !night) return false;
    return !c.biomes || c.biomes.includes(biome);
  });
  const total = pool.reduce((s, k) => s + MONSTERS[k].weight, 0);
  let r = Math.random() * total;
  for (const k of pool) if ((r -= MONSTERS[k].weight) <= 0) return k;
  return null;
}

/** What spawning has run into so far (?stats=1 shows it): a real device can say why nothing comes. */
export const spawnLog: Record<string, number> = {};
const note = (what: string) => {
  spawnLog[what] = (spawnLog[what] ?? 0) + 1;
};

/** Why no monster may appear here, or null. */
function spawnBlock(ctx: Ctx, x: number, z: number, night: boolean): string | null {
  if (inCitySafe(x,z,4)) return 'city';
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  const y = ctx.world.groundHeight(bx, bz);
  if (y <= SEA_LEVEL || ctx.world.isWater(bx, y, bz)) return 'water';
  if (homeDistance(ctx, new THREE.Vector3(x, y, z)) < SPAWN.houseSafeRadius + 4) return 'home';
  // villages are safe like home (their own defence waves come from systems/villages.ts)
  if (inVillage(ctx, x, z)) return 'village';
  // nor round Бабуся's house
  if (inSafeRing(ctx.save.babusia, x, z, 4)) return 'babusia';
  // the boss's wasteland is its own: no regular monsters spawn there
  if (ctx.boss?.inZone(x, z, 2)) return 'boss';
  // nor where powered lamps and lighthouses shine at night, nor round a tree house
  if (night && (inLight(x, z) || sheltered(x, z) || companionLight(x, z))) return 'light';
  // nor where an item's or artifact's light is around the party
  if (lightAt(ctx, x, z, night)) return 'effect';
  return null;
}

/** Monsters arrive in a small pack of one kind, a few blocks apart. */
function trySpawn(ctx: Ctx): void {
  const tune = tuneOf(ctx);
  const night = isNight(ctx);
  const alive = ctx.monsters.filter((m) => m.alive).length;
  const cap = night ? tune.capNight : tune.capDay;
  if (alive >= cap) {
    note('cap');
    return;
  }
  const p = ctx.player.pos;
  const a = Math.random() * Math.PI * 2;
  const d = SPAWN.minDist + Math.random() * (SPAWN.maxDist - SPAWN.minDist);
  const cx = p.x + Math.sin(a) * d;
  const cz = p.z + Math.cos(a) * d;
  const kind = pickKind(ctx, cx, cz);
  if (!kind) {
    note('kind');
    return;
  }
  const [lo, hi] = tune.pack;
  const size = Math.min(cap - alive, lo + Math.floor(Math.random() * (hi - lo + 1)));
  for (let i = 0; i < size; i++) {
    const x = cx + (Math.random() - 0.5) * 4;
    const z = cz + (Math.random() - 0.5) * 4;
    const why = spawnBlock(ctx, x, z, night);
    note(why ?? 'made');
    if (!why) spawnAt(ctx, kind, x, z);
  }
}

export function spawnAt(ctx: Ctx, kind: MonsterKind, x: number, z: number): Monster {
  const tune = tuneOf(ctx);
  const m = new Monster(kind, ctx.models.character(MONSTERS[kind].model));
  m.hp = Math.max(1, Math.ceil(m.card.hp * tune.monsterHp * (isNight(ctx) ? tune.night : 1)));
  m.throwCd = 1 + Math.random() * 1.5;
  placeOnGround(ctx.world, m.body, x, z);
  m.model.update(0, 0);
  ctx.scene.add(m.model.root);
  ctx.monsters.push(m);
  events.emit('monster:spawn', { kind });
  return m;
}

/** For automated checks: a monster where a test wants it, and where they all are. */
export function exposeMonsters(ctx: Ctx): void {
  (window as unknown as { __kotoMonsters: object }).__kotoMonsters = {
    spawn: (kind: MonsterKind, x: number, z: number) => void spawnAt(ctx, kind, x, z),
    get list() {
      return ctx.monsters.filter((m) => m.alive).map((m) => ({ kind: m.kind, state: m.state, hp: m.hp, pos: m.pos.toArray().map((v) => +v.toFixed(1)) }));
    },
  };
}

function nearestHero(ctx: Ctx, m: Monster): { hero: Hero; dist: number } | null {
  let best: Hero | null = null;
  let bestD = m.card.sight * tuneOf(ctx).sight * (isNight(ctx) ? 1.25 : 1);
  for (const h of ctx.heroes.values()) {
    const d = Math.hypot(h.pos.x - m.pos.x, h.pos.z - m.pos.z);
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return best ? { hero: best, dist: bestD } : null;
}

/** Its own voice (voice/sfx.ts `cry_<kind>`), softer further away. */
function cry(m: Monster, dist: number): void {
  const c = m.card.cry!;
  m.cryCd = (c.every ?? 9) * (0.8 + Math.random() * 0.4);
  sfx.play(`cry_${c.kind}`, { volume: Math.max(0.25, 1 - dist / 16) });
}

/** The light a light-fearing monster stands in (a working lamp, a light companion, a light effect), or null. */
function lightFrom(ctx: Ctx, m: Monster): THREE.Vector3 | null {
  const z = lightZones().find((l) => Math.hypot(l.x - m.pos.x, l.z - m.pos.z) < l.r);
  if (z) return new THREE.Vector3(z.x, 0, z.z);
  return companionLight(m.pos.x, m.pos.z) || lightAt(ctx, m.pos.x, m.pos.z, true) ? ctx.player.pos : null;
}

export function updateMonsters(ctx: Ctx, dt: number): void {
  const tune = tuneOf(ctx);
  if (ctx.playing && !ctx.sleeping) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = tune.spawnEvery;
      trySpawn(ctx);
    }
  }

  const night = isNight(ctx);
  const pace = tune.monsterSpeed * (night ? tune.night : 1);
  const speakers = playingSpeakers();
  // the chess kingdom: a toy kingdom where nothing bites
  const kingdom = ctx.world.chess?.() ?? null;
  const kx = kingdom ? kingdom.x + 0.5 : 0;
  const kz = kingdom ? kingdom.z + 0.5 : 0;
  const inKingdom = (x: number, z: number, margin = 0) => !!kingdom && inChessFence(x - kx, z - kz, margin);
  for (const m of ctx.monsters) {
    if (!m.alive) continue;
    m.hitCd -= dt;
    m.throwCd -= dt;
    m.stun -= dt;

    const home = ctx.house ? homeDistance(ctx, m.pos) : Infinity;
    const town = citySafeAt(m.pos.x, m.pos.z);
    // music close by, a night show over it, or a peace effect around the party: it dances
    const speaker = speakers.find((sp) => Math.hypot(sp.centre.x - m.pos.x, sp.centre.z - m.pos.z) < sp.dance);
    const heard = !!speaker || inShow(m.pos.x, m.pos.z) || peaceAt(ctx, m.pos.x, m.pos.z) || drumBeatAt(m.pos.x, m.pos.z);
    // a monster that fears music (or light, at night) runs from it instead (MonsterCard.flee)
    const fear = m.card.flee === 'music' ? (heard ? (speaker?.centre ?? ctx.player.pos) : null) : m.card.flee === 'light' && night ? lightFrom(ctx, m) : null;
    const music = heard && !fear;
    // a red traffic light close by: it stops and waits (no chasing, no biting)
    if (m.frozen > 0) m.frozen -= dt;
    const red = !music && (redLight(m.pos.x, m.pos.z) || m.frozen > 0);
    const near = ctx.playing && !ctx.sleeping && !music && !red && !inFog(m.pos.x, m.pos.z) ? nearestHero(ctx, m) : null;
    // a hero in the chess kingdom is not chased nor thrown at
    const seen = near && !inKingdom(near.hero.pos.x, near.hero.pos.z, 2) ? near : null;
    let tx = 0;
    let tz = 0;
    let speed = 0;

    if (music !== (m.state === 'dance')) m.model.play(music ? 'dance' : 'idle');
    if (music) {
      // the music is on: no biting, only dancing
      m.state = 'dance';
    } else if (fear) {
      if (m.state !== 'flee') m.model.play('idle');
      m.state = 'flee';
      tx = m.pos.x - fear.x;
      tz = m.pos.z - fear.z;
      speed = m.card.chaseSpeed;
    } else if (red) {
      if (m.state !== 'wait') m.model.play('idle');
      m.state = 'wait';
    } else if (home < SPAWN.houseSafeRadius) {
      // Home is safe: monsters turn around at the fence of light.
      m.state = 'flee';
      tx = m.pos.x - ctx.house!.centre.x;
      tz = m.pos.z - ctx.house!.centre.z;
      speed = m.card.chaseSpeed;
    } else if (town) {
      // nor into the town: it walks out, away from the building whose ground it stepped on
      m.state = 'flee';
      tx = m.pos.x - town.x;
      tz = m.pos.z - town.z;
      speed = m.card.chaseSpeed;
    } else if (inKingdom(m.pos.x, m.pos.z)) {
      // nor into the chess kingdom: one already inside walks out
      m.state = 'flee';
      tx = m.pos.x - kx;
      tz = m.pos.z - kz;
      speed = m.card.chaseSpeed;
    } else if (inSafeRing(ctx.save.babusia, m.pos.x, m.pos.z)) {
      // nor does any monster come near Бабуся
      const [cx, cz] = centreOf(ctx.save.babusia.at!);
      m.state = 'flee';
      tx = m.pos.x - cx;
      tz = m.pos.z - cz;
      speed = m.card.chaseSpeed;
    } else if (seen && m.card.shy) {
      // a gift on little legs: it runs from the heroes
      m.state = 'flee';
      tx = m.pos.x - seen.hero.pos.x;
      tz = m.pos.z - seen.hero.pos.z;
      speed = m.card.chaseSpeed;
    } else if (seen) {
      m.state = 'chase';
      tx = seen.hero.pos.x - m.pos.x;
      tz = seen.hero.pos.z - m.pos.z;
      speed = m.card.chaseSpeed * pace;
      if (!m.spotted && seen.hero === ctx.player) {
        m.spotted = true;
        if (m.card.cry) cry(m, seen.dist);
        events.emit('monster:spot', { kind: m.kind, first: !spottedKinds.has(m.kind) });
        spottedKinds.add(m.kind);
      }
      const ranged = tune.ranged ? m.card.ranged : undefined;
      if (ranged && seen.dist < ranged.range) {
        // Keeps its distance and throws; the throw is slow enough to dodge.
        if (seen.dist < ranged.keep) {
          tx = -tx;
          tz = -tz;
        } else speed = 0;
        if (m.throwCd <= 0 && m.stun <= 0) {
          m.throwCd = ranged.every * (0.85 + Math.random() * 0.3);
          m.yaw = yawOf(seen.hero.pos.x - m.pos.x, seen.hero.pos.z - m.pos.z);
          m.model.play('attack');
          throwBone(ctx, m, seen.hero, ranged.speed);
        }
      }
      const reach = m.body.radius + seen.hero.body.radius + 0.45;
      if (seen.dist < reach) {
        speed = 0;
        if (m.hitCd <= 0) {
          m.hitCd = 1.3;
          m.model.play('attack');
          hurtHero(ctx, seen.hero, m.card.damage, m.pos);
        }
      }
    } else {
      m.state = 'wander';
      m.wanderTimer -= dt;
      if (m.wanderTimer <= 0) {
        m.wanderTimer = 3 + Math.random() * 4;
        const a = Math.random() * Math.PI * 2;
        if (tune.hunt && ctx.playing && !ctx.sleeping) {
          // Hunters drift towards the player's area, so standing still is not safe.
          m.wanderTarget.set(ctx.player.pos.x + Math.sin(a) * 4, 0, ctx.player.pos.z + Math.cos(a) * 4);
          m.wanderTimer = 2 + Math.random() * 2;
        } else m.wanderTarget.set(m.pos.x + Math.sin(a) * 6, 0, m.pos.z + Math.cos(a) * 6);
      }
      tx = m.wanderTarget.x - m.pos.x;
      tz = m.wanderTarget.z - m.pos.z;
      speed = Math.hypot(tx, tz) > 0.5 ? m.card.wanderSpeed * tune.monsterSpeed : 0;
    }

    const len = Math.hypot(tx, tz);
    if (m.stun <= 0) {
      const k = 1 - Math.exp(-dt * 8);
      const vx = len > 0.01 ? (tx / len) * speed : 0;
      const vz = len > 0.01 ? (tz / len) * speed : 0;
      m.body.vel.x += (vx - m.body.vel.x) * k;
      m.body.vel.z += (vz - m.body.vel.z) * k;
      if (len > 0.01 && speed > 0) m.yaw = turnTowards(m.yaw, yawOf(tx, tz), dt * 8);
    } else {
      m.body.vel.x *= 1 - dt * 3;
      m.body.vel.z *= 1 - dt * 3;
    }
    // a monster with a voice cries now and then while the party is near
    if (m.card.cry && (m.cryCd -= dt) <= 0) {
      const d = Math.hypot(m.pos.x - ctx.player.pos.x, m.pos.z - ctx.player.pos.z);
      if (d < 16 && ctx.playing && !ctx.sleeping) cry(m, d);
      else m.cryCd = 2;
    }
    stepBody(ctx.world, m.body, dt);
    m.syncModel(dt);

    if (Math.hypot(m.pos.x - ctx.player.pos.x, m.pos.z - ctx.player.pos.z) > SPAWN.despawnDist) m.alive = false;
  }

  // Remove the ones that left (defeated monsters already removed their model).
  const gone = ctx.monsters.filter((m) => !m.alive);
  if (gone.length) {
    for (const m of gone) {
      if (m.model.root.parent) {
        ctx.scene.remove(m.model.root);
        m.model.dispose();
      }
    }
    ctx.monsters = ctx.monsters.filter((m) => m.alive);
  }
}
