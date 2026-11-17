/**
 * The town's work places (DESIGN.md «Town»), toys from the same box as the hall and the houses
 * (city.ts): the shop, a market stall under a mustard-and-cream striped awning with a counter of
 * apple and carrot crates and green shelves of jars, sacks and bottles behind it; the bakery, a
 * half-timbered cream house with a brown roof, a brick oven with a chimney on its left and a serving
 * hatch with a counter where a cherry pie waits; the farm, a red barn with a hayloft, hay bales and a
 * hen house behind a fenced patch of carrot rows, two white hens and a wicker basket by the gate;
 * the fountain, a round stone basin with two bowls whose teal water jets, spills and ripples; and
 * the guard tower, a slim wooden watchtower with a ladder, a teal roof, a coral pennant, a lantern
 * and a coin box at its foot. Origin at the floor centre of the footprint, front towards +Z, static
 * pieces merged by the Kit, a part only per moving piece; glow materials only, no lights.
 *
 * `BuildingTick.town` (read through `townOf`, so the kit sprite and the preview look alive): not
 * `joined`, everything sleeps; `staffed` opens the place (shutters up, lamps and the oven lit, the
 * barn doors open, smoke); `gift` shows the pie, the full basket and the coins in the box; the
 * fountain runs while `joined && water`. `WORK` says where the people and the gifts stand.
 */
import * as THREE from 'three';
import type { Skin } from '../contracts';
import type { BuildingModel } from './buildings';
import { Kit, type Paint, type PartBuilder } from './parts/kit';
import { CHARCOAL, CORAL, CORAL_DARK, CREAM, INK, MINT, MUSTARD, STEEL, STEEL_DARK, TEAL, WARM, WOOD, WOOD_DARK, markShadows, octagon, ownGlow, setGlow } from './buildingParts';
import {
  BLUE, CORAL_LIGHT, GREEN, GREEN_DARK, GREEN_LIGHT, MUSTARD_DARK, PINK, PLATE, STONE, STONE_DARK, STONE_LIGHT, TEAL_DARK, WALL,
  chimneySmoke, coinJar, cobbles, discZ, doorZ, flowerBox, gableX, glass, glassPart, roofAlongX, townOf, windowX, windowZ, type Glass,
} from './city';

const PLANK = '#a8743d';
const SOIL = '#7a5236';
const SOIL_DARK = '#5e3f29';
const PATH = '#c9a46a';
const APPLES = ['#e8463a', '#d23c30', '#e8463a', '#7cc443'];
const CARROT = '#f08a24';
const HAY = '#f2c75c';
const HAY_DARK = '#d9a83a';
const CRUST = '#d9a35b';
const CRUST_DARK = '#a8743d';
const CRUMB = '#f6dcae';
const CHERRY = '#b8312a';
const EGG = '#fff4dc';
const HEN = '#fbf6ec';
const HEN_WING = '#ebe0cc';
const WICKER = '#c58a4a';
const WICKER_DARK = '#9a6533';
const SACK = '#f1e4c6';
const MILK = '#fdfaf2';
const LOG_END = '#e8cf94';
const AQUA = '#4fc8bf';
const AQUA_LIGHT = '#c4f6f0';
const FIRE_OFF = new THREE.Color('#3b2414');

type P3 = readonly [number, number, number];

/** Where the people and the gifts stand, in each model's own space (origin at the footprint's floor centre, front +Z). */
export const WORK = {
  /** The shopkeeper, behind the counter in front of the shelves. */
  city_shop: { worker: [0, 0.06, -0.25] },
  /** The baker in the serving hatch; the pie on its counter; the coin jar's foot by the door; two eaters before the hatch. */
  city_bakery: {
    worker: [0.2, 0.1, 0.0],
    gift: [0.2, 0.86, 0.45],
    jar: [1.3, 0.04, 0.62],
    seats: [[-0.25, 0.04, 0.95], [0.65, 0.04, 0.95]],
  },
  /** The farmer on the path between the carrot rows; the basket by the gate. */
  city_farm: { worker: [0.3, 0.03, 0.42], gift: [0.48, 0.03, 1.17] },
  /** The guard at the front of the platform; the coin box at the tower's foot. */
  city_guard: { worker: [0, 2.5, 0.4], gift: [-0.32, 0, 0.8] },
} as const satisfies Record<string, { worker: P3; gift?: P3; jar?: P3; seats?: readonly P3[] }>;

// ─── shared bits ────────────────────────────────────────────────────────────

/** A warm glow of its own (an oven's fire, a lantern), as a `Glass`: off it is dark, on it shines, stronger at night. */
function glowing(skin: Skin, hex: string, base = 0.45, off = FIRE_OFF): Glass {
  const mat = ownGlow(skin, hex);
  const on = new THREE.Color(hex);
  let last = '';
  return {
    mat,
    set(lit, night) {
      const key = lit ? 'on' + Math.round(night * 10) : 'off';
      if (key === last) return;
      last = key;
      if (lit) setGlow(mat, on, base + (1 - base) * night);
      else setGlow(mat, off, 0);
    },
  };
}

interface Shutter {
  update(dt: number, open: boolean): void;
}

/**
 * A roll-down shutter over a `w`-wide opening in the plane z: its roll box (static, in `p`) at `y`
 * and teal-and-mint slats that come down `h` when the place is closed and roll up when it opens.
 */
function rollShutter(kit: Kit, p: PartBuilder, root: THREE.Object3D, x: number, y: number, z: number, w: number, h: number): Shutter {
  p.box([w + 0.1, 0.13, 0.14], [x, y + 0.045, z + 0.02], TEAL_DARK);
  p.box([w + 0.12, 0.03, 0.15], [x, y + 0.11, z + 0.02], MUSTARD);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  root.add(g);
  const s = kit.part('shutter', g);
  const n = Math.max(3, Math.round(h / 0.13));
  for (let i = 0; i < n; i++) s.box([w, h / n - 0.014, 0.03], [0, -(i + 0.5) * (h / n), 0], i % 2 ? MINT : TEAL);
  s.box([w + 0.02, 0.05, 0.05], [0, -h + 0.025, 0.01], TEAL_DARK);
  s.box([0.16, 0.035, 0.04], [0, -h + 0.07, 0.03], MUSTARD);
  s.done();
  let shown = -1;
  return {
    update(dt, open) {
      const want = open ? 0 : 1;
      shown = shown < 0 ? want : shown + (want - shown) * Math.min(1, dt * 2.5);
      g.visible = shown > 0.02;
      g.scale.y = Math.max(0.02, shown);
    },
  };
}

/** A wooden crate standing on `y0` at (x, z), heaped with apples or carrots. */
function crate(p: PartBuilder, x: number, y0: number, z: number, w: number, d: number, h: number, fill: 'apple' | 'carrot', seed = 0): void {
  p.box([w, h, d], [x, y0 + h / 2, z], WOOD);
  for (const f of [0.3, 0.72]) p.box([w + 0.02, h * 0.18, d + 0.02], [x, y0 + h * f, z], WOOD_DARK);
  for (const s of [-1, 1]) p.box([0.05, h + 0.02, d + 0.03], [x + s * (w / 2 - 0.02), y0 + h / 2 + 0.01, z], PLANK);
  const top = y0 + h;
  if (fill === 'apple') {
    const nx = Math.max(1, Math.floor((w - 0.06) / 0.12));
    const nz = Math.max(1, Math.floor((d - 0.04) / 0.12));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const k = i * 3 + j * 5 + seed;
        const ax = x - ((nx - 1) * 0.12) / 2 + i * 0.12;
        const az = z - ((nz - 1) * 0.12) / 2 + j * 0.12;
        const ay = top + 0.035 + ((i + j) % 2) * 0.025;
        p.box([0.11, 0.1, 0.11], [ax, ay, az], APPLES[k % APPLES.length]);
        if (k % 3 === 0) p.box([0.02, 0.04, 0.02], [ax, ay + 0.065, az], WOOD_DARK);
        if (k % 4 === 1) p.box([0.05, 0.02, 0.03], [ax + 0.03, ay + 0.06, az], GREEN_LIGHT, [0, 0, 0.4]);
      }
    }
  } else {
    const nz = Math.max(1, Math.floor((d - 0.02) / 0.075));
    for (let j = 0; j < nz; j++) {
      const az = z - ((nz - 1) * 0.075) / 2 + j * 0.075;
      const flip = (j + seed) % 2 ? 1 : -1;
      const len = w * 0.62;
      const ay = top + 0.035 + (j % 2) * 0.03;
      const ax = x + flip * 0.04;
      p.box([len, 0.065, 0.065], [ax, ay, az], CARROT);
      p.box([0.05, 0.045, 0.045], [ax - flip * (len / 2 + 0.02), ay, az], CARROT);
      p.box([0.1, 0.05, 0.06], [ax + flip * (len / 2 + 0.05), ay + 0.01, az], j % 2 ? GREEN : GREEN_LIGHT, [0, 0, flip * 0.35]);
    }
  }
}

/** A sign board on two posts facing +Z: teal with mustard trims and a cream disc to print a picture on. */
function signBoard(p: PartBuilder, x: number, y: number, z: number, postFoot: number, w = 1.25, h = 0.56): void {
  for (const sx of [-1, 1]) p.box([0.06, y - h / 2 - postFoot + 0.04, 0.06], [x + sx * w * 0.36, (y - h / 2 + postFoot) / 2, z], CHARCOAL);
  p.box([w, h, 0.08], [x, y, z], TEAL);
  for (const s of [-1, 1]) p.box([w + 0.1, 0.06, 0.1], [x, y + s * (h / 2 + 0.01), z], MUSTARD);
  discZ(p, h * 0.92, 0.03, [x, y, z + 0.05], CREAM);
}

/** A run of picket fence from (x0, z0) to (x1, z1): cream pickets and two wooden rails. */
function fence(p: PartBuilder, x0: number, z0: number, x1: number, z1: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 0.3));
  const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const z = z0 + ((z1 - z0) * i) / n;
    p.box([0.07, 0.4, 0.07], [x, 0.2, z], CREAM);
    p.box([0.04, 0.04, 0.04], [x, 0.42, z], CREAM, [0, Math.PI / 4, Math.PI / 4]);
  }
  for (const y of [0.14, 0.3]) {
    p.box(along ? [len + 0.04, 0.05, 0.04] : [0.04, 0.05, len + 0.04], [(x0 + x1) / 2, y, (z0 + z1) / 2], WOOD);
  }
}

// ─── the shop ───────────────────────────────────────────────────────────────

const SHOP_FLOOR = 0.06;
const SHELF_Z = -0.79;
const SHELF_TOP = 2.15;
const SHOP_COUNTER_Y = 0.9;
const SHOP_COUNTER_Z = 0.28;

/** A basket with an apple and a carrot in it, the shop's sign (10 × 7). */
const BASKET_PIC = ['...WWWW...', '..W.ag.W..', '.WaaaccgW.', 'RRRRRRRRRR', '.LlLlLlLl.', '.lLlLlLlL.', '..LlLlLl..'];
const BASKET_PAL: Record<string, Paint> = { W: WOOD_DARK, R: WOOD_DARK, L: WICKER, l: WICKER_DARK, a: '#e8463a', c: CARROT, g: GREEN };

/**
 * The shop: a plank floor under a green shelf unit (a cupboard with cream drawers, shelves of flour
 * sacks, coloured jars, milk bottles, a cheese and loaves), a mustard-and-cream striped awning high
 * over it with a scalloped edge and a hanging lamp, a teal sign with a basket of fruit on top. In
 * front a green counter with cream panels and a wooden top, crates of apples and carrots and a
 * little scale on it, two more crates on the ground. Closed, a teal roller shutter covers the shelves.
 */
export function createCityShop(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_shop';
  const kit = new Kit('city_shop', skin);
  const p = kit.part('shop', root);
  for (let i = 0; i < 5; i++) p.box([2.96, SHOP_FLOOR, 0.39], [0, SHOP_FLOOR / 2, -0.78 + i * 0.39], i % 2 ? PLANK : WOOD);
  // the shelf unit: back panel, sides, top, the cupboard with drawers, two shelves
  const midY = (SHELF_TOP + SHOP_FLOOR) / 2;
  const tall = SHELF_TOP - SHOP_FLOOR;
  p.box([2.9, tall, 0.06], [0, midY, -0.95], GREEN_DARK);
  for (const sx of [-1, 1]) p.box([0.1, tall, 0.42], [sx * 1.42, midY, SHELF_Z], GREEN);
  p.box([2.98, 0.1, 0.46], [0, SHELF_TOP + 0.05, SHELF_Z], GREEN);
  p.box([2.74, 0.44, 0.38], [0, SHOP_FLOOR + 0.22, SHELF_Z], GREEN);
  p.box([2.76, 0.05, 0.4], [0, SHOP_FLOOR + 0.465, SHELF_Z], CREAM);
  for (const sx of [-1, 0, 1]) {
    p.box([0.8, 0.28, 0.03], [sx * 0.9, SHOP_FLOOR + 0.22, SHELF_Z + 0.2], CREAM);
    p.box([0.12, 0.05, 0.03], [sx * 0.9, SHOP_FLOOR + 0.27, SHELF_Z + 0.225], MUSTARD);
  }
  for (const y of [1.06, 1.6]) p.box([2.74, 0.05, 0.38], [0, y, SHELF_Z], CREAM);
  // the lowest shelf: flour sacks and a box of potatoes
  const s0 = SHOP_FLOOR + 0.49;
  for (const x of [-1.05, -0.72]) {
    p.box([0.26, 0.3, 0.2], [x, s0 + 0.15, SHELF_Z - 0.02], SACK);
    p.box([0.16, 0.06, 0.14], [x, s0 + 0.33, SHELF_Z - 0.02], SACK);
    p.box([0.17, 0.03, 0.15], [x, s0 + 0.29, SHELF_Z - 0.02], MUSTARD_DARK);
    p.box([0.12, 0.1, 0.02], [x, s0 + 0.14, SHELF_Z + 0.085], CRUST);
  }
  p.box([0.5, 0.14, 0.26], [0.8, s0 + 0.07, SHELF_Z], WOOD);
  for (let i = 0; i < 4; i++) p.box([0.1, 0.08, 0.1], [0.62 + i * 0.12, s0 + 0.17, SHELF_Z + (i % 2 ? 0.04 : -0.04)], PATH);
  p.box([0.22, 0.2, 0.18], [0.0, s0 + 0.1, SHELF_Z], PINK);
  p.box([0.22, 0.04, 0.18], [0.0, s0 + 0.15, SHELF_Z + 0.005], CREAM);
  // the middle shelf: a row of jars with cream lids
  [PINK, MUSTARD, CORAL, MINT, GREEN, BLUE, CORAL_LIGHT, MUSTARD].forEach((c, i) => {
    const x = -1.12 + i * 0.32;
    p.box([0.15, 0.18, 0.13], [x, 1.085 + 0.09, SHELF_Z], c);
    p.box([0.16, 0.045, 0.14], [x, 1.085 + 0.2, SHELF_Z], CREAM);
    p.box([0.1, 0.06, 0.02], [x, 1.085 + 0.08, SHELF_Z + 0.07], CREAM);
  });
  // the top shelf: milk bottles, a cheese, loaves
  const s2 = 1.625;
  for (const x of [-1.15, -0.98, -0.81]) {
    p.box([0.12, 0.22, 0.12], [x, s2 + 0.11, SHELF_Z], MILK);
    p.box([0.08, 0.06, 0.08], [x, s2 + 0.25, SHELF_Z], MILK);
    p.box([0.09, 0.03, 0.09], [x, s2 + 0.29, SHELF_Z], BLUE);
  }
  p.box([0.32, 0.14, 0.26], [-0.35, s2 + 0.07, SHELF_Z], MUSTARD);
  p.box([0.12, 0.141, 0.12], [-0.25, s2 + 0.07, SHELF_Z + 0.07], WARM);
  for (const [x, l] of [[0.3, 0.32], [0.72, 0.3], [1.08, 0.24]] as const) {
    p.box([l, 0.12, 0.17], [x, s2 + 0.06, SHELF_Z], CRUST);
    p.box([l - 0.06, 0.05, 0.12], [x, s2 + 0.14, SHELF_Z], CRUST_DARK);
    for (const dx of [-0.07, 0.07]) p.box([0.03, 0.02, 0.14], [x + dx, s2 + 0.17, SHELF_Z], CRUMB, [0, 0.5, 0]);
  }
  // the striped awning high over the shelves, with a scalloped edge
  const AW = 9;
  const slope = 0.4;
  const L = 0.5;
  const AY = SHELF_TOP + 0.1;
  for (let i = 0; i < AW; i++) {
    const x = -1.49 + (i + 0.5) * (2.98 / AW);
    const c = i % 2 ? CREAM : MUSTARD;
    p.box([2.98 / AW, 0.05, L], [x, AY - (Math.sin(slope) * L) / 2, -0.6 + (Math.cos(slope) * L) / 2], c, [slope, 0, 0]);
    p.box([2.98 / AW - 0.04, 0.1, 0.04], [x, AY - Math.sin(slope) * L - 0.05, -0.6 + Math.cos(slope) * L], c);
  }
  // the sign on top: a basket of fruit
  const SY = 2.72;
  signBoard(p, 0, SY, -0.85, AY);
  p.pixels(BASKET_PIC, BASKET_PAL, [-0.225, SY + 0.1575, -0.785], 0.045, 0.03);
  // the counter: green body, cream panels, a wooden top; crates and a scale on it
  const cBody = SHOP_COUNTER_Y - 0.07 - SHOP_FLOOR;
  p.box([2.5, cBody, 0.44], [0, SHOP_FLOOR + cBody / 2, SHOP_COUNTER_Z], GREEN);
  for (const x of [-0.82, 0, 0.82]) p.box([0.7, 0.5, 0.03], [x, SHOP_FLOOR + 0.4, SHOP_COUNTER_Z + 0.225], CREAM);
  p.box([2.62, 0.07, 0.54], [0, SHOP_COUNTER_Y - 0.035, SHOP_COUNTER_Z + 0.02], WOOD);
  p.box([2.64, 0.03, 0.04], [0, SHOP_COUNTER_Y - 0.08, SHOP_COUNTER_Z + 0.28], WOOD_DARK);
  crate(p, -0.78, SHOP_COUNTER_Y, SHOP_COUNTER_Z + 0.02, 0.62, 0.4, 0.15, 'apple', 0);
  crate(p, 0.78, SHOP_COUNTER_Y, SHOP_COUNTER_Z + 0.02, 0.62, 0.4, 0.15, 'carrot', 0);
  p.box([0.22, 0.06, 0.16], [0, SHOP_COUNTER_Y + 0.03, SHOP_COUNTER_Z + 0.04], MUSTARD);
  p.box([0.04, 0.14, 0.04], [0, SHOP_COUNTER_Y + 0.13, SHOP_COUNTER_Z + 0.04], MUSTARD_DARK);
  octagon(p, 0.26, 0.03, SHOP_COUNTER_Y + 0.2, STEEL, 0, SHOP_COUNTER_Z + 0.04);
  p.box([0.1, 0.09, 0.1], [0, SHOP_COUNTER_Y + 0.275, SHOP_COUNTER_Z + 0.04], '#7cc443');
  // two crates on the ground in front
  crate(p, -1.02, 0, 0.75, 0.6, 0.38, 0.24, 'apple', 2);
  crate(p, 1.02, 0, 0.75, 0.6, 0.38, 0.24, 'carrot', 1);
  // the lamp under the awning: a cord and a mustard shade (its bulb glows)
  p.box([0.02, 0.24, 0.02], [0.88, 2.04, -0.42], CHARCOAL);
  p.box([0.2, 0.06, 0.2], [0.88, 1.92, -0.42], MUSTARD);
  p.box([0.12, 0.05, 0.12], [0.88, 1.97, -0.42], MUSTARD_DARK);
  const shutter = rollShutter(kit, p, root, 0, SHELF_TOP - 0.02, -0.575, 2.74, SHELF_TOP - 0.02 - 0.5);
  p.done();
  const bulb = glass(skin);
  glassPart(kit, 'bulb', root, bulb, (g) => g.box([0.11, 0.1, 0.11], [0.88, 1.85, -0.42], { c: '#ffe08a', glow: true }));

  markShadows(root);
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const open = town.joined && !!town.staffed;
      shutter.update(dt, open);
      bulb.set(open, k.night);
    },
  };
}

// ─── the bakery ─────────────────────────────────────────────────────────────

const BK_FLOOR = 0.1;
const BK_FZ = 0.25;
const BK_TOP = 2.1;
const HATCH_X = 0.2;
const HATCH_W = 1.1;
const HATCH_TOP = 1.95;
const RECESS_Z = -0.4;
const OVEN_X = -1.15;

/** A loaf with scores, the bakery's sign (11 × 5). */
const LOAF_PIC = ['...LLLLL...', '.LLsLLsLLL.', 'LLsLLsLLsLL', 'LLLLLLLLLLL', '.DDDDDDDDD.'];
const LOAF_PAL: Record<string, Paint> = { L: CRUST, s: CRUMB, D: CRUST_DARK };

/**
 * The bakery: a half-timbered cream house with a brown tiled roof (a teal sign with a loaf on it)
 * and a serving hatch in the front: inside it the warm lit back wall with shelves of loaves, buns
 * and a pretzel, a teal counter with a cream top where a cherry pie on a plate waits; a roller
 * shutter closes it. On the left a coral brick oven with a stepped dome, a glowing mouth and a
 * brick chimney that smokes while it bakes; a log pile beside it. A small lit window with a flower
 * box, a coral door, the coin jar on its stand by the door, a cobbled front where people eat.
 */
export function createCityBakery(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_bakery';
  const kit = new Kit('city_bakery', skin);
  const p = kit.part('bakery', root);
  const g = kit.part('bakeryGlass', root);
  const f = kit.part('ovenFire', root);
  // the plinth, the cobbled front
  p.box([2.96, BK_FLOOR, 1.76], [0, BK_FLOOR / 2, -0.6], STONE);
  cobbles(p, -1.48, 1.48, 0.3, 1.48, 0, 0.3, 0.04, 9);
  // the house: a back block and two front blocks round the hatch, a lintel over it
  const wallH = BK_TOP - BK_FLOOR;
  const wallY = BK_FLOOR + wallH / 2;
  const frontD = BK_FZ - RECESS_Z;
  const frontZ = (BK_FZ + RECESS_Z) / 2;
  const hx0 = HATCH_X - HATCH_W / 2;
  const hx1 = HATCH_X + HATCH_W / 2;
  p.box([2.3, wallH, 1.05], [0.3, wallY, -0.925], WALL);
  p.box([hx0 + 0.85, wallH, frontD], [(hx0 - 0.85) / 2, wallY, frontZ], WALL);
  p.box([1.45 - hx1, wallH, frontD], [(1.45 + hx1) / 2, wallY, frontZ], WALL);
  p.box([HATCH_W, BK_TOP - HATCH_TOP, frontD], [HATCH_X, (BK_TOP + HATCH_TOP) / 2, frontZ], WALL);
  // the timber frame: corner posts, posts by the hatch, a beam under the eave, a brace
  for (const x of [-0.79, 1.39]) p.box([0.12, wallH, 0.12], [x, wallY, BK_FZ - 0.03], WOOD_DARK);
  for (const x of [hx0 - 0.04, hx1 + 0.04]) p.box([0.08, HATCH_TOP - BK_FLOOR, 0.08], [x, (HATCH_TOP + BK_FLOOR) / 2, BK_FZ + 0.01], WOOD_DARK);
  p.box([2.3, 0.1, 0.08], [0.3, HATCH_TOP + 0.03, BK_FZ + 0.01], WOOD_DARK);
  p.box([2.36, 0.1, 1.76], [0.3, BK_TOP, -0.6], WOOD_DARK);
  p.beam([-0.73, 0.2, BK_FZ + 0.02], [-0.4, 0.62, BK_FZ + 0.02], 0.07, WOOD_DARK, 0.05);
  // the end window and its pane
  windowX(p, g, 1.45, 1.15, -0.9, 0.5, 0.5, TEAL, 1);
  // a small window with a flower box on the left front block
  windowZ(p, g, -0.6, 1.35, BK_FZ, 0.24, 0.34, TEAL);
  flowerBox(p, -0.6, 1.05, BK_FZ + 0.09, 0.46);
  // the door
  doorZ(p, 1.08, BK_FZ, 0.36, 1.0, BK_FLOOR, CORAL, CORAL_LIGHT, WOOD_DARK);
  // inside the hatch: the lit back wall, shelves of bread
  g.box([HATCH_W - 0.04, 0.85, 0.03], [HATCH_X, 1.42, RECESS_Z + 0.015], { c: '#ffe08a', glow: true });
  for (const y of [1.25, 1.6]) p.box([HATCH_W - 0.04, 0.04, 0.1], [HATCH_X, y, RECESS_Z + 0.05], WOOD);
  for (const [x, y, kind] of [[-0.18, 1.27, 0], [0.12, 1.27, 1], [0.42, 1.27, 0], [0.6, 1.27, 2], [-0.12, 1.62, 2], [0.2, 1.62, 1], [0.5, 1.62, 2]] as const) {
    if (kind === 0) {
      p.box([0.22, 0.1, 0.09], [x, y + 0.05, RECESS_Z + 0.06], CRUST);
      p.box([0.16, 0.04, 0.07], [x, y + 0.11, RECESS_Z + 0.06], CRUST_DARK);
    } else if (kind === 1) {
      for (const dx of [-0.06, 0.06]) p.box([0.1, 0.09, 0.09], [x + dx, y + 0.045, RECESS_Z + 0.06], dx < 0 ? CRUST : CRUMB);
    } else {
      p.box([0.15, 0.03, 0.03], [x, y + 0.1, RECESS_Z + 0.07], CRUST_DARK);
      for (const s of [-1, 1]) p.box([0.03, 0.12, 0.03], [x + s * 0.06, y + 0.07, RECESS_Z + 0.07], CRUST_DARK, [0, 0, s * 0.35]);
    }
  }
  // the serving counter in the hatch
  p.box([HATCH_W, 0.72, 0.42], [HATCH_X, BK_FLOOR + 0.36, 0.4], TEAL);
  for (const s of [-1, 1]) p.box([0.45, 0.46, 0.03], [HATCH_X + s * 0.26, BK_FLOOR + 0.36, 0.615], CREAM);
  p.box([1.2, 0.06, 0.48], [HATCH_X, 0.83, 0.41], CREAM);
  p.box([1.22, 0.03, 0.04], [HATCH_X, 0.785, 0.64], TEAL_DARK);
  const shutter = rollShutter(kit, p, root, HATCH_X, HATCH_TOP - 0.02, BK_FZ + 0.02, HATCH_W, HATCH_TOP - 0.02 - 0.9);
  // the brown roof, the gables, the sign with a loaf
  roofAlongX(p, 0.95, 0.7, BK_TOP + 0.05, -0.6, 2.42, [WOOD, PLANK], 4, 0.3);
  p.box([2.5, 0.12, 0.2], [0.3, BK_TOP + 0.82, -0.6], WOOD_DARK);
  for (const sx of [-1, 1]) gableX(p, 0.88, 0.66, BK_TOP + 0.05, 0.3 + sx * 1.12, 0.1, WALL, 6, -0.6);
  const SY = 3.0;
  signBoard(p, 0.3, SY, -0.25, BK_TOP + 0.5, 1.2, 0.54);
  p.pixels(LOAF_PIC, LOAF_PAL, [0.3 - 0.2475, SY + 0.1125, -0.185], 0.045, 0.03);
  // the brick oven on the left: a mortar body, bricks on its face, a stepped dome, its mouth
  const OZ0 = -1.4;
  const OZ1 = 0.32;
  p.box([0.6, 1.2, OZ1 - OZ0], [OVEN_X, BK_FLOOR + 0.6, (OZ0 + OZ1) / 2], CORAL_DARK);
  const bricks = [CORAL, CORAL_LIGHT, '#cf5038'];
  for (let c = 0; c < 6; c++) {
    const y = BK_FLOOR + 0.1 + c * 0.2;
    const split = c % 2 ? [0.3, 0.3] : [0.15, 0.3, 0.15];
    let x = OVEN_X - 0.3;
    split.forEach((w, i) => {
      p.box([w - 0.025, 0.175, 0.03], [x + w / 2, y, OZ1 + 0.015], bricks[(c + i) % 3]);
      x += w;
    });
  }
  p.box([0.5, 0.12, 1.0], [OVEN_X, BK_FLOOR + 1.26, -0.35], CORAL);
  p.box([0.36, 0.12, 0.7], [OVEN_X, BK_FLOOR + 1.38, -0.3], CORAL_LIGHT);
  p.box([0.2, 0.1, 0.4], [OVEN_X, BK_FLOOR + 1.49, -0.3], CORAL);
  p.box([0.4, 0.34, 0.03], [OVEN_X, 0.6, OZ1 + 0.03], INK);
  p.box([0.26, 0.07, 0.03], [OVEN_X, 0.8, OZ1 + 0.03], INK);
  p.box([0.54, 0.06, 0.16], [OVEN_X, 0.4, OZ1 + 0.07], STONE_LIGHT);
  p.box([0.46, 0.06, 0.05], [OVEN_X, 0.855, OZ1 + 0.04], STONE_LIGHT);
  f.box([0.3, 0.2, 0.02], [OVEN_X, 0.54, OZ1 + 0.048], { c: '#ff9a3c', glow: true });
  f.box([0.18, 0.08, 0.02], [OVEN_X, 0.67, OZ1 + 0.048], { c: '#ff9a3c', glow: true });
  // the chimney out of the oven's back
  p.box([0.26, 1.75, 0.26], [OVEN_X, BK_FLOOR + 1.2 + 0.875, -0.9], CORAL);
  for (const y of [1.85, 2.4]) p.box([0.28, 0.05, 0.28], [OVEN_X, y, -0.9], CORAL_DARK);
  p.box([0.34, 0.08, 0.34], [OVEN_X, BK_FLOOR + 2.99, -0.9], CHARCOAL);
  // a pile of logs before the oven
  for (const [x, y] of [[-1.34, 0.11], [-1.18, 0.11], [-1.26, 0.24]] as const) {
    p.box([0.13, 0.13, 0.34], [x, y, 0.62], WOOD);
    p.box([0.1, 0.1, 0.01], [x, y, 0.795], LOG_END);
  }
  const jar = coinJar(kit, p, root, WORK.city_bakery.jar);
  p.done();
  const panes = glass(skin);
  for (const m of g.done()) m.material = panes.mat;
  const fire = glowing(skin, '#ff9a3c', 0.6);
  for (const m of f.done()) m.material = fire.mat;

  // the cherry pie on its plate, on the counter (the gift)
  const pie = new THREE.Group();
  pie.position.set(...WORK.city_bakery.gift);
  root.add(pie);
  const q = kit.part('pie', pie);
  octagon(q, 0.36, 0.02, 0, PLATE);
  octagon(q, 0.3, 0.06, 0.02, CRUST);
  octagon(q, 0.24, 0.015, 0.075, CHERRY);
  for (const d of [-0.06, 0.06]) {
    q.box([0.25, 0.02, 0.035], [0, 0.09, d], CRUST);
    q.box([0.035, 0.02, 0.25], [d, 0.092, 0], CRUST);
  }
  q.done();

  const smoke = chimneySmoke(skin, root, [OVEN_X, BK_FLOOR + 3.08, -0.9]);
  markShadows(root);
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const open = town.joined && !!town.staffed;
      shutter.update(dt, open);
      panes.set(open, k.night);
      fire.set(open, k.night);
      pie.visible = !!town.gift;
      jar.update(dt, town.jar);
      // no smoke in the sprite, the preview or the ghost: a still puff reads as a lump
      smoke.update(dt, !!k.town && open, !town.joined || !k.town);
    },
  };
}

// ─── the farm ───────────────────────────────────────────────────────────────

const BARN_X = -1.2;
const BARN_Z = -0.92;
const BARN_W = 1.5;
const BARN_D = 1.05;
const BARN_WALL = 1.12;
const BARN_FRONT = BARN_Z + BARN_D / 2;
const GATE_X = 0.3;
const FENCE_Z = 1.42;
const ROWS_Z = [0.06, 0.48, 0.9];

/** One barn door leaf (coral boards, a cream frame and an X brace showing on both sides), built out from its hinge towards `dir` (±1 in x). */
function barnLeaf(kit: Kit, parent: THREE.Object3D, name: string, dir: number): void {
  const w = 0.32;
  const h = 0.84;
  const l = kit.part(name, parent);
  l.box([w, h, 0.04], [(dir * w) / 2, h / 2, 0.025], CORAL);
  for (const y of [0.03, h - 0.03]) l.box([w, 0.06, 0.06], [(dir * w) / 2, y, 0.025], CREAM);
  for (const x of [0.03, w - 0.03]) l.box([0.06, h, 0.06], [dir * x, h / 2, 0.025], CREAM);
  l.beam([dir * 0.05, 0.06, 0.025], [dir * (w - 0.05), h - 0.06, 0.025], 0.05, CREAM, 0.055);
  l.beam([dir * 0.05, h - 0.06, 0.025], [dir * (w - 0.05), 0.06, 0.025], 0.05, CREAM, 0.055);
  l.done();
}

/** A white hen on the ground at (x, z), facing `yaw`: her group pitches forward to peck. */
function hen(kit: Kit, root: THREE.Object3D, name: string, x: number, z: number, yaw: number): THREE.Group {
  const turn = new THREE.Group();
  turn.position.set(x, 0, z);
  turn.rotation.y = yaw;
  root.add(turn);
  const body = new THREE.Group();
  turn.add(body);
  kit
    .part(name, body)
    .box([0.025, 0.1, 0.025], [0.04, 0.05, 0], MUSTARD)
    .box([0.025, 0.1, 0.025], [-0.04, 0.05, 0], MUSTARD)
    .box([0.06, 0.015, 0.07], [0.04, 0.008, 0.02], MUSTARD)
    .box([0.06, 0.015, 0.07], [-0.04, 0.008, 0.02], MUSTARD)
    .box([0.18, 0.15, 0.25], [0, 0.17, 0], HEN)
    .box([0.14, 0.13, 0.07], [0, 0.27, -0.12], HEN, [-0.45, 0, 0])
    .box([0.03, 0.09, 0.15], [0.095, 0.18, -0.01], HEN_WING)
    .box([0.03, 0.09, 0.15], [-0.095, 0.18, -0.01], HEN_WING)
    .box([0.11, 0.12, 0.11], [0, 0.31, 0.13], HEN)
    .box([0.03, 0.06, 0.08], [0, 0.39, 0.13], CORAL)
    .box([0.03, 0.045, 0.025], [0, 0.245, 0.185], CORAL)
    .box([0.05, 0.035, 0.06], [0, 0.3, 0.2], MUSTARD)
    .box([0.115, 0.03, 0.03], [0, 0.33, 0.16], INK)
    .done();
  return body;
}

/**
 * The farm: a little red barn at the back left on a stone footing, cream corner trims and a
 * gambrel roof, big double doors with cream X braces that swing open while the farmer works, a
 * hayloft with hay showing and a pulley beam, a lamp by the door; hay bales and a cream hen house
 * on legs with a ramp at the back right. In front a patch fenced with cream pickets: a dirt path
 * from the gate between rows of carrots (one of cabbages), two white hens pecking, and a wicker
 * basket by the gate full of eggs, carrots, an apple and a cabbage when there is something to take.
 */
export function createCityFarm(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_farm';
  const kit = new Kit('city_farm', skin);
  const p = kit.part('farm', root);
  // the barn: footing, walls, board lines, corner trims
  p.box([BARN_W + 0.1, 0.08, BARN_D + 0.07], [BARN_X, 0.04, BARN_Z], STONE);
  p.box([BARN_W, BARN_WALL - 0.08, BARN_D], [BARN_X, (BARN_WALL + 0.08) / 2, BARN_Z], CORAL);
  for (let x = -0.62; x <= 0.63; x += 0.155) {
    if (Math.abs(x) < 0.4) continue;
    p.box([0.025, BARN_WALL - 0.12, 0.02], [BARN_X + x, (BARN_WALL + 0.08) / 2, BARN_FRONT + 0.005], CORAL_DARK);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.08, BARN_WALL - 0.08, 0.08], [BARN_X + sx * BARN_W / 2, (BARN_WALL + 0.08) / 2, BARN_Z + sz * BARN_D / 2], CREAM);
  // the gambrel gable: stepped rows over the walls, the roof slabs, cream trims along the edges
  const KNEE_Y = 1.55;
  const RIDGE_Y = 1.82;
  const rows = 9;
  for (let i = 0; i < rows; i++) {
    const y0 = BARN_WALL + ((RIDGE_Y - BARN_WALL) * i) / rows;
    const h = (RIDGE_Y - BARN_WALL) / rows;
    const ym = y0 + h * 0.6;
    const hw = ym < KNEE_Y ? 0.75 - (0.3 * (ym - BARN_WALL)) / (KNEE_Y - BARN_WALL) : 0.45 * (1 - (ym - KNEE_Y) / (RIDGE_Y - KNEE_Y));
    if (hw > 0.04) p.box([2 * hw, h, BARN_D], [BARN_X, y0 + h / 2, BARN_Z], CORAL);
  }
  const roofD = BARN_D + 0.16;
  for (const s of [-1, 1]) {
    p.beam([BARN_X + s * 0.86, BARN_WALL - 0.05, BARN_Z], [BARN_X + s * 0.5, KNEE_Y + 0.06, BARN_Z], 0.11, WOOD_DARK, roofD);
    p.beam([BARN_X + s * 0.5, KNEE_Y + 0.06, BARN_Z], [BARN_X, RIDGE_Y + 0.08, BARN_Z], 0.11, WOOD_DARK, roofD);
    p.beam([BARN_X + s * 0.86, BARN_WALL - 0.05, BARN_FRONT + 0.09], [BARN_X + s * 0.5, KNEE_Y + 0.06, BARN_FRONT + 0.09], 0.13, CREAM, 0.05);
    p.beam([BARN_X + s * 0.5, KNEE_Y + 0.06, BARN_FRONT + 0.09], [BARN_X, RIDGE_Y + 0.08, BARN_FRONT + 0.09], 0.13, CREAM, 0.05);
  }
  // the doorway: dark inside, a cream frame, a little hay on the floor
  p.box([0.66, 0.84, 0.02], [BARN_X, 0.08 + 0.42, BARN_FRONT + 0.006], INK);
  p.box([0.5, 0.1, 0.02], [BARN_X - 0.05, 0.13, BARN_FRONT + 0.012], HAY_DARK);
  p.box([0.8, 0.08, 0.07], [BARN_X, 0.96, BARN_FRONT + 0.03], CREAM);
  for (const sx of [-1, 1]) p.box([0.07, 0.88, 0.07], [BARN_X + sx * 0.365, 0.52, BARN_FRONT + 0.03], CREAM);
  // the hayloft: an opening with hay, a cream frame, its little door open, a pulley beam
  const HY = 1.4;
  p.box([0.3, 0.26, 0.02], [BARN_X, HY, BARN_FRONT + 0.006], INK);
  p.box([0.26, 0.1, 0.1], [BARN_X, HY - 0.08, BARN_FRONT + 0.03], HAY);
  p.box([0.16, 0.06, 0.06], [BARN_X + 0.04, HY - 0.02, BARN_FRONT + 0.04], HAY_DARK);
  p.box([0.03, 0.12, 0.03], [BARN_X - 0.08, HY - 0.06, BARN_FRONT + 0.09], HAY, [0.5, 0, 0.5]);
  p.box([0.03, 0.12, 0.03], [BARN_X + 0.1, HY - 0.07, BARN_FRONT + 0.09], HAY, [0.6, 0, -0.4]);
  p.box([0.38, 0.05, 0.05], [BARN_X, HY + 0.155, BARN_FRONT + 0.025], CREAM);
  p.box([0.38, 0.05, 0.05], [BARN_X, HY - 0.155, BARN_FRONT + 0.025], CREAM);
  for (const sx of [-1, 1]) p.box([0.05, 0.3, 0.05], [BARN_X + sx * 0.17, HY, BARN_FRONT + 0.025], CREAM);
  p.box([0.15, 0.26, 0.03], [BARN_X + 0.28, HY, BARN_FRONT + 0.02], CORAL_DARK);
  p.box([0.04, 0.3, 0.04], [BARN_X + 0.28, HY, BARN_FRONT + 0.04], CREAM, [0, 0, 0.5]);
  p.box([0.06, 0.06, 0.32], [BARN_X, RIDGE_Y - 0.06, BARN_FRONT + 0.12], WOOD_DARK);
  p.box([0.015, 0.14, 0.015], [BARN_X, RIDGE_Y - 0.16, BARN_FRONT + 0.25], CREAM);
  p.box([0.05, 0.04, 0.03], [BARN_X, RIDGE_Y - 0.24, BARN_FRONT + 0.25], STEEL_DARK);
  // the lamp on a bracket by the door
  const LX = BARN_X + 0.58;
  p.box([0.04, 0.04, 0.16], [LX, 0.98, BARN_FRONT + 0.08], CHARCOAL);
  p.box([0.13, 0.04, 0.13], [LX, 0.97, BARN_FRONT + 0.16], CHARCOAL);
  p.box([0.12, 0.03, 0.12], [LX, 0.8, BARN_FRONT + 0.16], CHARCOAL);
  // hay bales at the back
  for (const [x, y, z, r] of [[0.22, 0.15, -1.2, 0], [0.62, 0.15, -1.15, 0.12], [0.4, 0.45, -1.18, -0.1]] as const) {
    p.box([0.42, 0.3, 0.34], [x, y, z], HAY, [0, r, 0]);
    p.box([0.38, 0.02, 0.3], [x, y + 0.155, z], '#f8da86', [0, r, 0]);
    for (const dx of [-0.1, 0.1]) p.box([0.03, 0.31, 0.35], [x + dx * Math.cos(r), y, z - dx * Math.sin(r)], HAY_DARK, [0, r, 0]);
  }
  // the hen house on legs, a mustard roof, a round door and a ramp
  const CX = 1.45;
  const CZ = -1.05;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.06, 0.26, 0.06], [CX + sx * 0.32, 0.13, CZ + sz * 0.22], WOOD_DARK);
  p.box([0.74, 0.42, 0.54], [CX, 0.46, CZ], WALL);
  p.box([0.78, 0.05, 0.58], [CX, 0.27, CZ], WOOD);
  roofAlongX(p, 0.34, 0.2, 0.67, CZ, 0.86, [MUSTARD, MUSTARD_DARK], 2, CX, 0.08);
  for (const sx of [-1, 1]) gableX(p, 0.27, 0.17, 0.67, CX + sx * 0.36, 0.05, WALL, 4, CZ);
  discZ(p, 0.18, 0.02, [CX, 0.43, CZ + 0.275], INK);
  p.box([0.2, 0.03, 0.02], [CX, 0.56, CZ + 0.275], CORAL);
  p.beam([CX, 0.28, CZ + 0.29], [CX, 0.02, CZ + 0.66], 0.18, WOOD, 0.03);
  // the patch: a dirt path from the gate, soil rows, carrots and a row of cabbages
  p.box([0.8, 0.03, 1.62], [GATE_X, 0.015, 0.6], PATH);
  const blocks = [[-1.78, -0.18], [0.78, 1.78]] as const;
  ROWS_Z.forEach((z, r) => {
    blocks.forEach(([x0, x1], b) => {
      p.box([x1 - x0, 0.08, 0.28], [(x0 + x1) / 2, 0.04, z], SOIL);
      p.box([x1 - x0 - 0.04, 0.02, 0.12], [(x0 + x1) / 2, 0.09, z], SOIL_DARK);
      const cabbage = b === 1 && r === 1;
      const step = cabbage ? 0.32 : 0.2;
      const n = Math.floor((x1 - x0 - 0.06) / step);
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.08 + i * step;
        if (x > x1 - 0.06) break;
        if (cabbage) {
          p.box([0.18, 0.14, 0.18], [x, 0.15, z], GREEN, [0, Math.PI / 4, 0]);
          p.box([0.14, 0.15, 0.14], [x, 0.17, z], GREEN_LIGHT);
        } else {
          p.box([0.08, 0.05, 0.08], [x, 0.1, z], CARROT);
          for (const [dx, a] of [[-0.035, 0.4], [0, 0], [0.035, -0.4]] as const) {
            p.box([0.03, 0.17, 0.045], [x + dx, 0.2, z], (i + r) % 2 ? GREEN : GREEN_LIGHT, [0, 0, a]);
          }
        }
      }
    });
  });
  // the fence round the patch, the gate posts
  const gx0 = GATE_X - 0.4;
  const gx1 = GATE_X + 0.4;
  fence(p, -1.92, -0.32, -1.92, FENCE_Z);
  fence(p, 1.92, -0.66, 1.92, FENCE_Z);
  fence(p, -1.92, FENCE_Z, gx0, FENCE_Z);
  fence(p, gx1, FENCE_Z, 1.92, FENCE_Z);
  for (const x of [gx0, gx1]) {
    p.box([0.1, 0.6, 0.1], [x, 0.3, FENCE_Z], WOOD);
    p.box([0.14, 0.06, 0.14], [x, 0.63, FENCE_Z], MUSTARD);
  }
  // the wicker basket by the gate
  const [bx, by, bz] = WORK.city_farm.gift;
  octagon(p, 0.32, 0.17, by, WICKER, bx, bz);
  octagon(p, 0.34, 0.04, by + 0.06, WICKER_DARK, bx, bz);
  octagon(p, 0.36, 0.03, by + 0.16, WICKER_DARK, bx, bz);
  p.beam([bx - 0.15, by + 0.18, bz], [bx - 0.08, by + 0.36, bz], 0.035, WICKER_DARK);
  p.box([0.18, 0.035, 0.035], [bx, by + 0.37, bz], WICKER_DARK);
  p.beam([bx + 0.15, by + 0.18, bz], [bx + 0.08, by + 0.36, bz], 0.035, WICKER_DARK);
  p.done();

  // the barn doors: two leaves on their hinges
  const leaves = [-1, 1].map((s, i) => {
    const hinge = new THREE.Group();
    hinge.position.set(BARN_X + s * 0.33, 0.08, BARN_FRONT + 0.005);
    root.add(hinge);
    barnLeaf(kit, hinge, `leaf${i}`, -s);
    return hinge;
  });

  // the lamp's glass
  const lamp = glass(skin);
  glassPart(kit, 'lamp', root, lamp, (g) => g.box([0.09, 0.13, 0.09], [LX, 0.885, BARN_FRONT + 0.16], { c: '#ffe08a', glow: true }));

  // what is in the basket (the gift)
  const goods = new THREE.Group();
  goods.position.set(bx, by + 0.17, bz);
  root.add(goods);
  kit
    .part('goods', goods)
    .box([0.08, 0.1, 0.07], [-0.08, 0.04, 0.05], EGG, [0.3, 0, 0.2])
    .box([0.08, 0.1, 0.07], [-0.02, 0.05, 0.08], EGG, [0.2, 0, -0.3])
    .box([0.08, 0.1, 0.07], [-0.1, 0.05, -0.03], EGG, [-0.2, 0, 0.1])
    .box([0.12, 0.11, 0.12], [0.06, 0.05, -0.05], GREEN_LIGHT, [0, 0.5, 0])
    .box([0.1, 0.09, 0.1], [0.07, 0.04, 0.07], '#e8463a')
    .box([0.02, 0.04, 0.02], [0.07, 0.1, 0.07], WOOD_DARK)
    .box([0.22, 0.055, 0.055], [0.0, 0.1, 0.01], CARROT, [0, 0.6, 0.25])
    .box([0.08, 0.05, 0.06], [-0.1, 0.15, 0.08], GREEN, [0, 0.6, 0.4])
    .done();

  const hens = [hen(kit, root, 'henA', -1.3, 1.22, Math.PI / 2), hen(kit, root, 'henB', 0.92, -0.42, -Math.PI / 2 - 0.3)];

  markShadows(root);
  let doors = -1;
  let t = 0;
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const open = town.joined && !!town.staffed;
      const want = open ? 1 : 0;
      doors = doors < 0 ? want : doors + (want - doors) * Math.min(1, dt * 2);
      leaves.forEach((h, i) => (h.rotation.y = (i === 0 ? -1 : 1) * doors * 2.6));
      lamp.set(open, k.night);
      goods.visible = !!town.gift;
      if (!town.joined) return;
      t += dt;
      hens.forEach((b, i) => {
        const c = (t * 0.45 + i * 0.37) % 1;
        const peck = c < 0.35 ? Math.max(0, Math.sin(c * Math.PI * 8.6)) : 0;
        b.rotation.x = peck * 0.6;
        b.position.z = peck * 0.02;
      });
    },
  };
}

// ─── the fountain ───────────────────────────────────────────────────────────

const POOL_Y = 0.42;
const BOWL1_Y = 1.03;
const BOWL2_Y = 1.44;
const JET_Y = 1.53;
const DROP = new THREE.BoxGeometry(1, 1, 1);
const STREAMS = 8;
const RINGS = 2;
const JET_DROPS = 6;

/**
 * The fountain: a stone pad with cobbled corners, a round toy basin of stone with a teal tile band
 * and a light rim, a column with a wide lower bowl and a small upper bowl crowned with a mustard
 * knob. While the town brings it water, teal water fills the basin and both bowls, spills from
 * their edges in little falls with drops running down, jets up from the knob and rings ripple out
 * over the basin; dry, the stone floors show and nothing moves.
 */
export function createCityFountain(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_fountain';
  const kit = new Kit('city_fountain', skin);
  const p = kit.part('fountain', root);
  // the pad, cobbles in its corners
  p.box([2.96, 0.05, 2.96], [0, 0.025, 0], STONE_DARK);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x0 = sx < 0 ? -1.46 : 0.86;
    const z0 = sz < 0 ? -1.46 : 0.86;
    cobbles(p, x0, x0 + 0.6, z0, z0 + 0.6, 0.05, 0.3, 0.035, 3 + sx + 2 * sz);
  }
  // the basin: a stone body, a teal band, the dry floor, the rim of eight stones with cream caps
  octagon(p, 2.72, 0.3, 0.05, STONE);
  octagon(p, 2.76, 0.09, 0.16, TEAL);
  octagon(p, 2.28, 0.012, 0.35, STONE_DARK);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = 1.25;
    p.box([1.08, 0.2, 0.22], [Math.sin(a) * r, 0.45, Math.cos(a) * r], i % 2 ? STONE_LIGHT : '#c79a64', [0, a, 0]);
    p.box([1.12, 0.04, 0.26], [Math.sin(a) * r, 0.57, Math.cos(a) * r], CREAM, [0, a, 0]);
  }
  // the column and the two bowls (dark stone inside each), the knob on top
  octagon(p, 0.34, 0.5, 0.35, STONE_LIGHT);
  octagon(p, 0.6, 0.08, 0.82, STONE);
  octagon(p, 1.16, 0.12, 0.9, STONE_LIGHT);
  octagon(p, 1.2, 0.04, 0.99, CREAM);
  octagon(p, 1.0, 0.01, BOWL1_Y - 0.005, STONE_DARK);
  octagon(p, 0.2, 0.3, BOWL1_Y, STONE_LIGHT);
  octagon(p, 0.3, 0.05, 1.3, STONE);
  octagon(p, 0.62, 0.09, 1.34, STONE_LIGHT);
  octagon(p, 0.66, 0.03, 1.41, CREAM);
  octagon(p, 0.5, 0.01, BOWL2_Y - 0.005, STONE_DARK);
  octagon(p, 0.14, 0.06, BOWL2_Y, MUSTARD);
  p.box([0.08, 0.04, 0.08], [0, JET_Y - 0.02, 0], MUSTARD_DARK);
  p.done();

  // the still water: the basin, both bowls, the falls from their edges
  const water = new THREE.Group();
  root.add(water);
  const w = kit.part('water', water);
  const AQ: Paint = { c: AQUA, glow: true };
  octagon(w, 2.3, 0.02, POOL_Y - 0.02, AQ);
  octagon(w, 1.02, 0.012, BOWL1_Y, AQ);
  octagon(w, 0.52, 0.012, BOWL2_Y, AQ);
  for (let i = 0; i < STREAMS; i++) {
    const a = ((i + 0.5) * Math.PI) / 4;
    w.box([0.07, BOWL2_Y - BOWL1_Y, 0.03], [Math.sin(a) * 0.34, (BOWL1_Y + BOWL2_Y) / 2, Math.cos(a) * 0.34], AQ, [0, a, 0]);
    w.box([0.08, BOWL1_Y - POOL_Y - 0.02, 0.03], [Math.sin(a) * 0.62, (BOWL1_Y + POOL_Y) / 2 - 0.01, Math.cos(a) * 0.62], AQ, [0, a, 0]);
  }
  w.done();

  // the jet from the knob: a unit column, scaled
  const jet = new THREE.Group();
  jet.position.set(0, JET_Y, 0);
  root.add(jet);
  kit.part('jet', jet).box([0.06, 1, 0.06], [0, 0.5, 0], AQ).done();

  // the moving water in one draw: drops down the falls, drops off the jet, ripple rings on the basin
  const n = STREAMS * 4 + JET_DROPS + RINGS * 8;
  const drops = new THREE.InstancedMesh(DROP, skin.partMaterial(AQUA_LIGHT, { emissive: true }), n);
  drops.name = 'drops';
  drops.frustumCulled = false;
  root.add(drops);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  let t = 0;
  const place = (): void => {
    let k = 0;
    for (let i = 0; i < STREAMS; i++) {
      const a = ((i + 0.5) * Math.PI) / 4;
      for (let j = 0; j < 2; j++) {
        const f = (t * 1.6 + j * 0.5 + i * 0.13) % 1;
        pos.set(Math.sin(a) * (0.34 + 0.02), BOWL2_Y - f * (BOWL2_Y - BOWL1_Y), Math.cos(a) * (0.34 + 0.02));
        drops.setMatrixAt(k++, m.compose(pos, q.identity(), scl.set(0.055, 0.075, 0.055)));
        const g = (t * 1.3 + j * 0.5 + i * 0.21) % 1;
        pos.set(Math.sin(a) * (0.62 + 0.03), BOWL1_Y - g * (BOWL1_Y - POOL_Y), Math.cos(a) * (0.62 + 0.03));
        drops.setMatrixAt(k++, m.compose(pos, q.identity(), scl.set(0.06, 0.08, 0.06)));
      }
    }
    for (let i = 0; i < JET_DROPS; i++) {
      const a = (i / JET_DROPS) * Math.PI * 2 + 0.4;
      const f = (t * 0.9 + i / JET_DROPS) % 1;
      const top = jet.scale.y;
      pos.set(Math.sin(a) * 0.24 * f, JET_Y + top * 0.9 + 0.1 * Math.sin(Math.PI * f) - f * 0.12, Math.cos(a) * 0.24 * f);
      drops.setMatrixAt(k++, m.compose(pos, q.identity(), scl.setScalar(0.05)));
    }
    for (let r = 0; r < RINGS; r++) {
      const f = (t * 0.35 + r / RINGS) % 1;
      const rad = 0.72 + f * 0.4;
      const sink = f > 0.85 ? (f - 0.85) * 0.25 : 0;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        q.setFromEuler(e.set(0, a, 0));
        pos.set(Math.sin(a) * rad, POOL_Y + 0.006 - sink, Math.cos(a) * rad);
        drops.setMatrixAt(k++, m.compose(pos, q, scl.set(2 * rad * 0.4142 + 0.02, 0.012, 0.035)));
      }
    }
    drops.instanceMatrix.needsUpdate = true;
  };
  jet.scale.y = 0.26;
  place();

  markShadows(root);
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const on = town.joined && town.water;
      water.visible = on;
      jet.visible = on;
      drops.visible = on;
      if (!on) return;
      t += dt;
      jet.scale.y = 0.24 + 0.05 * Math.sin(t * 5.3) + 0.02 * Math.sin(t * 8.1);
      place();
    },
  };
}

// ─── the guard tower ────────────────────────────────────────────────────────

const PLAT_Y = WORK.city_guard.worker[1];
const EAVE_Y = 4.7;
const POLE_TOP = 6.0;

/**
 * The guard tower: a slim wooden watchtower on four stone footings, its legs leaning in and braced
 * with crosses, a plank platform with a cream railing, four posts holding a stepped teal roof with
 * a mustard knob and a coral pennant waving on a pole, a lantern hanging from the roof's corner
 * (lit while the guard is on watch, brighter at night), a ladder up the right side and a wooden
 * coin box with mustard bands at the foot whose lid stands open on a heap of coins.
 */
export function createCityGuard(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_guard';
  const kit = new Kit('city_guard', skin);
  const p = kit.part('guard', root);
  const L0 = 0.72;
  const L1 = 0.56;
  const leg = (y: number): number => L0 + ((L1 - L0) * (y - 0.1)) / (PLAT_Y - 0.22);
  // footings, legs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      p.box([0.26, 0.12, 0.26], [sx * L0, 0.06, sz * L0], STONE);
      p.beam([sx * L0, 0.1, sz * L0], [sx * L1, PLAT_Y - 0.12, sz * L1], 0.13, WOOD_DARK);
    }
  }
  // cross braces on every side, a ring of beams between the crosses
  const levels = [0.3, 1.35, PLAT_Y - 0.2];
  for (let i = 0; i < 2; i++) {
    const y0 = levels[i];
    const y1 = levels[i + 1];
    const a = leg(y0);
    const b = leg(y1);
    for (const s of [-1, 1]) {
      p.beam([-a, y0, s * a], [b, y1, s * b], 0.06, WOOD);
      p.beam([a, y0, s * a], [-b, y1, s * b], 0.06, WOOD);
      p.beam([s * a, y0, -a], [s * b, y1, b], 0.06, WOOD);
      p.beam([s * a, y0, a], [s * b, y1, -b], 0.06, WOOD);
    }
  }
  {
    const h = leg(1.35);
    for (const s of [-1, 1]) {
      p.box([2 * h, 0.07, 0.07], [0, 1.35, s * h], WOOD_DARK);
      p.box([0.07, 0.07, 2 * h], [s * h, 1.35, 0], WOOD_DARK);
    }
  }
  // the platform: joists, planks
  for (const s of [-1, 1]) p.box([1.5, 0.08, 0.1], [0, PLAT_Y - 0.14, s * 0.55], WOOD_DARK);
  for (let i = 0; i < 5; i++) p.box([1.56, 0.1, 0.31], [0, PLAT_Y - 0.05, -0.62 + i * 0.31], i % 2 ? PLANK : WOOD);
  // the roof posts, the railing (no rails across the ladder's top)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.1, EAVE_Y - PLAT_Y, 0.1], [sx * 0.72, (EAVE_Y + PLAT_Y) / 2, sz * 0.72], WOOD_DARK);
  for (const y of [PLAT_Y + 0.22, PLAT_Y + 0.46]) {
    for (const s of [-1, 1]) p.box([1.44, 0.06, 0.05], [0, y, s * 0.72], CREAM);
    p.box([0.05, 0.06, 1.44], [-0.72, y, 0], CREAM);
    for (const s of [-1, 1]) p.box([0.05, 0.06, 0.44], [0.72, y, s * 0.5], CREAM);
  }
  for (const v of [-0.36, 0, 0.36]) {
    for (const s of [-1, 1]) p.box([0.05, 0.46, 0.05], [v, PLAT_Y + 0.23, s * 0.72], CREAM);
    p.box([0.05, 0.46, 0.05], [-0.72, PLAT_Y + 0.23, v], CREAM);
  }
  // the roof: an eave frame, stepped teal layers, the knob, the pole
  p.box([1.62, 0.08, 1.62], [0, EAVE_Y + 0.04, 0], WOOD_DARK);
  [1.84, 1.52, 1.2, 0.88, 0.58, 0.3].forEach((s, i) => p.box([s, 0.11, s], [0, EAVE_Y + 0.135 + i * 0.11, 0], i % 2 ? MINT : TEAL));
  const ROOF_TOP = EAVE_Y + 0.08 + 6 * 0.11;
  p.box([0.14, 0.14, 0.14], [0, ROOF_TOP + 0.07, 0], MUSTARD);
  p.box([0.04, POLE_TOP - ROOF_TOP, 0.04], [0, (POLE_TOP + ROOF_TOP) / 2, 0], STEEL_DARK);
  p.box([0.08, 0.08, 0.08], [0, POLE_TOP + 0.03, 0], MUSTARD);
  // the ladder up the right side, its rails standing above the platform as handholds
  const LADDER = PLAT_Y + 0.55;
  for (const z of [-0.17, 0.17]) p.box([0.05, LADDER, 0.05], [0.9, LADDER / 2, z], WOOD_DARK);
  for (let y = 0.25; y < LADDER - 0.1; y += 0.27) p.box([0.05, 0.04, 0.34], [0.9, y, 0], WOOD);
  // the lantern's frame under the roof's front right corner
  const LX = 0.56;
  const LZ = 0.56;
  p.box([0.02, 0.16, 0.02], [LX, EAVE_Y - 0.08, LZ], CHARCOAL);
  p.box([0.18, 0.05, 0.18], [LX, EAVE_Y - 0.19, LZ], CHARCOAL);
  p.box([0.1, 0.04, 0.1], [LX, EAVE_Y - 0.15, LZ], CHARCOAL);
  p.box([0.16, 0.04, 0.16], [LX, EAVE_Y - 0.41, LZ], CHARCOAL);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.025, 0.18, 0.025], [LX + sx * 0.065, EAVE_Y - 0.3, LZ + sz * 0.065], CHARCOAL);
  // the coin box at the foot: wood with mustard bands and a lock
  const [cx, cy, cz] = WORK.city_guard.gift;
  p.box([0.34, 0.2, 0.24], [cx, cy + 0.1, cz], WOOD);
  for (const y of [0.05, 0.15]) p.box([0.35, 0.035, 0.25], [cx, cy + y, cz], MUSTARD);
  p.box([0.06, 0.07, 0.02], [cx, cy + 0.15, cz + 0.13], MUSTARD_DARK);
  p.done();

  // the lantern's glass
  const lantern = glowing(skin, '#ffd98a', 0.35);
  glassPart(kit, 'lantern', root, lantern, (g) => g.box([0.11, 0.16, 0.11], [LX, EAVE_Y - 0.3, LZ], { c: '#ffd98a', glow: true }));

  // the lid on its back hinge, and the coins under it (the gift)
  const lid = new THREE.Group();
  lid.position.set(cx, cy + 0.2, cz - 0.12);
  root.add(lid);
  kit.part('lid', lid).box([0.36, 0.06, 0.26], [0, 0.03, 0.13], WOOD_DARK).box([0.37, 0.03, 0.06], [0, 0.03, 0.22], MUSTARD).done();
  const coins = new THREE.Group();
  coins.position.set(cx, cy + 0.2, cz);
  root.add(coins);
  const c = kit.part('coins', coins);
  c.box([0.28, 0.05, 0.18], [0, 0.0, 0], MUSTARD);
  for (const [x, z, y] of [[-0.07, 0.02, 0.04], [0.06, -0.03, 0.04], [0.0, 0.03, 0.07], [0.08, 0.05, 0.03]] as const) octagon(c, 0.1, 0.025, y, WARM, x, z);
  c.box([0.1, 0.1, 0.025], [-0.04, 0.09, -0.04], WARM, [0, 0.3, 0]);
  c.done();

  // the pennant on the pole
  const flag = new THREE.Group();
  flag.position.set(0.02, POLE_TOP - 0.15, 0);
  root.add(flag);
  kit
    .part('flag', flag)
    .box([0.36, 0.26, 0.035], [0.18, 0, 0], CORAL)
    .box([0.18, 0.16, 0.035], [0.44, 0.02, 0], CORAL)
    .box([0.36, 0.04, 0.04], [0.18, -0.11, 0], CORAL_DARK)
    .box([0.1, 0.1, 0.045], [0.17, 0.01, 0], CREAM, [0, 0, Math.PI / 4])
    .done();

  markShadows(root);
  let open = -1;
  let t = 0;
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      lantern.set(town.joined && !!town.staffed, k.night);
      const want = town.gift ? 1 : 0;
      open = open < 0 ? want : open + (want - open) * Math.min(1, dt * 3);
      lid.rotation.x = -1.9 * open;
      coins.visible = open > 0.3;
      if (!town.joined) return;
      t += dt;
      flag.rotation.y = 0.25 * Math.sin(t * 2.4) + 0.1 * Math.sin(t * 5.1);
    },
  };
}
