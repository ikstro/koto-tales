import { inCityCare } from './citySafety';
import { inSafeRing } from '../content/babusia';
import * as THREE from 'three';
import type { CharacterModel, HeroId } from '../contracts';
import { Hero, turnTowards, yawOf } from '../actors/entities';
import { jump, placeOnGround, stepBody } from '../actors/physics';
import { HEROES, HERO_ORDER, HERO_STATS } from '../content/heroes';
import type { Ctx } from '../core/ctx';
import { events } from '../core/events';
import { sfx } from '../voice/sfx';
import { fireArrow, nearestMonster } from './combat';
import { isInside } from './house';
import { playingSpeakers } from './kit';
import { onDanceFloor } from './disco';
import { FAST } from './food';
import { healing, riding } from './prizes';
import { tuneOf } from './tune';
import { healsFast } from './effects';
import { inVillage } from './villages';

const tmp = new THREE.Vector3();
/** Seconds the player has stood still (near the music, the party starts dancing). */
let stillFor = 0;
/** Helpers jump a moment after the player (seconds left for each), so the party gets out of a pit together. */
const botJumps = new Map<Hero, number>();
const BOT_JUMP_LAG = 0.14;
/** Seconds each helper has walked into a wall; past `BOT_HOP_AFTER` it jumps by itself (out of a pit after the player). */
const botBlocked = new Map<Hero, number>();
const BOT_HOP_AFTER = 0.35;

/** A hero already standing in the world (the start ritual's models), taken over as is. */
export interface HeroHandoff {
  model: CharacterModel;
  /** Where it stands; without it the hero is placed around `at` like the others. */
  pos?: THREE.Vector3;
  yaw?: number;
}

/**
 * Creates every hero; `playerId` is controlled, the others follow as helpers.
 * Heroes in `handoff` keep their model (and place and facing, if given); the rest stand around `at`.
 */
export function createHeroes(ctx: Ctx, playerId: HeroId, at: THREE.Vector3, handoff?: Partial<Record<HeroId, HeroHandoff>>): void {
  HERO_ORDER.forEach((id, i) => {
    const given = handoff?.[id];
    const hero = new Hero(id, given?.model ?? ctx.models.character(HEROES[id].model));
    if (!hero.model.root.parent) ctx.scene.add(hero.model.root);
    if (given?.pos) {
      placeOnGround(ctx.world, hero.body, given.pos.x, given.pos.z);
      hero.yaw = given.yaw ?? 0;
    } else {
      placeOnGround(ctx.world, hero.body, at.x + (i - 1) * 1.2, at.z + (i === 1 ? 0 : 0.8));
      if (!given) hero.model.update(0, 0);
    }
    hero.syncModel(0.001);
    ctx.heroes.set(id, hero);
  });
  setPlayer(ctx, playerId);
}

function setPlayer(ctx: Ctx, id: HeroId): void {
  for (const h of ctx.heroes.values()) {
    h.isPlayer = h.id === id;
    // only the hero being played casts a shadow (the skin reads this flag)
    h.model.root.userData.casts = h.isPlayer;
  }
  ctx.player = ctx.heroes.get(id)!;
  ctx.save.hero = id;
  ctx.hud.setPlayer(id);
}

export function switchTo(ctx: Ctx, id: HeroId): void {
  if (ctx.player.id === id) return;
  const before = ctx.player;
  setPlayer(ctx, id);
  // Hearts belong to whoever is being played; a fresh hero starts full.
  ctx.player.hearts = Math.max(ctx.player.hearts, before.hearts);
  ctx.effects.ring(ctx.player.pos, parseInt(HEROES[id].color.slice(1), 16));
  ctx.player.model.play('happy');
  sfx.play('switch');
  events.emit('hero:switch', { hero: id });
}

/** Out of hearts: a short nap at home, then back to the adventure. Nothing is lost. */
export async function sendHome(ctx: Ctx): Promise<void> {
  if (ctx.sleeping || !ctx.house) return;
  ctx.sleeping = true;
  const player = ctx.player;
  player.model.play('sleep');
  events.emit('hero:sleep', { hero: player.id });
  await ctx.hud.fade(true);
  const wake = ctx.house.wake;
  let i = 0;
  for (const h of ctx.heroes.values()) {
    // the player in front, the helpers in a little row behind
    const off = h === player ? null : [-1, 1, 0][i++ % 3];
    placeOnGround(ctx.world, h.body, wake.x + (off ?? 0) * 0.9, wake.z + (off === null ? 0 : off === 0 ? 1.6 : 0.9));
    h.hearts = HERO_STATS.maxHearts;
    h.invulnerable = 2;
    h.model.play('idle');
  }
  // Monsters that followed home go back to the woods.
  for (const m of ctx.monsters) if (m.pos.distanceTo(wake) < 16) m.alive = false;
  await ctx.hud.fade(false);
  sfx.play('wake');
  ctx.sleeping = false;
  events.emit('hero:wake', { hero: player.id });
}

export function updateHeroes(ctx: Ctx, dt: number): void {
  const { input, world } = ctx;
  if (input.pendingHero) {
    if (ctx.playing && !ctx.sleeping) switchTo(ctx, input.pendingHero);
    input.pendingHero = null;
  }
  const player = ctx.player;
  const bots = [...ctx.heroes.values()].filter((h) => h !== player);

  for (const h of ctx.heroes.values()) {
    h.fireCd -= dt;
    h.boltCd -= dt * h.boltRate;
    h.invulnerable -= dt;
    h.sinceHit += dt;
  }

  // ── the player ──
  if (!ctx.sleeping) {
    const speed = player.card.speed * (player.body.inWater ? 0.6 : 1) * (ctx.fast > 0 ? FAST : 1) * ctx.mountSpeed;
    const k = 1 - Math.exp(-dt * 14);
    player.body.vel.x += (input.moveX * speed - player.body.vel.x) * k;
    player.body.vel.z += (input.moveY * speed - player.body.vel.z) * k;
    if (Math.hypot(input.moveX, input.moveY) > 0.1) {
      player.yaw = turnTowards(player.yaw, yawOf(input.moveX, input.moveY), dt * 12);
    }
  } else {
    player.body.vel.x *= 0.8;
    player.body.vel.z *= 0.8;
  }

  // The jump piece: the player jumps (two blocks), the helpers one after another a moment later.
  if (input.take('jump') && ctx.playing && !ctx.sleeping && !ctx.napping && jump(player.body)) {
    events.emit('hero:jump', {});
    sfx.play('jump', { pitch: 0.95 + Math.random() * 0.1 });
    bots.forEach((bot, i) => botJumps.set(bot, BOT_JUMP_LAG * (i + 1)));
  }
  for (const [bot, t] of botJumps) {
    if (t - dt > 0) botJumps.set(bot, t - dt);
    else {
      botJumps.delete(bot);
      if (bot !== ctx.player && jump(bot.body)) sfx.play('jump', { pitch: 1.1 + Math.random() * 0.1, volume: 0.5 });
    }
  }

  // Standing still near a playing speaker, the party dances (on a working dance floor, at
  // once); a step and it stops.
  const moving = Math.hypot(input.moveX, input.moveY) > 0.1;
  stillFor = moving || ctx.sleeping ? 0 : stillFor + dt;
  const floor = onDanceFloor(player.pos.x, player.pos.y, player.pos.z);
  const party =
    (floor && stillFor > 0.25) ||
    (stillFor > 1.2 && playingSpeakers().some((sp) => Math.hypot(sp.centre.x - player.pos.x, sp.centre.z - player.pos.z) < sp.dance));
  for (const h of ctx.heroes.values()) {
    const want = party && Math.hypot(h.body.vel.x, h.body.vel.z) < 0.4;
    if (want !== h.dancing) {
      h.dancing = want;
      h.model.play(want ? 'dance' : 'idle');
    }
  }

  // Hearts come back on their own, quickly at home.
  if (player.hearts < HERO_STATS.maxHearts && player.sinceHit > HERO_STATS.regenDelay) {
    player.regenTimer += dt;
    const every = (ctx.house && isInside(ctx.house, player.pos)) || inVillage(ctx, player.pos.x, player.pos.z) || inSafeRing(ctx.save.babusia, player.pos.x, player.pos.z) || riding(player) || healing(player.pos) || healsFast(ctx) || inCityCare(player.pos.x, player.pos.z) ? HERO_STATS.regenEveryAtHome : tuneOf(ctx).regenEvery;
    if (player.regenTimer >= every) {
      player.regenTimer = 0;
      player.hearts += 1;
    }
  }

  // ── helpers follow the player and fight on their own ──
  const fwdX = Math.sin(player.yaw);
  const fwdZ = Math.cos(player.yaw);
  // helpers leave dancing monsters alone
  const dancers = new Set(ctx.monsters.filter((m) => m.state === 'dance'));
  bots.forEach((bot, i) => {
    const side = i === 0 ? 1 : i === 1 ? -1 : 0;
    // Behind the player, one on each side (character's left is +X when facing +Z), the third
    // straight behind a little further. When that spot is inside a wall (on the doorstep,
    // facing out) or on the far side of one (a hero by a wall inside a house), try beside, then
    // in front; none free: right by the player.
    const leftX = Math.cos(player.yaw);
    const leftZ = -Math.sin(player.yaw);
    const fy = Math.floor(player.pos.y + 0.01);
    const open = (x: number, z: number) => !world.isSolid(Math.floor(x), fy, Math.floor(z)) && !world.isSolid(Math.floor(x), fy + 1, Math.floor(z));
    const reachable = (x: number, z: number) => {
      const n = Math.ceil(Math.hypot(x - player.pos.x, z - player.pos.z) / 0.35);
      for (let k = 1; k <= n; k++) if (!open(player.pos.x + ((x - player.pos.x) * k) / n, player.pos.z + ((z - player.pos.z) * k) / n)) return false;
      return true;
    };
    let tx = player.pos.x;
    let tz = player.pos.z;
    let found = false;
    for (const back of side ? [1.5, 0, -1.5] : [2.6, 1.3, -1.5]) {
      tx = player.pos.x - fwdX * back + leftX * 1.5 * side;
      tz = player.pos.z - fwdZ * back + leftZ * 1.5 * side;
      if (reachable(tx, tz)) {
        found = true;
        break;
      }
    }
    if (!found) {
      tx = player.pos.x;
      tz = player.pos.z;
    }
    const dx = tx - bot.pos.x;
    const dz = tz - bot.pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 22 || (bot.stuckTime > 2.5 && dist > 3)) {
      ctx.effects.poof(tmp.copy(bot.pos).setY(bot.pos.y + 0.6), 0xffffff, 8);
      placeOnGround(world, bot.body, tx, tz);
      bot.stuckTime = 0;
      ctx.effects.poof(tmp.copy(bot.pos).setY(bot.pos.y + 0.6), 0xffffff, 8);
      return;
    }

    let vx = 0;
    let vz = 0;
    if (dist > 0.7 && !ctx.sleeping) {
      const spd = Math.min(bot.card.speed * 1.2 * (ctx.fast > 0 ? FAST : 1), dist * 2.2);
      vx = (dx / dist) * spd;
      vz = (dz / dist) * spd;
      bot.yaw = turnTowards(bot.yaw, yawOf(dx, dz), dt * 10);
    }
    const k = 1 - Math.exp(-dt * 10);
    bot.body.vel.x += (vx - bot.body.vel.x) * k;
    bot.body.vel.z += (vz - bot.body.vel.z) * k;
    bot.stuckTime = bot.body.blocked && dist > 3 ? bot.stuckTime + dt : 0;
    const walled = bot.body.blocked && dist > 1.2 ? (botBlocked.get(bot) ?? 0) + dt : 0;
    botBlocked.set(bot, walled);
    if (walled > BOT_HOP_AFTER && !ctx.sleeping && jump(bot.body)) botBlocked.set(bot, 0);

    if (ctx.playing && !ctx.sleeping) {
      bot.botFireCd -= dt;
      const target = nearestMonster(ctx, bot.pos, 9, undefined, dancers);
      if (target) {
        if (dist < 3) bot.yaw = turnTowards(bot.yaw, yawOf(target.pos.x - bot.pos.x, target.pos.z - bot.pos.z), dt * 12);
        if (bot.botFireCd <= 0) {
          const [lo, hi] = tuneOf(ctx).helperFireEvery;
          bot.botFireCd = lo + Math.random() * (hi - lo);
          fireArrow(ctx, bot);
        }
        // no lightning for helpers: only the child casts it, by its button
      } else if (bot.botFireCd <= 0 && ctx.boss?.isTarget(bot.pos, 13)) {
        // helpers join in only when the boss's mouth is open (no pointless «дзинь» spam)
        const [lo, hi] = tuneOf(ctx).helperFireEvery;
        bot.botFireCd = lo + Math.random() * (hi - lo);
        fireArrow(ctx, bot);
      }
    }
  });

  for (const h of ctx.heroes.values()) {
    stepBody(world, h.body, dt);
    h.syncModel(dt);
  }
}
