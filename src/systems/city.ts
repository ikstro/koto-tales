/**
 * The town's life (DESIGN.md «Town»). The rules are plain data in content/city.ts and
 * content/townRoads.ts; this file shows them and lets the child touch them:
 * - what stands by a road that leads to the hall works; the rest shows a picture of what it lacks;
 * - townsfolk come by themselves into a free place of a house on the road, stroll along the road,
 *   eat at the restaurant and leave coins in its jar;
 * - the cook makes dishes from whatever the party put into the basket;
 * - a tap on a building does one thing; the hall opens the town's book, the restaurant its basket;
 * - some of the townsfolk work: a place of work is open while one of them stands in it;
 * - townsfolk wish for things (a picture over the head); a granted wish lights a stud of the hall's
 *   joy ring, a full ring raises the town's level; deeds done out in the world open new buildings;
 * - a monster by the town sends everyone indoors until it is gone; a guard on a tower shoots at it;
 * - the big town: a substation lights the road, soldiers of the barracks chase monsters (systems/
 *   townSoldiers.ts), the post office hands over the mail, the train goes to the next town, the
 *   theatre plays every evening, and a full joy ring at the top level is the town's festival.
 * Only the town the party stands in lives; nothing is spent or earned while they are away.
 */
import * as THREE from 'three';
import { Arrow, type Monster } from '../actors/entities';
import { RESTAURANT } from '../assets/city';
import { BIG1 } from '../assets/cityBig1';
import { BIG2 } from '../assets/cityBig2';
import { WORK } from '../assets/cityWork';
import { createArrow } from '../assets/props';
import { BUILDINGS, type BuildingId } from '../content/buildings';
import {
  CITY, CITY_GARDENS, CITY_GARDEN_PRICE, CITY_MOST, CITY_PRICES, CITY_START, CITY_START_FOOD, JOBS, PRODUCT_PRICES, SELL_PRICES,
  advanceJob, arrive, buyProduct, canUpgrade, cheer, collectJar, cookTakes, dishCount, finishMeal, flagOf, fountainCheers, giftReady, grantHall, guardWin, moveIn,
  houseNeed, isCity, isDecor, isDish, nextDish, newCityObject, pantrySize, reserveMeal, sell, showCheers, soldierEvery, soldierWin, soldiersOf, spend, staff, startJob,
  takeGift, takesNewcomer, townAt, trainTo, transfer, upgrade, upgradePrice, workerOf,
  type CityKind, type CityObject, type CityThing, type Job, type Resident, type Town, type Wish,
} from '../content/city';
import { HERO_STATS } from '../content/heroes';
import type { LineId } from '../content/lines';
import { PRODUCTS } from '../content/recipes';
import { DEEDS, deedCounts as countsOf, deedOf, deedStuds, finishDeeds, startDeeds, type DeedCounts } from '../content/townDeeds';
import { WISHES, WISH_BUILDINGS, addTo, bringTo, countDefeat, dropWishes, grant, nextWish, wishDone, wishDue, wishOf, type WishWorld } from '../content/townWishes';
import { roadState, route, spread, tileAt, tileCentre, touching, type RoadSite, type RoadState } from '../content/townRoads';
import type { CharacterModel, ItemId, ModelAction } from '../contracts';
import type { Ctx } from '../core/ctx';
import { events } from '../core/events';
import { TownPlate, type TownTile, type TownView } from '../ui/city';
import type { SpriteName } from '../ui/hudSprites';
import { tappedAt, tappedInBox } from '../ui/worldTap';
import { sfx } from '../voice/sfx';
import { voice } from '../voice/voice';
import { setCityCalm, setCityCare, setCitySafe } from './citySafety';
import { mailWaiting, openMailAt } from './mail';
import { debugTake, initSoldiers, soldiersDebug, tapSoldier, updateSoldiers, type SoldierEnv } from './townSoldiers';
import { hasAbility } from './progress';
import { travelTo } from './travel';
import { setMapMarker } from '../ui/map';
import { pushCarried } from './effects';
import { addToKit, kitTaken, owned, pushHud, selectedBuilding, standingWhere, type Standing } from './kit';
import { damageMonster } from './combat';
import { spawnAt } from './monsters';
import { writeSave } from './save';
import { musicNear, runWave, type Wave } from './tasks';
import { debugLayTo, dropRoads, initTownRoads, redrawRoads, roadCell, roadTiles, roadsVersion, setLamps, setWet, updateTownRoads, useRoads } from './townRoads';

const SPEED = 1.6;
/** How far a tap on a building is heard from, and how close the hero stands to make it better. */
const TAP_REACH = 16;
/** The figures of those who work, as many as there may be places of each kind. */
const CREW: Record<Job, number> = { cook: 2, keeper: 1, baker: 1, farmer: 1, guard: 2, postman: 1, doctor: 1, teacher: 1, fireman: 1, actor: 1 };
const HUD = `${import.meta.env.BASE_URL}hud/`;
/** What the hall's book shows, in its order: kinds not opened yet stand there as silhouettes with their deed. */
const SHOP: readonly BuildingId[] = ['city_house', 'city_restaurant', 'city_well', 'city_shop', 'city_tower', 'city_bakery', 'city_farm', 'city_fountain', 'garden', 'city_bench', 'city_flag'];
/** Its second page: the town's services and its pride. */
const SERVICES: readonly BuildingId[] = ['city_guard', 'city_power', 'city_barracks', 'city_post', 'city_hospital', 'city_station', 'city_school', 'city_fire', 'city_theatre', 'city_monument'];
/** Where the one who works stands, in each place's own space. */
const SPOT = { ...WORK, ...BIG1, ...BIG2 } as unknown as Record<string, { worker?: readonly [number, number, number] } | undefined>;
/** From dusk the theatre plays. */
const EVENING = 0.45;
const PARTY = [0xe0583f, 0xffd23a, 0x2f7fd6, 0x3fa142, 0xee6a82];
/** A monster this close to a building on the road, or to the road itself: the town waits indoors. */
const ALARM = { building: 7, road: 4 };
/** A guard sees this far from the tower and shoots this often (seconds). */
const GUARD = { reach: 12, every: 1.6 };
/** What plays music, for the «music» wish. */
const MUSIC: readonly BuildingId[] = ['boombox', 'bigspeaker', 'djconsole', 'jukebox', 'turntable', 'speakerwall', 'wheelspeaker'];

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
  /** At the theatre, watching the show. */
  watch?: boolean;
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
const crew = new Map<Job, CharacterModel[]>();
const crewAction = new Map<CharacterModel, ModelAction>();
/** Monsters by the town: everyone is indoors. */
let alarm = false;
/** The defence a wish asked for. */
const wave: Wave = { wave: new Set(), waveT: 0 };
let guardT = 0;
let deedT = 0;
/** The town's road is lit (a substation with power); there is something for fun; the school works. */
let lightOn = false;
let funOn = false;
let schoolOn = false;
/** Seconds left of the theatre's show (and where), and of the town's festival. */
let show = 0;
let showAt: string | null = null;
let festival = 0;
let fireworkT = 0;
/** The train: seconds until it leaves, where to, and the station it leaves from. */
let train: { left: number; to: Town; from: string } | null = null;
let trainGone: { uid: string; left: number } | null = null;
let mailT = 0;
let saluteT = 0;
const counters = new Map<string, { sig: string; root: THREE.Group }>();
/** The restaurant whose basket is open: its cook waits until the child is done. */
let basket: string | null = null;
let gave = false;
let bookTab = 0;
let chosen: BuildingId | null = null;
let needs: { at: THREE.Vector3; img: string; d: number; n?: number; lift?: number }[] = [];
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
const line = (base: 'town_hello' | 'town_arrive' | 'town_hungry' | 'town_yum' | 'town_home' | 'wish_thanks' | `wish_${Wish['kind']}`, r: Resident): LineId => `${base}_${woman(r) ? 'f' : 'm'}` as LineId;
/** A second line after the one being said (a reward's line after the cheer). */
const later = (id: LineId, ms = 2600) => setTimeout(() => voice.say(id, { priority: 6, interrupt: true }), ms);
const once = (ctx: Ctx, id: LineId): boolean => {
  if (ctx.save.said.includes(id)) return false;
  ctx.save.said.push(id);
  return true;
};

function object(ctx: Ctx, s: Standing): CityObject {
  if (!s.rec.uid || !ctx.save.city.objects[s.rec.uid]) s.rec.uid = newCityObject(ctx.save.city, s.card.id as CityThing).uid;
  return ctx.save.city.objects[s.rec.uid];
}
const doorOf = (s: Standing): [number, number] => [s.centre.x, s.rec.z + s.card.size[1] + 0.55];
const at = (s: Standing, p: readonly [number, number, number], out = new THREE.Vector3()): THREE.Vector3 => out.set(s.centre.x + p[0], s.centre.y + p[1], s.centre.z + p[2]);
/** Where the coins of a place wait: a restaurant's or a bakery's jar, a guard tower's box. */
const jarOf = (s: Standing, out = new THREE.Vector3()): THREE.Vector3 =>
  at(s, s.card.id === 'city_bakery' ? WORK.city_bakery.jar : s.card.id === 'city_guard' ? WORK.city_guard.gift : s.card.id === 'city_barracks' ? BIG1.city_barracks.gift : RESTAURANT.jar, out);
const mailOf = (s: Standing, out = new THREE.Vector3()): THREE.Vector3 => at(s, BIG1.city_post.gift, out);
/** A place of the town that stands by the road with someone at work in it. */
const works = (ctx: Ctx, kind: CityThing): Standing | undefined => sites.find((s) => s.card.id === kind && joined(s) && staffed(object(ctx, s)));
const giftOf = (s: Standing, out = new THREE.Vector3()): THREE.Vector3 => at(s, s.card.id === 'city_farm' ? WORK.city_farm.gift : WORK.city_bakery.gift, out);
const seatOf = (s: Standing, seat: number, out = new THREE.Vector3()): THREE.Vector3 => {
  const seats: readonly (readonly [number, number, number])[] = s.card.id === 'city_bakery' ? WORK.city_bakery.seats : RESTAURANT.seats;
  return at(s, seats[seat] ?? seats[0], out);
};
const hallSite = (): Standing | undefined => (town?.hall ? siteOf(town.hall) : undefined);
const staffed = (o: CityObject): boolean => !JOBS[o.kind] || (!!town && !!workerOf(town, o.uid));
const ground = (ctx: Ctx, x: number, z: number): number => ctx.world.groundHeight(Math.floor(x), Math.floor(z)) + (roadCell(Math.floor(x), Math.floor(z)) ? 0.09 : 0);
const near = (ctx: Ctx, p: THREE.Vector3, d: number): boolean => Math.hypot(p.x - ctx.player.pos.x, p.z - ctx.player.pos.z) < d;
const joined = (s: Standing): boolean => awake && !!s.rec.uid && (roads.joined.has(s.rec.uid) || isDecor(s.card.id));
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
  for (const [job, n] of Object.entries(CREW) as [Job, number][]) crew.set(job, [...Array(n)].map(() => hidden(`town_${job}`)));
  initSoldiers(ctx);
  // what the deeds count, from the day the town began
  events.on('garden:water', () => void (city.unlocked && city.counts.watered++));
  events.on('garden:harvest', () => void (city.unlocked && city.counts.harvests++));
  events.on('cook:done', () => void (city.unlocked && city.counts.cooked++));
  // a monster beaten by the party counts for a wish, wherever the party is
  events.on('monster:defeated', ({ kind }) => {
    for (const t of city.towns) if (countDefeat(t, kind)) dirty = true;
  });
  const moved = () => {
    dirty = true;
    redrawRoads();
    if (town) dropRoads(ctx, (x, z) => kitTaken(ctx, x, z));
  };
  events.on('building:placed', moved);
  events.on('building:folded', moved);
}

// ─── the town the party is in ───────────────────────────────────────────────

function hideCrew(): void {
  for (const list of crew.values()) for (const m of list) m.root.visible = false;
}

function hideAll(ctx: Ctx): void {
  for (const m of folk) m.root.visible = false;
  hideCrew();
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
  alarm = false;
  wave.wave.clear();
  wave.waveT = 0;
  lightOn = funOn = schoolOn = false;
  show = festival = 0;
  showAt = null;
  train = trainGone = null;
  hideAll(ctx);
  useRoads(ctx, t, false);
  setCityCare(null);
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
  // the road may be laid and lifted on the town's ground even while its hall sleeps in the box
  useRoads(ctx, t, true);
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
  const safe = (s: Standing): boolean => {
    const kind = s.card.id;
    if (kind === 'city_hall') return true;
    if (!joined(s)) return false;
    return kind === 'city_house' || kind === 'city_restaurant' || kind === 'city_barracks' || (kind === 'city_guard' && staffed(object(ctx, s)));
  };
  // light, fun, school, care, calm
  const power = sites.find((s) => s.card.id === 'city_power' && joined(s));
  const lit = !!power?.site?.view.on;
  if (lit && !lightOn && once(ctx, 'town_light_on')) say('town_light_on');
  lightOn = lit;
  setLamps(power ? (lit ? 'lit' : 'dark') : 'none');
  funOn = sites.some((s) => s.card.id === 'city_fountain' && joined(s) && roads.water.has(s.rec.uid!)) || !!works(ctx, 'city_theatre');
  schoolOn = !!works(ctx, 'city_school');
  setCityCare(works(ctx, 'city_hospital') ? { x: t.x, z: t.z, r: CITY.radius } : null);
  calmTowns(ctx);
  const mail = mailWaiting(ctx);
  // the other towns' halls are safe ground too, wherever the party is
  setCitySafe([...sites.filter(safe).map((s) => s.centre), ...ctx.save.city.towns.filter((o) => o !== t && o.hall).map((o) => ({ x: o.x, z: o.z }))]);
  // a house brought from another town comes with its people
  if (moveIn(ctx.save.city, t, sites.filter((s) => s.card.id === 'city_house' && s.rec.uid).map((s) => s.rec.uid!))) writeSave(ctx.save);
  for (const s of sites) {
    const o = object(ctx, s);
    const on = joined(s);
    const open = on && staffed(o);
    const atHome = t.residents.filter((r) => r.home === o.uid && (minds.get(r.id)?.state ?? 'home') === 'home').length;
    s.extra.level = o.level;
    s.extra.town = {
      joined: on,
      water: roads.water.has(o.uid),
      lit: on ? atHome : 0,
      dishes: dishCount(o),
      jar: o.jar / CITY.jar,
      cooking: !!o.job && open,
      staffed: open,
      gift: open && (giftReady(o, ctx.save.day) || ((o.kind === 'city_guard' || o.kind === 'city_barracks') && o.jar > 0) || (o.kind === 'city_post' && mail)),
      level: t.level,
      joy: t.joy,
      flag: flagOf(t),
      light: lightOn,
      show: show > 0 && showAt === o.uid,
      away: trainGone?.uid === o.uid,
      feast: festival > 0,
    };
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
    if (o.kind === 'city_hall' || isDecor(o.kind)) continue;
    const job = JOBS[o.kind];
    const coin = (from: number) => {
      if (o.jar >= from) needs.push({ at: jarOf(s).setY(s.centre.y + (o.kind === 'city_guard' ? 1.2 : 1.5)), img: `${HUD}coin.png`, d: 0 });
    };
    if (!awake) needs.push({ at: roof(s), img: `${HUD}b-city_hall.png`, d: 0 });
    else if (!roads.joined.has(o.uid)) needs.push({ at: roof(s), img: `${HUD}b-city_road.png`, d: 0 });
    else if (job && !workerOf(t, o.uid)) needs.push({ at: roof(s), img: ctx.portraits.jobs[job], d: 0 });
    else if (o.kind === 'city_restaurant') {
      coin(CITY.jarShow);
      if (!dishCount(o) && !o.job && !nextDish(o.stock)) needs.push({ at: roof(s), img: ctx.portraits.items.carrot, d: 0 });
    } else if (o.kind === 'city_bakery' || o.kind === 'city_farm') {
      if (o.kind === 'city_bakery') coin(CITY.jarShow / 2);
      if (giftReady(o, ctx.save.day)) needs.push({ at: giftOf(s).setY(s.centre.y + 1.4), img: ctx.portraits.items[o.kind === 'city_bakery' ? 'babusia_pie' : 'egg'], d: 0 });
    } else if (o.kind === 'city_guard' || o.kind === 'city_barracks') coin(CITY.guardCoins * 3);
    else if (o.kind === 'city_power') {
      if (!lightOn) needs.push({ at: roof(s), img: `${HUD}bolt.png`, d: 0 });
    } else if (o.kind === 'city_post') {
      if (mailWaiting(ctx)) needs.push({ at: mailOf(s).setY(s.centre.y + 1.6), img: `${HUD}tale-plane.png`, d: 0 });
    } else if (o.kind === 'city_fountain') {
      if (!roads.water.has(o.uid)) needs.push({ at: roof(s), img: `${HUD}b-city_well.png`, d: 0 });
    } else if (o.kind === 'city_house') {
      const need = houseNeed(t, roads.water.has(o.uid), lightOn, funOn);
      if (need) needs.push({ at: roof(s), img: `${HUD}${need === 'water' ? 'b-city_well' : need === 'light' ? 'b-city_power' : 'b-city_fountain'}.png`, d: 0 });
    }
  }
  // what the townsfolk wish for: over the asker's head, or over their door while they are indoors
  for (const w of t.wishes) {
    const r = t.residents.find((x) => x.id === w.who);
    const home = r ? siteOf(r.home) : undefined;
    if (!r || !home) continue;
    const m = minds.get(r.id);
    const out = m && m.state !== 'home';
    const [dx, dz] = doorOf(home);
    needs.push({ at: out ? m.pos : new THREE.Vector3(dx, home.centre.y, dz), img: wishPicture(ctx, w), d: -1, n: Math.ceil(w.goal - w.have), lift: out ? 2.3 : 2.9 });
  }
  // hungry people out in the street with nowhere to eat: a plate over two heads at most
  let hungry = 0;
  for (const r of t.residents) {
    const m = minds.get(r.id);
    if (hungry >= 2 || !m || m.state === 'home' || r.meal || r.hunger < CITY.mealSeconds || wishOf(t, r.id)) continue;
    hungry++;
    needs.push({ at: m.pos, img: ctx.portraits.items.borscht, d: -1, lift: 2.3 });
  }
}

/** A wish as a picture: the thing, the building, the monster; a guard tower for a defence, a note for music. */
function wishPicture(ctx: Ctx, w: Wish): string {
  if (w.kind === 'bring') return ctx.portraits.items[w.what as ItemId] ?? `${HUD}coin.png`;
  if (w.kind === 'place') return `${HUD}${BUILDINGS[w.what as BuildingId]?.sprite ?? 'b-tent'}.png`;
  if (w.kind === 'defeat') return ctx.portraits.monsters[w.what as keyof typeof ctx.portraits.monsters] ?? ctx.portraits.monsters.zombie;
  return w.kind === 'defend' ? `${HUD}b-city_guard.png` : `${HUD}note.png`;
}

/** A deed as a picture: what to do out in the world. */
function deedPicture(ctx: Ctx, kind: CityThing): string {
  if (kind === 'city_tower') return `${HUD}b-garden.png`;
  if (kind === 'city_bakery') return ctx.portraits.items.borscht;
  if (kind === 'city_farm') return ctx.portraits.items.carrot;
  if (kind === 'city_fountain') return `${HUD}note.png`;
  if (kind === 'city_power') return ctx.portraits.monsters.sirenhead;
  if (kind === 'city_hospital') return ctx.portraits.monsters.spider;
  if (kind === 'city_fire') return ctx.portraits.monsters.skeleton;
  if (kind === 'city_barracks') return `${HUD}b-city_guard.png`;
  if (kind === 'city_post' || kind === 'city_theatre') return `${HUD}tale-plane.png`;
  if (kind === 'city_station') return `${HUD}folk-elves.png`;
  if (kind === 'city_school') return `${HUD}moon.png`;
  if (kind === 'city_monument') return `${HUD}boss-face.png`;
  return ctx.portraits.monsters.zombie;
}

function pushNeeds(ctx: Ctx): void {
  const p = ctx.player.pos;
  const out: { x: number; y: number; img: string; n?: number }[] = [];
  for (const n of needs) n.d = Math.hypot(n.at.x - p.x, n.at.z - p.z);
  for (const n of [...needs].sort((a, b) => a.d - b.d)) {
    if (out.length >= 6 || n.d > 26) break;
    // a person's bubble rides over their head
    tmp.copy(n.at);
    tmp.y += n.lift ?? 0;
    tmp.project(ctx.camera);
    if (tmp.z > 1 || Math.abs(tmp.x) > 1.1 || Math.abs(tmp.y) > 1.1) continue;
    out.push({ x: (tmp.x * 0.5 + 0.5) * window.innerWidth, y: (-tmp.y * 0.5 + 0.5) * window.innerHeight, img: n.img, n: n.n });
  }
  if (!out.length && !needsShown) return;
  needsShown = out.length > 0;
  ctx.hud.setNeeds(out);
}

// ─── the economy, once a second ─────────────────────────────────────────────

function second(ctx: Ctx): void {
  const t = town!;
  // a monster by the town: everyone waits indoors, and nothing is cooked or wished for until it is gone
  const was = alarm;
  alarm = ctx.monsters.some((m) => m.alive && m.state !== 'dance' && !m.card.shy && inStreet(m.pos.x, m.pos.z));
  if (alarm !== was) dirty = true;
  if (alarm && !was && !t.wishes.some((w) => w.kind === 'defend')) chat('town_alarm');
  // who works where
  const onRoad = (r: Resident): boolean => {
    const home = siteOf(r.home);
    return !!home && joined(home);
  };
  if (staff(t, sites.filter(joined).map((s) => object(ctx, s)), onRoad)) dirty = true;
  if (dropWishes(t)) dirty = true;
  wishes(ctx);
  if (alarm) return;
  const eateries = (kind: CityThing) => sites.filter((s) => s.card.id === kind && joined(s) && staffed(object(ctx, s)));
  const restaurants = eateries('city_restaurant');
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
    // a dish at the restaurant first; otherwise a bun at the bakery
    for (const s of [...restaurants, ...eateries('city_bakery')]) {
      if (!reserveMeal(t, r, object(ctx, s))) continue;
      dirty = true;
      break;
    }
  }
  // a fountain with water cheers the town once a day
  for (const s of sites) {
    const o = object(ctx, s);
    if (o.kind !== 'city_fountain' || !joined(s) || !roads.water.has(o.uid) || !fountainCheers(o, ctx.save.day)) continue;
    ctx.effects.ring(tmp.copy(s.centre).setY(s.centre.y + 0.4), 0x3d9be9, 2.2);
    if (near(ctx, s.centre, 20)) sfx.play('splash');
    joy(ctx);
  }
  // the theatre plays once every evening, when the party is there to see it
  const stage = works(ctx, 'city_theatre');
  if (stage && show <= 0 && festival <= 0 && ctx.clock.daylight < EVENING && near(ctx, stage.centre, 18) && showCheers(object(ctx, stage), ctx.save.day)) startShow(ctx, stage);
  // the post office has something for the party
  if (mailWaiting(ctx) && works(ctx, 'city_post')) chat('town_post_mail');
  // a new wish
  if (wishDue(t, 1)) {
    // those who work wish too (their picture is over their door): in a small town everyone may have a job
    const w = nextWish(t, wishWorld(ctx), onRoad);
    if (w) {
      dirty = true;
      sfx.play('sticker', { pitch: 1.5, volume: 0.6 });
      if (once(ctx, 'wish_first')) say('wish_first');
    } else t.wishIn = 10;
  }
  // someone new for a house with a free place
  const free = sites.find((s) => s.card.id === 'city_house' && joined(s) && takesNewcomer(t, object(ctx, s), roads.water.has(s.rec.uid!), lightOn, funOn));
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

/** In the town's street: by a building on the road, or by the road itself. */
function inStreet(x: number, z: number): boolean {
  if (sites.some((s) => joined(s) && Math.hypot(x - s.centre.x, z - s.centre.z) < ALARM.building)) return true;
  for (const key of roadTiles()) {
    const [tx, tz] = tileCentre(key);
    if (Math.abs(x - tx) < ALARM.road && Math.abs(z - tz) < ALARM.road) return true;
  }
  return false;
}

// ─── wishes, the joy ring, deeds ────────────────────────────────────────────

/** What a wish may ask for right now. */
function wishWorld(ctx: Ctx): WishWorld {
  const t = town!;
  const inTown = (id: string) => standingWhere((c) => c.id === id).some((s) => Math.hypot(s.centre.x - t.x, s.centre.z - t.z) <= CITY.radius);
  return {
    met: Object.keys(ctx.save.defeated).filter((k) => (ctx.save.defeated[k as keyof typeof ctx.save.defeated] ?? 0) > 0),
    spare: WISH_BUILDINGS.filter((id) => (ctx.save.kit[id as BuildingId] ?? 0) > 0 && !inTown(id)),
    music: MUSIC.some((id) => owned(ctx, id) > 0),
  };
}

/** Once a second: the wishes that count by themselves, and thanks for the ones that are done. */
function wishes(ctx: Ctx): void {
  const t = town!;
  const hall = hallSite();
  for (const w of [...t.wishes]) {
    if (w.kind === 'place' && standingWhere((c) => c.id === w.what).some((s) => Math.hypot(s.centre.x - t.x, s.centre.z - t.z) <= CITY.radius)) addTo(w, w.goal);
    if (w.kind === 'music' && hall && musicNear(hall.centre, WISHES.musicReach)) {
      addTo(w, 1);
      dirty = true;
    }
    if (w.kind !== 'bring' && wishDone(w)) fulfil(ctx, w);
  }
}

/** The defence a wish asked for: monsters come at the town from its edge until all of them are beaten. */
function defence(ctx: Ctx, dt: number): void {
  const w = town!.wishes.find((x) => x.kind === 'defend');
  const hall = hallSite();
  if (!w || !hall || wishDone(w)) return;
  const beaten = runWave(ctx, wave, hall.centre, w.goal - w.have, { from: WISHES.waveFrom, near: CITY.radius, atOnce: WISHES.waveAtOnce, line: 'wish_wave' }, dt);
  if (!beaten) return;
  addTo(w, beaten);
  dirty = true;
  if (wishDone(w)) {
    // a town defended: one of the deeds counts it
    ctx.save.city.counts.waves++;
    fulfil(ctx, w);
    later('wish_wave_done', 5200);
  }
}

/** The asker's thanks: coins, now and then a product, and a stud of the joy ring. */
function fulfil(ctx: Ctx, w: Wish): void {
  const t = town!;
  const r = t.residents.find((x) => x.id === w.who);
  const got = grant(ctx.save, t, w, schoolOn ? CITY.schoolCoins : 0);
  if (!got) return;
  const m = r ? minds.get(r.id) : undefined;
  const home = r ? siteOf(r.home) : undefined;
  if (m && m.state !== 'home') tmp2.copy(m.pos);
  else if (home) tmp2.set(doorOf(home)[0], home.centre.y, doorOf(home)[1]);
  else tmp2.copy(ctx.player.pos);
  ctx.effects.coinBurst(tmp.copy(tmp2).setY(tmp2.y + 1.4), got.coins);
  ctx.effects.poof(tmp, 0xffd23a, 12);
  sfx.play('coin');
  if (m) m.waved = false;
  if (r) say(line('wish_thanks', r));
  joy(ctx);
  changed(ctx);
  writeSave(ctx.save);
}

/** One more stud on the hall; a full ring raises the town. */
function joy(ctx: Ctx): void {
  const t = town!;
  const hall = hallSite();
  const res = cheer(ctx.save, t);
  dirty = true;
  if (hall) ctx.effects.sparkle(tmp.copy(hall.centre).setY(hall.centre.y + 3), 0xffd23a);
  sfx.play('sticker', { pitch: 1.4 });
  if (res === 'stud') {
    if (once(ctx, 'town_joy')) later('town_joy');
    return;
  }
  // the ring is full
  const at = hall?.centre ?? ctx.player.pos;
  ctx.effects.ring(at, 0xffd23a, 3.2);
  ctx.effects.poof(tmp.copy(at).setY(at.y + 2.4), 0xffd23a, 26);
  ctx.player.model.play('cheer');
  setTimeout(() => sfx.play('sticker', { pitch: 1.1 }), 300);
  if (res === 'level') {
    later(`town_level_${t.level}` as LineId);
    newHall(ctx, 8200);
  } else {
    // the top level: the full ring is the town's festival
    events.emit('coins:changed', { coins: ctx.save.coins });
    festival = CITY.festival;
    fireworkT = 0;
    later('town_festival', 1200);
    later('town_ring', 6400);
  }
}

/** The theatre's show: the curtain opens, a few of the townsfolk come to watch; at the end the town cheers. */
function startShow(ctx: Ctx, stage: Standing): void {
  const t = town!;
  show = CITY.show;
  showAt = stage.rec.uid ?? null;
  dirty = true;
  sfx.play('news', { volume: 0.5 });
  say('town_show');
  const gate = stage.rec.uid ? gates.get(stage.rec.uid) : undefined;
  if (gate === undefined) return;
  let seat = 0;
  for (const r of t.residents) {
    const m = minds.get(r.id);
    const from = gates.get(r.home);
    if (seat >= BIG2.city_theatre.seats.length || !m || m.state !== 'home' || r.meal || from === undefined || alarm) continue;
    const spot = at(stage, BIG2.city_theatre.seats[seat], tmp2);
    const path = way(from, gate, [spot.x, spot.z]);
    if (!path) continue;
    m.path = path;
    m.state = 'out';
    m.watch = true;
    seat++;
  }
}

/** Every frame: the show, the festival's fireworks, the train's whistle and its leaving. */
function bigTown(ctx: Ctx, dt: number): void {
  mailT -= dt;
  saluteT -= dt;
  if (show > 0) {
    show -= dt;
    if (show <= 0) {
      const stage = showAt ? siteOf(showAt) : undefined;
      showAt = null;
      dirty = true;
      if (stage) ctx.effects.poof(tmp.copy(stage.centre).setY(stage.centre.y + 2), 0xee6a82, 16);
      joy(ctx);
    }
  }
  if (festival > 0) {
    festival -= dt;
    fireworkT -= dt;
    const hall = hallSite();
    if (fireworkT <= 0 && hall) {
      fireworkT = 0.55;
      const i = Math.floor(festival * 7) % PARTY.length;
      ctx.effects.firework(tmp.set(hall.centre.x + ((i * 37) % 9) - 4, hall.centre.y + 1, hall.centre.z + ((i * 53) % 7) - 4), PARTY[i], 4 + (i % 3));
      if (near(ctx, hall.centre, 30)) sfx.play('sticker', { pitch: 0.9 + (i % 4) * 0.12, volume: 0.35 });
    }
    if (festival <= 0) dirty = true;
  }
  if (trainGone && (trainGone.left -= dt) <= 0) {
    trainGone = null;
    dirty = true;
  }
  if (train && (train.left -= dt) <= 0) {
    const to = train.to;
    trainGone = { uid: train.from, left: 5 };
    train = null;
    dirty = true;
    // to the other town's station if it has one, to its hall's door otherwise
    const there = standingWhere((c) => c.id === 'city_station').find((s) => Math.hypot(s.centre.x - to.x, s.centre.z - to.z) <= CITY.radius);
    const hall = standingWhere((c) => c.id === 'city_hall').find((s) => s.rec.uid === to.hall);
    const spot = there ? at(there, BIG2.city_station.board, new THREE.Vector3()) : hall ? new THREE.Vector3(doorOf(hall)[0], hall.centre.y, doorOf(hall)[1]) : null;
    if (spot) void travelTo(ctx, spot.setY(ctx.world.groundHeight(Math.floor(spot.x), Math.floor(spot.z)) + 0.1), 0);
  }
}

/** The train to the next town. */
function board(ctx: Ctx, s: Standing): void {
  if (train) return;
  const halls = standingWhere((c) => c.id === 'city_hall');
  const to = trainTo(ctx.save.city, town!, (o) => halls.some((h) => h.rec.uid === o.hall));
  if (!to) {
    sfx.play('nope');
    return void say('town_train_none');
  }
  sfx.play('toot');
  say('town_train');
  train = { left: 1.8, to, from: s.rec.uid! };
}

/** Towns whose fire station has someone at work: the fire wind keeps off their whole ground, wherever the party is. */
function calmTowns(ctx: Ctx): void {
  const city = ctx.save.city;
  setCityCalm(city.towns.filter((t) => t.hall && t.residents.some((r) => r.job && city.objects[r.job]?.kind === 'city_fire')).map((t) => ({ x: t.x, z: t.z, r: CITY.radius })));
}

/** What the soldiers of this town's barracks need to know (null: no barracks by the road). */
function soldierEnv(ctx: Ctx): SoldierEnv | null {
  const t = town!;
  const s = sites.find((x) => x.card.id === 'city_barracks' && joined(x));
  const gate = s?.rec.uid ? gates.get(s.rec.uid) : undefined;
  if (!s || gate === undefined) return null;
  const o = object(ctx, s);
  const posts = BIG1.city_barracks.posts.map((p) => at(s, p, new THREE.Vector3()));
  return {
    town: t.id,
    x: t.x,
    z: t.z,
    reach: CITY.radius,
    posts,
    count: soldiersOf(o),
    every: soldierEvery(o),
    win: () => {
      if (!soldierWin(o)) return;
      ctx.effects.sparkle(jarOf(s, tmp).setY(s.centre.y + 0.8), 0xffd23a);
      dirty = true;
    },
    inStreet,
    ours: (m) => wave.wave.has(m),
    stroll: (i) => {
      const reach = [...spread(roadTiles(), [gate], 18).keys()];
      if (reach.length < 3) return null;
      const to = reach[(i * 17 + Math.floor(performance.now() / 1300)) % reach.length];
      const out = way(gate, to, tileCentre(to));
      const back = way(to, gate, [posts[i % posts.length].x, posts[i % posts.length].z]);
      return out && back ? [...out, ...back] : null;
    },
    home: (from, i) => {
      const here = tileAt(from.x, from.z);
      const post: [number, number] = [posts[i % posts.length].x, posts[i % posts.length].z];
      return (roads.live.has(here) ? way(here, gate, post) : null) ?? [post];
    },
    ground: (x, z) => ground(ctx, x, z),
  };
}

/** A town has grown enough for one more town: a hall into the box. */
function newHall(ctx: Ctx, after = 0): void {
  if (!grantHall(ctx.save.city)) return;
  addToKit(ctx, 'city_hall');
  writeSave(ctx.save);
  setTimeout(() => {
    ctx.hud.kitBump();
    sfx.play('sticker');
    say('town_new_hall');
  }, after);
}

/** Every town whose hall stands is a mark on the map in its colour; a tap on it carries the party to the hall's door. */
function marks(ctx: Ctx): void {
  const halls = standingWhere((c) => c.id === 'city_hall');
  for (const t of ctx.save.city.towns) {
    const hall = t.hall ? halls.find((s) => s.rec.uid === t.hall) : undefined;
    const id = `town:${t.id}`;
    if (!hall) {
      if (marked.delete(id)) setMapMarker(id, null);
      continue;
    }
    const key = `${t.x},${t.z}`;
    if (marked.get(id) === key) continue;
    marked.set(id, key);
    setMapMarker(id, { pos: { x: t.x, z: t.z }, icon: `map-town-${flagOf(t)}`, pointer: false, onTap: () => jumpTo(ctx, t) });
  }
}
const marked = new Map<string, string>();

function jumpTo(ctx: Ctx, t: Town): void {
  const hall = t.hall ? standingWhere((c) => c.id === 'city_hall').find((s) => s.rec.uid === t.hall) : undefined;
  if (!hall) return;
  if (!hasAbility(ctx, 'portal')) return void voice.say('portal_soon', { priority: 7, interrupt: true });
  const [x, z] = doorOf(hall);
  void travelTo(ctx, new THREE.Vector3(x, hall.centre.y, z), 0);
}

/** Deeds: counted wherever the party is; one done opens its building in the hall's book and puts the first into the box. */
function deeds(ctx: Ctx): void {
  const city = ctx.save.city;
  if (!city.towns.length) return;
  const counts = deedCounts(ctx);
  startDeeds(city, counts);
  const done = finishDeeds(city, counts);
  if (!done.length) return;
  for (const kind of done) addToKit(ctx, kind);
  ctx.hud.kitBump();
  sfx.play('sticker');
  ctx.effects.ring(ctx.player.pos, 0xffd23a, 2.4);
  ctx.effects.poof(tmp.copy(ctx.player.pos).setY(ctx.player.pos.y + 1.2), 0xffd23a, 22);
  ctx.player.model.play('cheer');
  say('deed_done');
  const about = BUILDINGS[done[0]].firstLine;
  if (about) later(about, 3200);
  pushHud(ctx);
  writeSave(ctx.save);
}
const deedCounts = (ctx: Ctx): DeedCounts => countsOf(ctx.save);

// ─── the guard ──────────────────────────────────────────────────────────────

/** A guard on a tower shoots at the nearest monster. Its wins put coins into the tower's box and count for nothing else. */
function guards(ctx: Ctx, dt: number): void {
  guardT += dt;
  if (guardT < GUARD.every) return;
  guardT = 0;
  for (const s of sites) {
    if (s.card.id !== 'city_guard' || !joined(s)) continue;
    const o = object(ctx, s);
    if (!staffed(o)) continue;
    const from = at(s, WORK.city_guard.worker, new THREE.Vector3());
    from.y += 1.1;
    let target: Monster | null = null;
    let best = GUARD.reach;
    for (const m of ctx.monsters) {
      if (!m.alive || m.state === 'dance' || m.card.shy) continue;
      const d = Math.hypot(m.pos.x - from.x, m.pos.z - from.z);
      if (d < best) {
        best = d;
        target = m;
      }
    }
    if (!target) continue;
    const obj = createArrow(ctx.skin);
    obj.position.copy(from);
    ctx.scene.add(obj);
    const a = new Arrow(obj, from);
    // a monster of the town's own defence is everyone's; any other is nobody's win
    a.nobodys = !wave.wave.has(target);
    a.by = ctx.player;
    a.damage = HERO_STATS.arrowDamage;
    a.vel.set(target.pos.x - from.x, target.pos.y + target.body.height * 0.5 - from.y, target.pos.z - from.z).normalize().multiplyScalar(HERO_STATS.arrowSpeed);
    a.onHit = (hit) => {
      if (hit.alive || !a.nobodys || !guardWin(o)) return;
      ctx.effects.sparkle(jarOf(s, tmp).setY(s.centre.y + 0.8), 0xffd23a);
      dirty = true;
    };
    ctx.arrows.push(a);
    guardYaw.set(o.uid, Math.atan2(target.pos.x - from.x, target.pos.z - from.z));
    if (near(ctx, s.centre, 18)) sfx.play('arrow', { volume: 0.4 });
  }
}
const guardYaw = new Map<string, number>();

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
    const gate = gates.get(r.home);
    if (!home || !joined(home) || gate === undefined || r.job) {
      // the house is packed away or off the road, or they are at work: a meal already taken is eaten where they are
      minds.delete(r.id);
      eatAtHome(ctx, t, r, dt);
      continue;
    }
    const m = mind(ctx, r, home);
    const dining = r.meal ? siteOf(r.meal.at) : undefined;
    const table = dining && joined(dining) ? gates.get(r.meal!.at) : undefined;
    let speed = 0;
    let action: ModelAction = 'idle';
    // a monster by the town: whoever is out hurries home
    if (alarm && (m.state === 'out' || m.state === 'stand' || m.state === 'toEat')) {
      m.path = wayFrom(m, gate, gate, doorOf(home)) ?? [doorOf(home)];
      m.state = 'back';
    }
    switch (m.state) {
      case 'home': {
        if (alarm) {
          eatAtHome(ctx, t, r, dt);
          break;
        }
        if (r.meal) {
          const seat = dining && table !== undefined && out < CITY.walkers ? seatOf(dining, r.meal.seat, tmp2) : null;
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
        speed = alarm ? SPEED * 1.8 : SPEED;
        if (step(ctx, m, alarm ? dt * 1.8 : dt)) {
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
          const seat = seatOf(dining, r.meal.seat, tmp2);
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
        if (m.watch) {
          // at the theatre: facing the stage until the show is over
          if (show > 0) {
            m.yaw = Math.PI;
            action = 'cheer';
            break;
          }
          m.watch = false;
          m.wait = 0;
        }
        if (festival > 0) action = 'dance';
        m.wait -= dt;
        // the heroes are the town's own: a wave, and now and then a word
        if (near(ctx, m.pos, 6)) {
          m.yaw = Math.atan2(ctx.player.pos.x - m.pos.x, ctx.player.pos.z - m.pos.z);
          action = 'cheer';
          if (festival > 0) action = 'dance';
          if (!m.waved) {
            m.waved = true;
            const wish = wishOf(t, r.id);
            if (near(ctx, m.pos, 4.5)) chat(line(wish ? `wish_${wish.kind}` : r.hunger >= CITY.mealSeconds && !r.meal ? 'town_hungry' : 'town_hello', r));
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
          // two at each table, facing it across; at the bakery, facing its window
          m.yaw = dining?.card.id === 'city_bakery' ? Math.PI : r.meal.seat % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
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
    // two with the same look are never out at once: the second waits to be seen
    const shown = m.state !== 'home' && !used.has(r.look);
    if (!shown) continue;
    used.add(r.look);
    const model = folk[r.look];
    model.root.visible = true;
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

/** Those who work stand in their places: the cook stirs while a dish is on the stove, the guard turns to what he shoots at. */
function showCrew(ctx: Ctx, dt: number): void {
  const t = town!;
  const n = new Map<Job, number>();
  for (const s of sites) {
    const job = JOBS[s.card.id as CityThing];
    if (!job || !joined(s) || s.age < 0.6 || !s.rec.uid || !workerOf(t, s.rec.uid)) continue;
    const i = n.get(job) ?? 0;
    const model = crew.get(job)?.[i];
    if (!model) continue;
    n.set(job, i + 1);
    const o = object(ctx, s);
    const action: ModelAction = job === 'cook' && o.job && !alarm ? 'stir' : job === 'actor' && show > 0 ? 'dance' : 'idle';
    if (action !== crewAction.get(model)) {
      model.play(action);
      crewAction.set(model, action);
    }
    at(s, job === 'cook' ? RESTAURANT.cook : job === 'actor' && show <= 0 ? BIG2.city_theatre.wait : (SPOT[s.card.id]?.worker ?? [0, 0, 0]), model.root.position);
    model.root.rotation.y = job === 'guard' ? (guardYaw.get(o.uid) ?? 0) : 0;
    model.root.visible = true;
    model.update(dt, 0);
  }
  for (const [job, list] of crew) for (let i = n.get(job) ?? 0; i < list.length; i++) list[i].root.visible = false;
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
  const first: LineId = s.card.id === 'city_guard' ? 'town_guard_box' : s.card.id === 'city_barracks' ? 'town_barracks_box' : 'city_jar';
  if (once(ctx, first)) say(first);
  changed(ctx);
  return true;
}

/** The post office hands over the oldest thing that waits at home. */
function takeMail(ctx: Ctx, s: Standing): boolean {
  if (mailT > 0 || !mailWaiting(ctx) || !openMailAt(ctx, mailOf(s, new THREE.Vector3()))) return false;
  mailT = 3;
  dirty = true;
  return true;
}

/** The bakery's pie or the farm's basket goes to the party. */
function takeGiftNow(ctx: Ctx, s: Standing): boolean {
  const o = object(ctx, s);
  if (!staffed(o) || !takeGift(ctx.save, o, ctx.save.day)) return false;
  ctx.effects.poof(giftOf(s, tmp).setY(s.centre.y + 0.9), 0xffe3a3, 12);
  ctx.effects.sparkle(tmp, 0xffd23a);
  sfx.play('pickup', { pitch: 1.1 });
  const first: LineId = o.kind === 'city_bakery' ? 'town_bakery_gift' : 'town_farm_gift';
  if (once(ctx, first)) say(first);
  else chat(o.kind === 'city_bakery' ? 'town_baker' : 'town_farmer');
  changed(ctx);
  writeSave(ctx.save);
  return true;
}

/** A tap on someone with a wish, or on their house: they say it; what they asked to be brought is handed over at once. */
function askWish(ctx: Ctx, r: Resident, w: Wish): void {
  const took = bringTo(w, ctx.save.inv);
  if (took) {
    sfx.play('plop');
    pushCarried(ctx);
    dirty = true;
  }
  if (wishDone(w)) return fulfil(ctx, w);
  sfx.play('click');
  say(line(`wish_${w.kind}`, r));
}

function tapBuilding(ctx: Ctx, s: Standing): void {
  const o = object(ctx, s);
  const t = town!;
  if (o.kind === 'city_hall') return openBook(ctx);
  ctx.effects.poof(tmp.copy(s.centre).setY(s.centre.y + 2.2), 0xffe3a3, 6);
  if (!awake) return void say('city_need_hall');
  if (o.kind === 'city_monument') {
    if (saluteT > 0) return;
    saluteT = 6;
    PARTY.slice(0, 3).forEach((c, i) => setTimeout(() => ctx.effects.firework(new THREE.Vector3(s.centre.x + i - 1, s.centre.y + 2.6, s.centre.z), c, 3 + i * 0.5), i * 320));
    sfx.play('sticker', { pitch: 1.2 });
    return void say('town_monument');
  }
  if (isDecor(o.kind)) return void sfx.play('click');
  if (!roads.joined.has(o.uid)) {
    sfx.play('nope');
    return void say('city_need_road');
  }
  if (!staffed(o)) {
    sfx.play('nope');
    return void say('town_need_worker');
  }
  if (o.kind === 'city_restaurant') return openBasket(ctx, s);
  if (o.kind === 'city_shop') return openShop(ctx);
  if (o.kind === 'city_house') {
    sfx.play('door');
    const asker = t.residents.find((r) => r.home === o.uid && wishOf(t, r.id));
    if (asker) return askWish(ctx, asker, wishOf(t, asker.id)!);
    const need = houseNeed(t, roads.water.has(o.uid), lightOn, funOn);
    if (need) return void say(need === 'water' ? 'town_need_water' : need === 'light' ? 'town_need_light' : 'town_need_fun');
    const someone = t.residents.find((r) => r.home === o.uid);
    return void say(someone ? line('town_home', someone) : 'first_city_house');
  }
  if (o.kind === 'city_bakery' || o.kind === 'city_farm') {
    if (takeGiftNow(ctx, s) || (o.kind === 'city_bakery' && emptyJar(ctx, s))) return;
    sfx.play('click');
    return void say(o.kind === 'city_bakery' ? 'town_baker' : 'town_farmer');
  }
  if (o.kind === 'city_guard') {
    if (emptyJar(ctx, s)) return;
    sfx.play('click');
    return void say('town_guard');
  }
  if (o.kind === 'city_barracks') {
    if (emptyJar(ctx, s)) return;
    sfx.play('click');
    return void say('first_city_barracks');
  }
  if (o.kind === 'city_power') {
    sfx.play(lightOn ? 'click' : 'nope');
    return void say(lightOn ? 'town_power_on' : 'town_power_off');
  }
  if (o.kind === 'city_post') {
    if (takeMail(ctx, s)) return;
    sfx.play('click');
    return void say('town_postman');
  }
  if (o.kind === 'city_station') return board(ctx, s);
  if (o.kind === 'city_theatre') {
    if (show <= 0 && ctx.clock.daylight < EVENING && showCheers(o, ctx.save.day)) return startShow(ctx, s);
    sfx.play('click');
    return void say('town_actor');
  }
  if (o.kind === 'city_hospital' || o.kind === 'city_school' || o.kind === 'city_fire') {
    sfx.play('click');
    return void say(o.kind === 'city_hospital' ? 'town_doctor' : o.kind === 'city_school' ? 'town_teacher' : 'town_fireman');
  }
  sfx.play('splash');
  if (o.kind === 'city_fountain') return void say(roads.water.has(o.uid) ? 'town_fountain' : 'town_fountain_dry');
  say(o.kind === 'city_well' || roads.water.has(o.uid) ? 'city_water' : 'city_no_water');
}

function taps(ctx: Ctx): void {
  if (!ctx.input.taps.length || selectedBuilding() || plate?.isOpen) return;
  const t = town!;
  if (tapSoldier(ctx, t.id)) return;
  for (const r of t.residents) {
    const m = minds.get(r.id);
    if (!m || m.state === 'home' || !near(ctx, m.pos, TAP_REACH) || !tappedAt(ctx, tmp.copy(m.pos).setY(m.pos.y + 1), 0.8)) continue;
    m.waved = true;
    const wish = wishOf(t, r.id);
    if (wish) return askWish(ctx, r, wish);
    sfx.play('click');
    say(line(r.hunger >= CITY.mealSeconds && !r.meal ? 'town_hungry' : 'town_hello', r));
    return;
  }
  for (const s of sites) {
    if (!s.model || !near(ctx, s.centre, TAP_REACH)) continue;
    if ((s.card.id === 'city_restaurant' || s.card.id === 'city_bakery') && object(ctx, s).jar > 0 && tappedAt(ctx, jarOf(s, tmp).setY(s.centre.y + 0.6), 0.6)) return void emptyJar(ctx, s);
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
    if (o.jar > 0 && near(ctx, jarOf(s, tmp), 1.5)) emptyJar(ctx, s);
    if (giftReady(o, ctx.save.day) && near(ctx, giftOf(s, tmp), 1.7)) takeGiftNow(ctx, s);
    if (o.kind === 'city_post' && staffed(o) && near(ctx, mailOf(s, tmp), 1.6)) takeMail(ctx, s);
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

/** How many of a kind this town has: standing here, and waiting in the box (each town has its own count; garden beds are counted everywhere). */
const hereOwned = (ctx: Ctx, id: BuildingId): number =>
  isCity(id) ? (ctx.save.kit[id] ?? 0) + sites.filter((s) => s.card.id === id).length : owned(ctx, id);

/** The shop's shelf: products for coins on top, and under them what the party carries that the shop buys; a tap is one. */
function openShop(ctx: Ctx): void {
  const view = (): TownView => {
    const coins = ctx.save.coins;
    const inv = ctx.save.inv;
    const shelf: TownTile[] = PRODUCTS.map((id) => ({
      key: `buy-${id}`,
      img: ctx.portraits.items[id],
      price: PRODUCT_PRICES[id],
      count: inv[id] ?? 0,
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
    const mine: TownTile[] = (Object.keys(SELL_PRICES) as ItemId[])
      .filter((id) => (inv[id] ?? 0) > 0)
      .map((id) => ({
        key: `sell-${id}`,
        img: ctx.portraits.items[id],
        price: SELL_PRICES[id],
        count: inv[id],
        tap: () => {
          if (!sell(ctx.save, id)) return false;
          sfx.play('coin');
          changed(ctx);
          return true;
        },
      }));
    return { head: 'b-city_shop' as SpriteName, coins, rows: [shelf, mine] };
  };
  ctx.hud.onPause?.(true);
  plate!.open(view);
  if (once(ctx, 'town_shop')) say('town_shop');
  else if (!view().rows[1].length) chat('town_shop_empty');
  else chat('town_keeper');
}

/**
 * The hall's book. Buildings: the kinds the hall sells, each with its price (chosen, then the tick);
 * a kind not opened yet is a dark silhouette with its deed's picture on a ring of studs, and a tap
 * says the deed. Townsfolk: everyone who lives here, with what they wish for or where they work.
 */
function openBook(ctx: Ctx): void {
  chosen = null;
  const view = (): TownView => {
    const t = town!;
    const coins = ctx.save.coins;
    const city = ctx.save.city;
    const counts = deedCounts(ctx);
    const most = (id: BuildingId): number => (id === 'garden' ? CITY_GARDENS : (CITY_MOST[id as CityKind] ?? 1));
    const price = (id: BuildingId): number => (id === 'garden' ? CITY_GARDEN_PRICE : CITY_PRICES[id as CityKind]);
    const has = (id: BuildingId): number => hereOwned(ctx, id);
    const isOpen = (id: BuildingId): boolean => id === 'garden' || city.open.includes(id as CityThing);
    const page = (list: readonly BuildingId[]): TownTile[] => list.filter((id) => isOpen(id) || city.deeds[id as CityThing] !== undefined).map((id) => {
      const deed = isOpen(id) ? undefined : deedOf(id);
      if (deed) {
        return {
          key: id,
          sprite: BUILDINGS[id].sprite as SpriteName,
          locked: { img: deedPicture(ctx, deed.kind), studs: deedStuds(city, deed, counts) },
          tap: () => {
            sfx.play('click');
            say(`deed_${id}` as LineId);
            return true;
          },
        };
      }
      const off = coins < price(id) || has(id) >= most(id);
      return {
        key: id,
        sprite: BUILDINGS[id].sprite as SpriteName,
        price: price(id),
        count: has(id),
        off,
        chosen: chosen === id,
        tap: () => {
          if (off) {
            say(has(id) >= most(id) ? 'city_wait' : 'city_no_coins');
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
    const people: TownTile[] = t.residents.map((r) => {
      const wish = wishOf(t, r.id);
      const work = r.job ? city.objects[r.job] : undefined;
      const job = work ? JOBS[work.kind] : undefined;
      return {
        key: `r-${r.id}`,
        img: job ? ctx.portraits.jobs[job] : ctx.portraits.town[r.look],
        badge: wish ? wishPicture(ctx, wish) : undefined,
        tap: () => {
          sfx.play('click');
          say(wish ? line(`wish_${wish.kind}`, r) : line('town_hello', r));
          return true;
        },
      };
    });
    const services = page(SERVICES);
    const buy = (): boolean => {
      const id = chosen;
      if (!id || has(id) >= most(id) || !spend(ctx.save, price(id))) return false;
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
        ...(services.length ? [{ sprite: 'b-city_guard' as SpriteName, on: bookTab === 1, tap: () => ((bookTab = 1), (chosen = null)) }] : []),
        { img: ctx.portraits.town[1], on: bookTab === 2, tap: () => ((bookTab = 2), (chosen = null)) },
      ],
      coins,
      rows: [bookTab === 0 ? page(SHOP) : bookTab === 1 && services.length ? services : people],
      ok: bookTab === 2 || (bookTab === 1 && !services.length) ? undefined : chosen ? buy : null,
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
  city.halls = 1;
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
  deedT += dt;
  if (deedT >= 1) {
    deedT = 0;
    if (ctx.save.city.unlocked && !plate.isOpen) {
      deeds(ctx);
      newHall(ctx);
      marks(ctx);
    }
  }
  const p = ctx.player.pos;
  const here = ctx.save.city.unlocked ? townAt(ctx.save.city, p.x, p.z, 10) : null;
  if (here !== town) enter(ctx, here);
  updateTownRoads(ctx, dt, !!town, (x, z) => kitTaken(ctx, x, z));
  updateSoldiers(ctx, dt, town && awake ? soldierEnv(ctx) : null, town?.id ?? null);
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
    showCrew(ctx, dt);
    defence(ctx, dt);
    guards(ctx, dt);
    bigTown(ctx, dt);
    hands(ctx);
  } else hideFolk(ctx);
  taps(ctx);
  pushNeeds(ctx);
}

/** The hall is packed away: the town sleeps, its people indoors. */
function hideFolk(ctx: Ctx): void {
  for (const m of folk) m.root.visible = false;
  hideCrew();
  ctx.hud.setUpgrade(null);
}

/** For automated checks (tools/check/city.mjs). */
let probe: Monster | null = null;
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
    alarm,
    big: { lightOn, funOn, schoolOn, show, festival, train: !!train, soldiers: soldiersDebug() },
    towns: ctx.save.city.towns.map((t) => ({ id: t.id, hall: t.hall, x: t.x, z: t.z, level: t.level, people: t.residents.length })),
    jump: (id: number) => {
      const t = ctx.save.city.towns.find((x) => x.id === id);
      if (t) jumpTo(ctx, t);
    },
    wishes: town?.wishes ?? [],
    deeds: DEEDS.map((d) => ({ kind: d.kind, studs: deedStuds(ctx.save.city, d, deedCounts(ctx)), open: ctx.save.city.open.includes(d.kind) })),
    /** A wish of this kind right now (for checks): the next in turn is skipped. */
    wish: () => (town ? nextWish(town, wishWorld(ctx), () => true) : null),
    grantAll: () => {
      for (const w of [...(town?.wishes ?? [])]) {
        addTo(w, w.goal);
        fulfil(ctx, w);
      }
    },
    buildings: sites.map((s) => ({ id: s.card.id, uid: s.rec.uid, pos: s.centre.toArray(), town: s.extra.town })),
    plate: plate?.isOpen ?? false,
    layTo: (x: number, z: number) => debugLayTo(ctx, x, z, (bx, bz) => kitTaken(ctx, bx, bz)),
    /** For checks: no monster left in the world (nobody's win), so the town is not waiting indoors. */
    calm: () => {
      for (const m of [...ctx.monsters]) if (m.alive) damageMonster(ctx, m, 9999, tmp.set(0, 0, 1), null);
    },
    ground: (x: number, z: number) => ctx.world.groundHeight(Math.floor(x), Math.floor(z)),
    goto: (x: number, z: number) => ctx.player.body.pos.set(x, ctx.world.groundHeight(Math.floor(x), Math.floor(z)) + 0.1, z),
    jarAt: (uid: string) => {
      const s = siteOf(uid);
      return s ? jarOf(s).toArray() : null;
    },
    tap: (uid: string) => {
      const s = siteOf(uid);
      if (s) tapBuilding(ctx, s);
    },
    /** For checks: the time of day, a monster at a spot, the soldier nearest a spot comes along (or goes back). */
    time: (t: number) => void (ctx.clock.t = t),
    monster: (kind: string, x: number, z: number) => void (probe = spawnAt(ctx, kind as Parameters<typeof spawnAt>[1], x, z)),
    /** Whether that monster is still about. */
    monsterLeft: () => !!probe?.alive,
    /** For checks: a guest's gift of coins waits in the postbox; how many things wait there. */
    mail: (coins: number) => void ctx.save.home.post.box.unshift({ kind: 'gift', from: 'elf', coins, day: ctx.save.day }),
    mailbox: () => ctx.save.home.post.box.length,
    /** For checks: a soldier comes along with the party, or the one who walks with it goes back. */
    soldier: () => (town ? debugTake(ctx, town.id) : false),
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
