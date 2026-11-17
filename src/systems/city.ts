/**
 * The town's life (DESIGN.md «Town»). The rules are plain data in content/city.ts and
 * content/townRoads.ts; this file shows them and lets the child touch them:
 * - what stands by a road that leads to the hall works; the rest shows a picture of what it lacks;
 * - townsfolk come by themselves into a free place of a house on the road, stroll along the road,
 *   eat at the restaurant and leave coins in its jar;
 * - the cook makes dishes from whatever the party put into the basket;
 * - a tap on a building does one thing; the hall opens the town's book, the restaurant its basket.
 * Only the town the party stands in lives; nothing is spent or earned while they are away.
 */
import * as THREE from 'three';
import { RESTAURANT } from '../assets/city';
import { BUILDINGS, type BuildingId } from '../content/buildings';
import {
  CITY, CITY_GARDENS, CITY_GARDEN_PRICE, CITY_MOST, CITY_PRICES, CITY_START, CITY_START_FOOD, PRODUCT_PRICES,
  advanceJob, arrive, buyProduct, canUpgrade, collectJar, cookTakes, dishCount, finishMeal, isCity, isDish, nextDish,
  newCityObject, pantrySize, places, reserveMeal, spend, startJob, townAt, transfer, upgrade, upgradePrice,
  type CityKind, type CityObject, type CityThing, type Resident, type Town,
} from '../content/city';
import type { LineId } from '../content/lines';
import { PRODUCTS } from '../content/recipes';
import { roadState, route, spread, tileAt, tileCentre, touching, type RoadSite, type RoadState } from '../content/townRoads';
import type { CharacterModel, ItemId, ModelAction } from '../contracts';
import type { Ctx } from '../core/ctx';
import { events } from '../core/events';
import { TownPlate, type TownTile, type TownView } from '../ui/city';
import type { SpriteName } from '../ui/hudSprites';
import { tappedAt, tappedInBox } from '../ui/worldTap';
import { sfx } from '../voice/sfx';
import { voice } from '../voice/voice';
import { setCitySafe } from './citySafety';
import { pushCarried } from './effects';
import { addToKit, kitTaken, owned, pushHud, selectedBuilding, standingWhere, type Standing } from './kit';
import { writeSave } from './save';
import { debugLayTo, dropRoads, initTownRoads, redrawRoads, roadCell, roadTiles, roadsVersion, setWet, updateTownRoads, useRoads } from './townRoads';

const SPEED = 1.6;
/** How far a tap on a building is heard from, and how close the hero stands to make it better. */
const TAP_REACH = 16;
const COOKS = 2;
const HUD = `${import.meta.env.BASE_URL}hud/`;
/** What the hall sells, in the book's order. */
const SHOP: readonly BuildingId[] = ['city_house', 'city_restaurant', 'city_well', 'city_tower', 'garden'];

type State = 'home' | 'come' | 'out' | 'stand' | 'back' | 'toEat' | 'eat';
/** A townsperson as the game shows them (the save keeps only who they are, their home and their meal). */
interface Mind {
  state: State;
  path: [number, number][];
  wait: number;
  pos: THREE.Vector3;
  yaw: number;
  action: ModelAction;
  waved: boolean;
}

let plate: TownPlate | null = null;
let town: Town | null = null;
/** The hall stands: the town is awake. */
let awake = false;
let sites: Standing[] = [];
let roads: RoadState = { joined: new Set(), water: new Set(), wet: new Set(), live: new Set(), gate: new Map() };
/** Each joined building's own tile of the live road. */
const gates = new Map<string, number>();
let seenRoads = -1;
let dirty = true;
let tick = 0;
let arriveIn = 0;
const minds = new Map<number, Mind>();
const folk: CharacterModel[] = [];
const cooks: CharacterModel[] = [];
const cookAction: ModelAction[] = [];
const counters = new Map<string, { sig: string; root: THREE.Group }>();
/** The restaurant whose basket is open: its cook waits until the child is done. */
let basket: string | null = null;
let gave = false;
let bookTab = 0;
let chosen: BuildingId | null = null;
let needs: { at: THREE.Vector3; img: string; d: number }[] = [];
let lastChat = -1e9;
let needsShown = false;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
/** Each tile's walking spot, worked out again after every change. */
const spots = new Map<number, [number, number]>();
let theCtx: Ctx | null = null;

const say = (id: LineId) => voice.say(id, { priority: 6, interrupt: true });
/** A word in passing: never over another line, and not too often. */
function chat(id: LineId): void {
  if (performance.now() - lastChat < 14000 || voice.isSpeaking()) return;
  lastChat = performance.now();
  voice.say(id, { priority: 2 });
}
const woman = (r: Resident): boolean => r.look % 2 === 1;
const line = (base: 'town_hello' | 'town_arrive' | 'town_hungry' | 'town_yum' | 'town_home', r: Resident): LineId => `${base}_${woman(r) ? 'f' : 'm'}` as LineId;

function object(ctx: Ctx, s: Standing): CityObject {
  if (!s.rec.uid || !ctx.save.city.objects[s.rec.uid]) s.rec.uid = newCityObject(ctx.save.city, s.card.id as CityThing).uid;
  return ctx.save.city.objects[s.rec.uid];
}
const doorOf = (s: Standing): [number, number] => [s.centre.x, s.rec.z + s.card.size[1] + 0.55];
const at = (s: Standing, p: readonly [number, number, number], out = new THREE.Vector3()): THREE.Vector3 => out.set(s.centre.x + p[0], s.centre.y + p[1], s.centre.z + p[2]);
const jarOf = (s: Standing, out = new THREE.Vector3()): THREE.Vector3 => at(s, RESTAURANT.jar, out);
const ground = (ctx: Ctx, x: number, z: number): number => ctx.world.groundHeight(Math.floor(x), Math.floor(z)) + (roadCell(Math.floor(x), Math.floor(z)) ? 0.09 : 0);
const near = (ctx: Ctx, p: THREE.Vector3, d: number): boolean => Math.hypot(p.x - ctx.player.pos.x, p.z - ctx.player.pos.z) < d;
const joined = (s: Standing): boolean => awake && !!s.rec.uid && roads.joined.has(s.rec.uid);
const siteOf = (uid: string): Standing | undefined => sites.find((s) => s.rec.uid === uid);

export function initCity(ctx: Ctx): void {
  const city = ctx.save.city;
  const placed = new Set(ctx.save.placed.flatMap((p) => (p.uid ? [p.uid] : [])));
  city.packed = city.packed.filter((uid) => !placed.has(uid));
  for (const o of Object.values(city.objects)) if (!placed.has(o.uid) && !city.packed.includes(o.uid)) city.packed.push(o.uid);
  // every packed instance has its piece in the box
  for (const kind of Object.keys(CITY_PRICES) as CityKind[]) {
    if (kind === 'city_road') continue;
    const n = city.packed.filter((uid) => city.objects[uid]?.kind === kind).length;
    if (n > (ctx.save.kit[kind] ?? 0)) ctx.save.kit[kind] = n;
  }
  initTownRoads(ctx);
  plate = new TownPlate(ctx.hud.root.parentElement ?? document.body);
  plate.onClose = () => closed(ctx);
  // the townsfolk stand in the scene from the start, hidden, so their shaders are built under the title
  const hidden = (id: string): CharacterModel => {
    const model = ctx.models.character({ kind: 'parts', id });
    model.root.visible = false;
    ctx.scene.add(model.root);
    return model;
  };
  for (let i = 0; i < CITY.looks; i++) folk.push(hidden(`town_${i}`));
  for (let i = 0; i < COOKS; i++) {
    cooks.push(hidden('town_cook'));
    cookAction.push('idle');
  }
  const moved = () => {
    dirty = true;
    redrawRoads();
    if (town) dropRoads(ctx, (x, z) => kitTaken(ctx, x, z));
  };
  events.on('building:placed', moved);
  events.on('building:folded', moved);
}

// ─── the town the party is in ───────────────────────────────────────────────

function hideAll(ctx: Ctx): void {
  for (const m of folk) m.root.visible = false;
  for (const m of cooks) m.root.visible = false;
  for (const c of counters.values()) c.root.removeFromParent();
  counters.clear();
  if (needsShown) {
    ctx.hud.setNeeds([]);
    needsShown = false;
  }
  ctx.hud.setUpgrade(null);
}

function enter(ctx: Ctx, t: Town | null): void {
  town = t;
  minds.clear();
  sites = [];
  gates.clear();
  awake = false;
  hideAll(ctx);
  useRoads(ctx, t, false);
  if (!t) {
    setCitySafe([]);
    return;
  }
  // a tile an older town left under a building gives way
  dropRoads(ctx, (x, z) => kitTaken(ctx, x, z));
  dirty = true;
  arriveIn = t.residents.length ? CITY.arrive : 4;
  if (!ctx.save.said.includes('city_changed')) {
    ctx.save.said.push('city_changed');
    voice.say('city_changed', { priority: 5 });
  }
}

/** Once a second and after every change: what is joined, where the water runs, what each building shows. */
function rebuild(ctx: Ctx): void {
  const t = town!;
  dirty = false;
  seenRoads = roadsVersion();
  theCtx = ctx;
  spots.clear();
  sites = standingWhere((c) => isCity(c.id)).filter((s) => Math.hypot(s.centre.x - t.x, s.centre.z - t.z) <= CITY.radius + 4);
  awake = !!t.hall && sites.some((s) => s.rec.uid === t.hall);
  useRoads(ctx, t, awake);
  const tiles = roadTiles();
  const list: RoadSite[] = sites.map((s) => {
    const o = object(ctx, s);
    return { uid: o.uid, kind: o.kind, level: o.level, rect: { x0: s.rec.x, z0: s.rec.z, x1: s.rec.x + s.card.size[0], z1: s.rec.z + s.card.size[1] }, door: doorOf(s) };
  });
  roads = roadState(tiles, list, awake ? t.hall : null);
  gates.clear();
  for (const site of list) {
    const gate = touching(tiles, site.rect, site.door[0], site.door[1]).find((k) => roads.live.has(k));
    if (gate !== undefined) gates.set(site.uid, gate);
  }
  setWet(roads.wet);
  setCitySafe(sites.filter((s) => s.card.id === 'city_hall' || (joined(s) && (s.card.id === 'city_house' || s.card.id === 'city_restaurant'))).map((s) => s.centre));
  for (const s of sites) {
    const o = object(ctx, s);
    const atHome = t.residents.filter((r) => r.home === o.uid && (minds.get(r.id)?.state ?? 'home') === 'home').length;
    s.extra.level = o.level;
    s.extra.town = { joined: joined(s), water: roads.water.has(o.uid), lit: joined(s) ? atHome : 0, dishes: dishCount(o), jar: o.jar, cooking: !!o.job };
    if (o.kind === 'city_tower') s.extra.waterFill = roads.water.has(o.uid) ? 1 : 0;
  }
  showCounters(ctx);
  findNeeds(ctx);
}

/** The ready portions stand on the restaurant's counter, as their real models. */
function showCounters(ctx: Ctx): void {
  for (const [uid, c] of counters) {
    if (siteOf(uid)) continue;
    c.root.removeFromParent();
    counters.delete(uid);
  }
  for (const s of sites) {
    if (s.card.id !== 'city_restaurant') continue;
    const o = object(ctx, s);
    const dishes: ItemId[] = [];
    for (const id of Object.keys(o.stock) as ItemId[]) if (isDish(id)) for (let n = 0; n < (o.stock[id] ?? 0) && dishes.length < RESTAURANT.counter.length; n++) dishes.push(id);
    const sig = `${s.rec.x},${s.rec.z}:${dishes.join(',')}`;
    const old = counters.get(o.uid);
    if (old?.sig === sig) continue;
    old?.root.removeFromParent();
    const root = new THREE.Group();
    dishes.forEach((id, i) => {
      const item = ctx.models.item(id);
      item.position.set(...RESTAURANT.counter[i]);
      item.scale.multiplyScalar(0.7);
      root.add(item);
    });
    root.position.copy(s.centre);
    ctx.scene.add(root);
    counters.set(o.uid, { sig, root });
  }
}

/** What each building and townsperson is short of, as picture bubbles (the nearest few are shown). */
function findNeeds(ctx: Ctx): void {
  const t = town!;
  needs = [];
  const roof = (s: Standing) => new THREE.Vector3(s.centre.x, s.centre.y + (s.card.id === 'city_well' ? 2.4 : 3.6), s.centre.z);
  for (const s of sites) {
    const o = object(ctx, s);
    if (o.kind === 'city_hall') continue;
    if (!awake) needs.push({ at: roof(s), img: `${HUD}b-city_hall.png`, d: 0 });
    else if (!roads.joined.has(o.uid)) needs.push({ at: roof(s), img: `${HUD}b-city_road.png`, d: 0 });
    else if (o.kind === 'city_restaurant') {
      if (o.jar >= CITY.jarShow) needs.push({ at: jarOf(s).setY(s.centre.y + 1.5), img: `${HUD}coin.png`, d: 0 });
      if (!dishCount(o) && !o.job && !nextDish(o.stock)) needs.push({ at: roof(s), img: ctx.portraits.items.carrot, d: 0 });
    }
  }
  // hungry people out in the street with nowhere to eat: a plate over two heads at most
  let hungry = 0;
  for (const r of t.residents) {
    const m = minds.get(r.id);
    if (hungry >= 2 || !m || m.state === 'home' || r.meal || r.hunger < CITY.mealSeconds) continue;
    hungry++;
    needs.push({ at: m.pos, img: ctx.portraits.items.borscht, d: -1 });
  }
}

function pushNeeds(ctx: Ctx): void {
  const p = ctx.player.pos;
  const out: { x: number; y: number; img: string }[] = [];
  for (const n of needs) n.d = Math.hypot(n.at.x - p.x, n.at.z - p.z);
  for (const n of [...needs].sort((a, b) => a.d - b.d)) {
    if (out.length >= 6 || n.d > 26) break;
    // a person's bubble rides over their head
    tmp.copy(n.at);
    if (n.at.y < p.y + 2.2 && n.img !== `${HUD}coin.png`) tmp.y += 2.3;
    tmp.project(ctx.camera);
    if (tmp.z > 1 || Math.abs(tmp.x) > 1.1 || Math.abs(tmp.y) > 1.1) continue;
    out.push({ x: (tmp.x * 0.5 + 0.5) * window.innerWidth, y: (-tmp.y * 0.5 + 0.5) * window.innerHeight, img: n.img });
  }
  if (!out.length && !needsShown) return;
  needsShown = out.length > 0;
  ctx.hud.setNeeds(out);
}

// ─── the economy, once a second ─────────────────────────────────────────────

function second(ctx: Ctx): void {
  const t = town!;
  const restaurants = sites.filter((s) => s.card.id === 'city_restaurant' && joined(s));
  for (const s of restaurants) {
    const o = object(ctx, s);
    if (basket !== o.uid) startJob(o);
    const dish = advanceJob(o, 1);
    if (dish) {
      dirty = true;
      if (near(ctx, s.centre, 14)) {
        sfx.play('clink');
        chat('city_cooked');
      }
    }
  }
  for (const r of t.residents) {
    const home = siteOf(r.home);
    if (!home || !joined(home)) continue;
    r.hunger = Math.min(CITY.mealSeconds, r.hunger + 1);
    if (r.meal || r.hunger < CITY.mealSeconds) continue;
    for (const s of restaurants) {
      if (!reserveMeal(t, r, object(ctx, s))) continue;
      dirty = true;
      break;
    }
  }
  // someone new for a house with a free place
  const free = sites.find((s) => {
    if (s.card.id !== 'city_house' || !joined(s)) return false;
    const o = object(ctx, s);
    return t.residents.filter((r) => r.home === o.uid).length < places(o, roads.water.has(o.uid));
  });
  if (free && t.residents.length < CITY.residents) {
    arriveIn -= 1;
    if (arriveIn <= 0) {
      const r = arrive(t, object(ctx, free), true);
      arriveIn = CITY.arrive;
      if (r) welcome(ctx, r, free);
    }
  }
}

/** A newcomer walks in from the far end of the road. */
function welcome(ctx: Ctx, r: Resident, home: Standing): void {
  const tiles = roadTiles();
  const hall = town!.hall ? gates.get(town!.hall) : undefined;
  const gate = gates.get(r.home);
  let from = gate;
  if (hall !== undefined) {
    let far = -1;
    for (const [k, d] of spread(tiles, [hall])) {
      if (d <= far) continue;
      far = d;
      from = k;
    }
  }
  const m = mind(ctx, r, home);
  const path = from !== undefined && gate !== undefined ? way(from, gate, doorOf(home)) : null;
  if (from !== undefined && path) {
    const [x, z] = tileCentre(from);
    m.pos.set(x, ground(ctx, x, z), z);
    m.path = path;
    m.state = 'come';
  }
  dirty = true;
  if (near(ctx, m.pos, 30)) {
    sfx.play('door', { volume: 0.6 });
    chat(line('town_arrive', r));
  }
}

// ─── townsfolk ──────────────────────────────────────────────────────────────

function mind(ctx: Ctx, r: Resident, home: Standing): Mind {
  let m = minds.get(r.id);
  if (!m) {
    const [x, z] = doorOf(home);
    m = { state: 'home', path: [], wait: 3 + ((r.id * 7) % 11), pos: new THREE.Vector3(x, ground(ctx, x, z), z), yaw: 0, action: 'idle', waved: false };
    minds.set(r.id, m);
  }
  return m;
}

/** Keeps to the right of the road, so people coming the other way pass by. */
function lane(points: [number, number][]): [number, number][] {
  return points.map(([x, z], i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const d = Math.hypot(dx, dz) || 1;
    return [x - (dz / d) * 0.42, z + (dx / d) * 0.42];
  });
}

/** Where people walk on a tile: the middle of its paved part (a tile may run half under a building's edge). */
function spotOf(key: number): [number, number] {
  let spot = spots.get(key);
  if (!spot) {
    const [cx, cz] = tileCentre(key);
    let x = 0;
    let z = 0;
    let n = 0;
    for (const dx of [-0.5, 0.5]) {
      for (const dz of [-0.5, 0.5]) {
        if (theCtx && kitTaken(theCtx, Math.floor(cx + dx), Math.floor(cz + dz))) continue;
        x += cx + dx;
        z += cz + dz;
        n++;
      }
    }
    spot = n ? [x / n, z / n] : [cx, cz];
    spots.set(key, spot);
  }
  return spot;
}

/** Along the road from one tile to another, then the last steps to `end`. */
function way(from: number, to: number, end: [number, number]): [number, number][] | null {
  const r = route(roadTiles(), from, to);
  return r ? [...lane(r.map(spotOf)), end] : null;
}

/** From where they stand now: onto the road at the nearest of their tiles, then along it. */
function wayFrom(m: Mind, fallback: number, to: number, end: [number, number]): [number, number][] | null {
  const here = tileAt(m.pos.x, m.pos.z);
  return way(roads.live.has(here) ? here : fallback, to, end);
}

function step(ctx: Ctx, m: Mind, dt: number): boolean {
  const next = m.path[0];
  if (!next) return true;
  const dx = next[0] - m.pos.x;
  const dz = next[1] - m.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.12) {
    m.path.shift();
    return m.path.length === 0;
  }
  const s = Math.min(d, dt * SPEED);
  m.pos.x += (dx / d) * s;
  m.pos.z += (dz / d) * s;
  m.pos.y += (ground(ctx, m.pos.x, m.pos.z) - m.pos.y) * Math.min(1, dt * 12);
  m.yaw = Math.atan2(dx, dz);
  return false;
}

function residents(ctx: Ctx, dt: number): void {
  const t = town!;
  let out = 0;
  for (const m of minds.values()) if (m.state !== 'home') out++;
  const used = new Set<number>();
  for (const r of t.residents) {
    const home = siteOf(r.home);
    const model = used.has(r.look) ? null : folk[r.look];
    if (model) used.add(r.look);
    const gate = gates.get(r.home);
    if (!home || !joined(home) || gate === undefined) {
      // the house is packed away or off the road: they wait indoors, and a meal already taken is eaten there
      minds.delete(r.id);
      if (model) model.root.visible = false;
      eatAtHome(ctx, t, r, dt);
      continue;
    }
    const m = mind(ctx, r, home);
    const dining = r.meal ? siteOf(r.meal.at) : undefined;
    const table = dining && joined(dining) ? gates.get(r.meal!.at) : undefined;
    let speed = 0;
    let action: ModelAction = 'idle';
    switch (m.state) {
      case 'home': {
        if (r.meal) {
          const seat = dining && table !== undefined && out < CITY.walkers ? at(dining, RESTAURANT.seats[r.meal.seat] ?? RESTAURANT.seats[0], tmp2) : null;
          const path = seat ? way(gate, table!, [seat.x, seat.z]) : null;
          if (path) {
            m.path = path;
            m.state = 'toEat';
            out++;
            dirty = true;
          } else eatAtHome(ctx, t, r, dt);
          break;
        }
        m.wait -= dt;
        if (m.wait > 0 || out >= CITY.walkers) break;
        // a stroll: to some tile not far along the road, a look around, and back
        const reach = [...spread(roadTiles(), [gate], 12).keys()];
        const to = reach[(r.id * 31 + t.nextResident * 7 + Math.floor(performance.now() / 1000)) % reach.length];
        const [x, z] = tileCentre(to);
        const path = way(gate, to, [x + ((r.id % 3) - 1) * 0.5, z + ((r.id % 2) - 0.5) * 0.6]);
        if (!path) break;
        m.path = path;
        m.state = 'out';
        out++;
        dirty = true;
        break;
      }
      case 'come':
      case 'back':
        speed = SPEED;
        if (step(ctx, m, dt)) {
          if (m.state === 'come') {
            ctx.effects.poof(tmp.copy(m.pos).setY(m.pos.y + 1), 0xffe3a3, 8);
            if (near(ctx, m.pos, 12)) chat(line('town_hello', r));
          }
          m.state = 'home';
          m.wait = 8 + ((r.id * 5 + Math.floor(performance.now() / 700)) % 13);
          dirty = true;
        }
        break;
      case 'out':
        speed = SPEED;
        if (r.meal && table !== undefined && dining) {
          const seat = at(dining, RESTAURANT.seats[r.meal.seat] ?? RESTAURANT.seats[0], tmp2);
          const path = wayFrom(m, gate, table, [seat.x, seat.z]);
          if (path) {
            m.path = path;
            m.state = 'toEat';
            break;
          }
        }
        if (step(ctx, m, dt)) {
          m.state = 'stand';
          m.wait = 2.5 + (r.id % 3);
          m.waved = false;
        }
        break;
      case 'stand': {
        m.wait -= dt;
        // the heroes are the town's own: a wave, and now and then a word
        if (near(ctx, m.pos, 6)) {
          m.yaw = Math.atan2(ctx.player.pos.x - m.pos.x, ctx.player.pos.z - m.pos.z);
          action = 'cheer';
          if (!m.waved) {
            m.waved = true;
            if (near(ctx, m.pos, 4.5)) chat(line(r.hunger >= CITY.mealSeconds && !r.meal ? 'town_hungry' : 'town_hello', r));
          }
        }
        if (m.wait > 0 && !r.meal) break;
        const path = wayFrom(m, gate, gate, doorOf(home));
        m.path = path ?? [doorOf(home)];
        m.state = r.meal ? 'out' : 'back';
        break;
      }
      case 'toEat':
        speed = SPEED;
        if (!r.meal) m.state = 'stand';
        else if (step(ctx, m, dt)) {
          m.state = 'eat';
          // two at each table, facing it across
          m.yaw = r.meal.seat % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
        }
        break;
      case 'eat': {
        action = 'eat';
        if (!r.meal) {
          m.state = 'stand';
          m.wait = 0;
          break;
        }
        r.meal.left = Math.max(0, r.meal.left - dt);
        if (r.meal.left > 0) break;
        const o = ctx.save.city.objects[r.meal.at];
        const paid = o ? finishMeal(o, r) : 0;
        if (!o) r.meal = null;
        if (paid && dining) {
          ctx.effects.sparkle(jarOf(dining, tmp).setY(dining.centre.y + 0.9), 0xffd23a);
          if (near(ctx, m.pos, 12)) {
            sfx.play('coin', { volume: 0.5 });
            chat(line('town_yum', r));
          }
        }
        m.state = 'stand';
        m.wait = 1.2;
        m.waved = true;
        dirty = true;
        break;
      }
    }
    if (!model) continue;
    const shown = m.state !== 'home';
    model.root.visible = shown;
    if (!shown) continue;
    if (action !== m.action) {
      model.play(action);
      m.action = action;
    }
    model.root.position.copy(m.pos);
    model.root.rotation.y = m.yaw;
    model.update(dt, speed);
  }
  for (let i = 0; i < folk.length; i++) if (!used.has(i)) folk[i].root.visible = false;
}

/** A meal taken by someone who stays indoors: eaten there, paid into the same jar. */
function eatAtHome(ctx: Ctx, t: Town, r: Resident, dt: number): void {
  if (!r.meal) return;
  r.meal.left = Math.max(0, r.meal.left - dt);
  if (r.meal.left > 0) return;
  const o = ctx.save.city.objects[r.meal.at];
  if (o) finishMeal(o, r);
  else r.meal = null;
  void t;
  dirty = true;
}

/** The cooks stand behind their counters and stir while a dish is on the stove. */
function showCooks(ctx: Ctx, dt: number): void {
  const spot = (RESTAURANT as { cook?: [number, number, number] }).cook ?? [0, 0, -0.55];
  let i = 0;
  for (const s of sites) {
    if (i >= cooks.length) break;
    if (s.card.id !== 'city_restaurant' || !joined(s) || s.age < 0.6) continue;
    const model = cooks[i];
    const action: ModelAction = object(ctx, s).job ? 'stir' : 'idle';
    if (action !== cookAction[i]) {
      model.play(action);
      cookAction[i] = action;
    }
    at(s, spot, model.root.position);
    model.root.rotation.y = 0;
    model.root.visible = true;
    model.update(dt, 0);
    i++;
  }
  for (; i < cooks.length; i++) cooks[i].root.visible = false;
}

// ─── the child's hands ──────────────────────────────────────────────────────

function changed(ctx: Ctx): void {
  events.emit('coins:changed', { coins: ctx.save.coins });
  pushCarried(ctx);
  pushHud(ctx);
  dirty = true;
}

function emptyJar(ctx: Ctx, s: Standing): boolean {
  const n = collectJar(ctx.save, object(ctx, s));
  if (!n) return false;
  ctx.effects.coinBurst(jarOf(s, tmp).setY(s.centre.y + 1), Math.min(n, 12));
  sfx.play('coin');
  if (!ctx.save.said.includes('city_jar')) {
    ctx.save.said.push('city_jar');
    say('city_jar');
  }
  changed(ctx);
  return true;
}

function tapBuilding(ctx: Ctx, s: Standing): void {
  const o = object(ctx, s);
  const t = town!;
  if (o.kind === 'city_hall') return openBook(ctx);
  ctx.effects.poof(tmp.copy(s.centre).setY(s.centre.y + 2.2), 0xffe3a3, 6);
  if (!awake) return void say('city_need_hall');
  if (!roads.joined.has(o.uid)) {
    sfx.play('nope');
    return void say('city_need_road');
  }
  if (o.kind === 'city_restaurant') return openBasket(ctx, s);
  if (o.kind === 'city_house') {
    sfx.play('door');
    const someone = t.residents.find((r) => r.home === o.uid);
    return void say(someone ? line('town_home', someone) : 'first_city_house');
  }
  sfx.play('splash');
  say(o.kind === 'city_well' || roads.water.has(o.uid) ? 'city_water' : 'city_no_water');
}

function taps(ctx: Ctx): void {
  if (!ctx.input.taps.length || selectedBuilding() || plate?.isOpen) return;
  const t = town!;
  for (const r of t.residents) {
    const m = minds.get(r.id);
    if (!m || m.state === 'home' || !near(ctx, m.pos, TAP_REACH) || !tappedAt(ctx, tmp.copy(m.pos).setY(m.pos.y + 1), 0.8)) continue;
    m.waved = true;
    sfx.play('click');
    say(line(r.hunger >= CITY.mealSeconds && !r.meal ? 'town_hungry' : 'town_hello', r));
    return;
  }
  for (const s of sites) {
    if (!s.model || !near(ctx, s.centre, TAP_REACH)) continue;
    if (s.card.id === 'city_restaurant' && object(ctx, s).jar > 0 && tappedAt(ctx, jarOf(s, tmp).setY(s.centre.y + 0.6), 0.6)) return void emptyJar(ctx, s);
    if (tappedInBox(ctx, new THREE.Box3().setFromObject(s.model.root))) return tapBuilding(ctx, s);
  }
}

/** Walking up to a jar with coins in it empties it; next to a building that can grow, the «better» piece shows its price. */
function hands(ctx: Ctx): void {
  let best: { s: Standing; o: CityObject } | null = null;
  let bestD = Infinity;
  for (const s of sites) {
    if (!joined(s)) continue;
    const o = object(ctx, s);
    if (o.kind === 'city_restaurant' && o.jar > 0 && near(ctx, jarOf(s, tmp), 1.5)) emptyJar(ctx, s);
    const d = Math.hypot(ctx.player.pos.x - s.centre.x, ctx.player.pos.z - s.centre.z);
    if (canUpgrade(o) && ctx.save.coins >= upgradePrice(o) && d < Math.max(...s.card.size) / 2 + 2.2 && d < bestD) {
      best = { s, o };
      bestD = d;
    }
  }
  ctx.hud.setUpgrade(best && !selectedBuilding() ? upgradePrice(best.o) : null);
  if (ctx.input.take('prompt:upgrade') && best && upgrade(ctx.save, best.o)) {
    ctx.effects.sparkle(tmp.copy(best.s.centre).setY(best.s.centre.y + 2), 0xffd23a);
    ctx.effects.poof(tmp, 0xffd23a, 14);
    sfx.play('sticker', { pitch: 1.3 });
    say('city_upgrade');
    changed(ctx);
  }
}

// ─── the plates ─────────────────────────────────────────────────────────────

function closed(ctx: Ctx): void {
  const uid = basket;
  basket = null;
  chosen = null;
  ctx.hud.onPause?.(false);
  writeSave(ctx.save);
  dirty = true;
  if (!uid) return;
  const o = ctx.save.city.objects[uid];
  if (!o) return;
  if (gave) say('town_cook_thanks');
  else if (!dishCount(o) && !o.job && !nextDish(o.stock)) say('town_cook_need');
}

/** The restaurant's basket: the cook's pantry on top, what the party carries under it; a tap moves one across. */
function openBasket(ctx: Ctx, s: Standing): void {
  const o = object(ctx, s);
  const inv = ctx.save.inv;
  basket = o.uid;
  gave = false;
  const view = (): TownView => {
    const mine = (Object.keys(inv) as ItemId[]).filter((id) => (inv[id] ?? 0) > 0 && cookTakes(id));
    const theirs = (Object.keys(o.stock) as ItemId[]).filter((id) => (o.stock[id] ?? 0) > 0);
    const tile = (id: ItemId, from: 'in' | 'my'): TownTile => ({
      key: `${from}-${id}`,
      img: ctx.portraits.items[id],
      count: from === 'in' ? o.stock[id] : inv[id],
      tap: () => {
        const ok = from === 'my' ? transfer(inv, o.stock, id, 1, pantrySize(o)) : transfer(o.stock, inv, id, 1, 1000000);
        if (!ok) return false;
        if (from === 'my') gave = true;
        sfx.play('plop', { pitch: from === 'my' ? 1 : 1.25 });
        changed(ctx);
        return true;
      },
    });
    return { head: 'b-city_restaurant' as SpriteName, rows: [theirs.map((id) => tile(id, 'in')), mine.map((id) => tile(id, 'my'))] };
  };
  const v = view();
  ctx.hud.onPause?.(true);
  plate!.open(view);
  if (!v.rows[0].length && !v.rows[1].length) say('city_basket_empty');
  else if (!ctx.save.said.includes('city_basket')) {
    ctx.save.said.push('city_basket');
    say('city_basket');
  }
}

/** The hall's book: more buildings for coins (chosen, then the tick), and products by one tap. */
function openBook(ctx: Ctx): void {
  chosen = null;
  const view = (): TownView => {
    const coins = ctx.save.coins;
    const most = (id: BuildingId): number => (id === 'garden' ? CITY_GARDENS : (CITY_MOST[id as CityKind] ?? 1));
    const price = (id: BuildingId): number => (id === 'garden' ? CITY_GARDEN_PRICE : CITY_PRICES[id as CityKind]);
    const buildings: TownTile[] = SHOP.map((id) => {
      const off = coins < price(id) || owned(ctx, id) >= most(id);
      return {
        key: id,
        sprite: BUILDINGS[id].sprite as SpriteName,
        price: price(id),
        count: owned(ctx, id),
        off,
        chosen: chosen === id,
        tap: () => {
          if (off) {
            say(owned(ctx, id) >= most(id) ? 'city_wait' : 'city_no_coins');
            return false;
          }
          chosen = id;
          sfx.play('click');
          const about = BUILDINGS[id].firstLine;
          if (about) say(about);
          return true;
        },
      };
    });
    const products: TownTile[] = PRODUCTS.map((id) => ({
      key: id,
      img: ctx.portraits.items[id],
      price: PRODUCT_PRICES[id],
      count: ctx.save.inv[id] ?? 0,
      off: coins < PRODUCT_PRICES[id],
      tap: () => {
        if (!buyProduct(ctx.save, id)) {
          say('city_no_coins');
          return false;
        }
        sfx.play('coin', { volume: 0.6 });
        changed(ctx);
        return true;
      },
    }));
    const buy = (): boolean => {
      const id = chosen;
      if (!id || owned(ctx, id) >= most(id) || !spend(ctx.save, price(id))) return false;
      addToKit(ctx, id);
      sfx.play('sticker', { pitch: 1.2 });
      say('city_buy');
      changed(ctx);
      return true;
    };
    return {
      head: 'b-city_hall' as SpriteName,
      tabs: [
        { sprite: 'b-city_house' as SpriteName, on: bookTab === 0, tap: () => ((bookTab = 0), (chosen = null)) },
        { img: ctx.portraits.items.carrot, on: bookTab === 1, tap: () => ((bookTab = 1), (chosen = null)) },
      ],
      coins,
      rows: [bookTab === 0 ? buildings : products],
      ok: bookTab === 0 ? (chosen ? buy : null) : undefined,
    };
  };
  ctx.hud.onPause?.(true);
  plate!.open(view);
}

// ─── every frame ────────────────────────────────────────────────────────────

/** The town's first set comes once: a hall to begin with, a house, a restaurant, a well, and a little to cook. */
function starter(ctx: Ctx): void {
  const city = ctx.save.city;
  if (city.unlocked || !ctx.save.tales.done.includes('fish') || owned(ctx, 'windmill') <= 0) return;
  city.unlocked = true;
  for (const [id, n] of Object.entries(CITY_START)) addToKit(ctx, id as CityKind, n);
  for (const id of CITY_START_FOOD) ctx.save.inv[id] = (ctx.save.inv[id] ?? 0) + 4;
  // a town that begins by the new rules has nothing to be told about the old ones
  if (!ctx.save.said.includes('city_changed')) ctx.save.said.push('city_changed');
  pushCarried(ctx);
  say('city_ready');
  writeSave(ctx.save);
}

export function updateCity(ctx: Ctx, dt: number): void {
  if (!plate || !ctx.playing || !ctx.player || ctx.sleeping || ctx.napping || document.hidden) return;
  starter(ctx);
  const p = ctx.player.pos;
  const here = ctx.save.city.unlocked ? townAt(ctx.save.city, p.x, p.z, 10) : null;
  if (here !== town) enter(ctx, here);
  updateTownRoads(ctx, dt, !!town, (x, z) => kitTaken(ctx, x, z));
  if (!town) return;
  tick += dt;
  if (dirty || seenRoads !== roadsVersion()) rebuild(ctx);
  if (tick >= 1) {
    tick -= 1;
    if (awake) second(ctx);
    rebuild(ctx);
  }
  if (awake) {
    residents(ctx, dt);
    showCooks(ctx, dt);
    hands(ctx);
  } else hideFolk(ctx);
  taps(ctx);
  pushNeeds(ctx);
}

/** The hall is packed away: the town sleeps, its people indoors. */
function hideFolk(ctx: Ctx): void {
  for (const m of folk) m.root.visible = false;
  for (const m of cooks) m.root.visible = false;
  ctx.hud.setUpgrade(null);
}

/** For automated checks (tools/check/city.mjs). */
export function cityDebug(ctx: Ctx) {
  return {
    save: ctx.save.city,
    town,
    awake,
    joined: [...roads.joined],
    water: [...roads.water],
    wet: roads.wet.size,
    tiles: roadTiles().size,
    minds: [...minds].map(([id, m]) => ({ id, state: m.state, pos: m.pos.toArray() })),
    needs: needs.map((n) => n.img.split('/').pop()),
    buildings: sites.map((s) => ({ id: s.card.id, uid: s.rec.uid, pos: s.centre.toArray(), town: s.extra.town })),
    plate: plate?.isOpen ?? false,
    layTo: (x: number, z: number) => debugLayTo(ctx, x, z, (bx, bz) => kitTaken(ctx, bx, bz)),
    goto: (x: number, z: number) => ctx.player.body.pos.set(x, ctx.world.groundHeight(Math.floor(x), Math.floor(z)) + 0.1, z),
    jarAt: (uid: string) => {
      const s = siteOf(uid);
      return s ? jarOf(s).toArray() : null;
    },
    tap: (uid: string) => {
      const s = siteOf(uid);
      if (s) tapBuilding(ctx, s);
    },
    close: () => plate?.close(),
    cancel: () => ctx.input.press('kit:cancel'),
    inv: ctx.save.inv,
    step: import.meta.env.DEV
      ? (seconds: number) => {
          for (let t = 0; t < Math.min(600, seconds); t += 0.05) updateCity(ctx, 0.05);
        }
      : undefined,
  };
}
