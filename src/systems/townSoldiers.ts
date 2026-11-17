/**
 * The soldiers of a town's barracks (DESIGN.md «Town»): toy soldiers with wooden swords and shields.
 * They stand in line before the barracks, stroll along the road in turn, and run at any monster in
 * the town's street. Their wins in the town put coins into the barracks' box and count for nothing
 * else (in the town's own defence wave every win counts). A tap on a soldier takes one along: he
 * walks with the party and fights beside it — those wins are the party's — until the party comes
 * back to his town, the next morning, or a second tap. Nothing can hurt a soldier.
 * Not saved: a load finds everyone at the barracks.
 */
import * as THREE from 'three';
import type { Monster } from '../actors/entities';
import { HERO_STATS } from '../content/heroes';
import type { CharacterModel, ModelAction } from '../contracts';
import type { Ctx } from '../core/ctx';
import { tappedAt } from '../ui/worldTap';
import { sfx } from '../voice/sfx';
import { voice } from '../voice/voice';
import { damageMonster } from './combat';

/** What the town tells its soldiers each frame (systems/city.ts). */
export interface SoldierEnv {
  /** The town's id and its middle; soldiers do not chase further than `reach` from it. */
  town: number;
  x: number;
  z: number;
  reach: number;
  /** The barracks by the road: where each soldier stands, how many there are, seconds between blows. */
  posts: readonly THREE.Vector3[];
  count: number;
  every: number;
  /** A win in the town that is nobody's: coins into the box. */
  win(): void;
  /** Whether a spot is in the town's street (a monster there is chased). */
  inStreet(x: number, z: number): boolean;
  /** A monster of the town's own defence: beaten by anyone, it counts. */
  ours(m: Monster): boolean;
  /** A stroll along the road from the barracks and back to post `i` (points to walk through), or null. */
  stroll(i: number): [number, number][] | null;
  /** The way back to post `i` from where a soldier stands. */
  home(from: THREE.Vector3, i: number): [number, number][];
  ground(x: number, z: number): number;
}

const WALK = 1.7;
const RUN = 3.8;
/** A blow lands from this close; a monster this near a soldier is his even off the street. */
const BLOW = 1.5;
const SEES = 9;
/** With the party: he keeps this close, and fights what comes this near the hero. */
const SIDE: readonly [number, number] = [2.3, 0.9];
const GUARDS = 8;
const MAX = 4;

type State = 'rest' | 'walk' | 'back' | 'chase' | 'escort';
interface Soldier {
  model: CharacterModel;
  pos: THREE.Vector3;
  yaw: number;
  state: State;
  path: [number, number][];
  wait: number;
  hit: number;
  action: ModelAction;
  placed: boolean;
}

const soldiers: Soldier[] = [];
let escort: Soldier | null = null;
let escortTown = 0;
let escortDay = 0;
let escortLeft = false;
const dir = new THREE.Vector3();
const tmp = new THREE.Vector3();

export function initSoldiers(ctx: Ctx): void {
  // in the scene from the start, hidden, so their shaders are built under the title
  for (let i = 0; i < MAX; i++) {
    const model = ctx.models.character({ kind: 'parts', id: 'town_soldier' });
    model.root.visible = false;
    ctx.scene.add(model.root);
    soldiers.push({ model, pos: new THREE.Vector3(), yaw: 0, state: 'rest', path: [], wait: 0, hit: 0, action: 'idle', placed: false });
  }
}

const fights = (m: Monster): boolean => m.alive && m.state !== 'dance' && !m.card.shy;

function nearest(ctx: Ctx, from: THREE.Vector3, ok: (m: Monster, d: number) => boolean): Monster | null {
  let best: Monster | null = null;
  let bestD = Infinity;
  for (const m of ctx.monsters) {
    if (!fights(m)) continue;
    const d = Math.hypot(m.pos.x - from.x, m.pos.z - from.z);
    if (d < bestD && ok(m, d)) {
      best = m;
      bestD = d;
    }
  }
  return best;
}

/** Towards a point over open ground; true when there. */
function go(s: Soldier, x: number, z: number, speed: number, dt: number, ground: (x: number, z: number) => number, stop = 0.12): boolean {
  const dx = x - s.pos.x;
  const dz = z - s.pos.z;
  const d = Math.hypot(dx, dz);
  if (d <= stop) return true;
  const step = Math.min(d - stop * 0.5, dt * speed);
  s.pos.x += (dx / d) * step;
  s.pos.z += (dz / d) * step;
  s.pos.y += (ground(s.pos.x, s.pos.z) - s.pos.y) * Math.min(1, dt * 12);
  s.yaw = Math.atan2(dx, dz);
  return false;
}

/** Runs at a monster and strikes it; `by`: whose win it is. Returns the speed he moves at. */
function fight(ctx: Ctx, s: Soldier, m: Monster, every: number, dt: number, ground: (x: number, z: number) => number, mine: boolean, won: () => void): number {
  s.hit -= dt;
  if (!go(s, m.pos.x, m.pos.z, RUN, dt, ground, BLOW * 0.8)) return RUN;
  s.yaw = Math.atan2(m.pos.x - s.pos.x, m.pos.z - s.pos.z);
  if (s.hit > 0) return 0;
  s.hit = every;
  s.model.play('attack');
  s.action = 'attack';
  dir.set(m.pos.x - s.pos.x, 0, m.pos.z - s.pos.z).normalize();
  // a hero who hit it first keeps the win, as with the guard and the wind
  const heroes = !!m.lastHitBy;
  damageMonster(ctx, m, HERO_STATS.arrowDamage, dir, mine ? ctx.player : null);
  if (!m.alive && !mine && !heroes) won();
  return 0;
}

function show(s: Soldier, dt: number, speed: number, action: ModelAction): void {
  if (action !== s.action && s.action !== 'attack') {
    s.model.play(action);
    s.action = action;
  } else if (s.action === 'attack' && s.hit < 0.45) s.action = 'idle';
  s.model.root.visible = true;
  s.model.root.position.copy(s.pos);
  s.model.root.rotation.y = s.yaw;
  s.model.update(dt, speed);
}

function endEscort(say: boolean): void {
  if (!escort) return;
  escort.state = 'rest';
  escort.placed = false;
  escort.model.root.visible = false;
  escort = null;
  if (say) voice.say('town_soldier_back', { priority: 6, interrupt: true });
}

/** Every frame, in a town or out of it (`env` null: no barracks works where the party is). */
export function updateSoldiers(ctx: Ctx, dt: number, env: SoldierEnv | null, townId: number | null): void {
  const ground = (x: number, z: number): number => ctx.world.groundHeight(Math.floor(x), Math.floor(z));
  // the one who walks with the party
  if (escort) {
    if (townId !== escortTown) escortLeft = true;
    if (ctx.save.day !== escortDay || (escortLeft && townId === escortTown)) endEscort(true);
  }
  if (escort) {
    const s = escort;
    const p = ctx.player.pos;
    const far = Math.hypot(p.x - s.pos.x, p.z - s.pos.z);
    if (far > 30) s.pos.set(p.x + SIDE[0], p.y, p.z + SIDE[1]);
    const m = nearest(ctx, p, (x, d) => d < GUARDS && Math.hypot(x.pos.x - s.pos.x, x.pos.z - s.pos.z) < GUARDS + 4);
    let speed = 0;
    if (m) speed = fight(ctx, s, m, 1, dt, ground, true, () => {});
    else {
      // his own place at the hero's side, clear of the helpers who walk behind
      const sx = p.x + SIDE[0];
      const sz = p.z + SIDE[1];
      const off = Math.hypot(sx - s.pos.x, sz - s.pos.z);
      if (off > 0.9) {
        speed = Math.min(7, 1.5 + off * 2.5);
        if (go(s, sx, sz, speed, dt, ground, 0.3)) speed = 0;
      }
    }
    show(s, dt, speed, 'idle');
  }
  const rest = soldiers.filter((s) => s !== escort);
  const n = env ? Math.min(env.count - (escort && escortTown === env.town ? 1 : 0), rest.length) : 0;
  rest.forEach((s, i) => {
    if (!env || i >= n) {
      s.model.root.visible = false;
      s.placed = false;
      return;
    }
    const post = env.posts[i % env.posts.length];
    if (!s.placed) {
      s.placed = true;
      s.pos.copy(post);
      s.state = 'rest';
      s.wait = 4 + i * 5;
      s.yaw = 0;
    }
    const inTown = (m: Monster): boolean => Math.hypot(m.pos.x - env.x, m.pos.z - env.z) < env.reach;
    const m = nearest(ctx, s.pos, (x, d) => inTown(x) && (d < SEES || env.inStreet(x.pos.x, x.pos.z) || env.ours(x)) && d < 40);
    let speed = 0;
    if (m) {
      s.state = 'chase';
      speed = fight(ctx, s, m, env.every, dt, env.ground, env.ours(m), env.win);
    } else {
      if (s.state === 'chase') {
        s.state = 'back';
        s.path = env.home(s.pos, i);
      }
      switch (s.state) {
        case 'rest':
          s.yaw += (0 - s.yaw) * Math.min(1, dt * 6);
          s.wait -= dt;
          if (s.wait > 0) break;
          {
            const path = env.stroll(i);
            if (path) {
              s.path = path;
              s.state = 'walk';
            } else s.wait = 6;
          }
          break;
        case 'walk':
        case 'back': {
          const next = s.path[0];
          if (!next) {
            s.state = 'rest';
            s.wait = 9 + ((i * 7 + Math.floor(performance.now() / 900)) % 9);
            break;
          }
          speed = WALK;
          if (go(s, next[0], next[1], WALK, dt, env.ground)) s.path.shift();
          break;
        }
      }
    }
    show(s, dt, speed, 'idle');
  });
}

/** A soldier comes along with the party, or the one who walks with it goes back to his post. */
function take(ctx: Ctx, s: Soldier, townId: number): void {
  sfx.play('click');
  if (s === escort) endEscort(true);
  else if (!escort) {
    escort = s;
    escortTown = townId;
    escortDay = ctx.save.day;
    escortLeft = false;
    s.state = 'escort';
    voice.say('town_soldier', { priority: 6, interrupt: true });
  }
}

/** A tap on a soldier: he comes along with the party, or goes back to his post. True when a soldier was tapped. */
export function tapSoldier(ctx: Ctx, townId: number): boolean {
  for (const s of soldiers) {
    if (!s.model.root.visible || !tappedAt(ctx, tmp.copy(s.pos).setY(s.pos.y + 1), 0.8)) continue;
    take(ctx, s, townId);
    return true;
  }
  return false;
}

/** For checks: as a tap on the one who walks with the party, or on the first soldier at his post. */
export function debugTake(ctx: Ctx, townId: number): boolean {
  const s = escort ?? soldiers.find((x) => x.model.root.visible);
  if (s) take(ctx, s, townId);
  return !!s;
}

/** For checks. */
export const soldiersDebug = () => ({ shown: soldiers.filter((s) => s.model.root.visible).length, escort: escort ? escort.pos.toArray() : null, states: soldiers.map((s) => s.state) });
