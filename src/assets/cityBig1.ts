/**
 * The big town's services, part one (DESIGN.md «Town»), toys from the same box as the hall and the
 * work places (city.ts, cityWork.ts): the substation, a teal transformer cabin on a stone plinth with
 * mint cooling fins, a door and a dark plate printed with a gold lightning bolt, two copper coils and
 * three white insulators on its roof; the barracks, a log cabin with a coral roof, a teal door under a
 * crossed-swords plaque, a rack of toy wooden swords under two round shields, a lantern by the door,
 * the town's pennant on the ridge and a coin box at its foot; the post office, a narrow blue house
 * with a mustard roof and an envelope sign, a counter window with lit pigeonholes behind it, a teal
 * door, a coral letter box with a flag and a paper-plane vane on the ridge; and the hospital, a white
 * two-storey house with a teal roof, a round sign with a coral heart, a lit doorway and a bench.
 * Origin at the floor centre of the footprint, front towards +Z; static pieces merged by the Kit, a
 * part only per moving piece; glow materials only, no lights.
 *
 * `BuildingTick.town` (read through `townOf`, so the kit sprite and the preview look alive): not
 * `joined`, everything sleeps (dark panes, no glow, nothing moving); `staffed` lights the post's and
 * the hospital's windows and the heart; `gift` opens the barracks' coin box and raises the letter
 * box's flag with a letter in its slot; `light` (a lit road) makes windows and signs glow a little
 * more at night. The substation's coils glow and hum while its network has power (`k.power.on`).
 */
import * as THREE from 'three';
import type { Skin } from '../contracts';
import type { BuildingModel, BuildingTick } from './buildings';
import { Kit, type Paint, type PartBuilder, type V3 } from './parts/kit';
import {
  CHARCOAL, CORAL, CORAL_DARK, CREAM, INK, MINT, MUSTARD, STEEL, STEEL_DARK, TEAL, WARM, WOOD, WOOD_DARK,
  markShadows, octagon, ownGlow, powerBulb, setGlow,
} from './buildingParts';
import {
  BLUE, BLUE_DARK, BLUE_LIGHT, CORAL_LIGHT, GLOW, GREEN, GREEN_DARK, MUSTARD_DARK, PINK, STONE, STONE_LIGHT, TEAL_DARK,
  clamp, cobbles, discZ, doorZ, gableX, glass, glassPart, pottedBush, roofAlongX, townOf, windowX, windowZ, type Glass,
} from './city';

const PLANK = '#a8743d';
const LOG_END = '#e8cf94';
const COPPER = '#d9793a';
const COPPER_DARK = '#9c4f22';
const COPPER_HOT = new THREE.Color('#ffb05c');
const C_COPPER = new THREE.Color(COPPER);
const PORCELAIN = '#f7f3ea';
const WHITE = '#fdfaf2';
const LETTER = '#fffdf6';
const SWORD = '#f0d9a4';

type P3 = readonly [number, number, number];

/** Where the people and the things stand, in each model's own space (origin at the footprint's floor centre, front +Z). */
export const BIG1 = {
  /** The coin box at the barracks' foot, and where its soldiers stand in line before the door (four spots on the cobbles). */
  city_barracks: { gift: [-1.58, 0, 0.82], posts: [[-0.9, 0.04, 1.06], [-0.3, 0.04, 1.06], [0.3, 0.04, 1.06], [0.9, 0.04, 1.06]] },
  /** The postman behind the counter window; the letter box's foot by the door, where the mail waits. */
  city_post: { worker: [-0.55, 0.12, -0.36], gift: [0.98, 0, 0.42] },
  /** The doctor in the lit doorway, on the step. */
  city_hospital: { worker: [0, 0.12, 0.56] },
} as const satisfies Record<string, { worker?: P3; gift?: P3; posts?: readonly P3[] }>;

// ─── shared bits ────────────────────────────────────────────────────────────

/** The night as the town's windows and signs feel it: a lit road (`town.light`) makes them glow a little more. */
function nightOf(k: BuildingTick): number {
  return k.night * (townOf(k).light ? 1 : 0.72);
}

/** A sign's own glow as a `Glass`: off it is plain plastic (`offHex`, its own colour unless said), on it shines, stronger at night. */
function signGlow(skin: Skin, hex: string, base = 0.35, offHex = hex): Glass {
  const mat = ownGlow(skin, hex);
  const c = new THREE.Color(hex);
  const off = new THREE.Color(offHex);
  let last = '';
  return {
    mat,
    set(on, night) {
      const key = on ? 'on' + Math.round(night * 10) : 'off';
      if (key === last) return;
      last = key;
      if (on) setGlow(mat, c, base + (1 - base) * night);
      else setGlow(mat, off, 0);
    },
  };
}

/** The pennant's colour and its dark hem for each town (`town.flag`): 0 coral, 1 blue, 2 green (as the hall's). */
const FLAG_COLOURS: [string, string][] = [
  [CORAL, CORAL_DARK],
  [BLUE, BLUE_DARK],
  [GREEN, GREEN_DARK],
];

interface Pennant {
  update(dt: number, k: BuildingTick, awake: boolean): void;
}

/** A two-piece pennant in the town's colour hung from a pole at `at`, waving; one set per colour, shown by `visible`. */
function pennant(kit: Kit, root: THREE.Object3D, at: V3): Pennant {
  const flag = new THREE.Group();
  flag.position.set(...at);
  root.add(flag);
  const tip = new THREE.Group();
  tip.position.set(0.3, 0, 0);
  flag.add(tip);
  const sets: THREE.Mesh[][] = FLAG_COLOURS.map(([c, dark], i) => [
    ...kit
      .part(`flagA${i}`, flag)
      .box([0.3, 0.3, 0.035], [0.15, 0, 0], c)
      .box([0.3, 0.04, 0.04], [0.15, -0.13, 0], dark)
      .box([0.1, 0.1, 0.045], [0.14, 0.01, 0], CREAM, [0, 0, Math.PI / 4])
      .done(),
    ...kit
      .part(`flagB${i}`, tip)
      .box([0.16, 0.22, 0.035], [0.08, 0.01, 0], c)
      .box([0.12, 0.12, 0.035], [0.22, 0.02, 0], c)
      .box([0.16, 0.04, 0.04], [0.08, -0.09, 0], dark)
      .done(),
  ]);
  let shown = -1;
  let t = 0;
  return {
    update(dt, k, awake) {
      const n = clamp(Math.round(k.town?.flag ?? 0), 0, FLAG_COLOURS.length - 1);
      if (n !== shown) {
        shown = n;
        sets.forEach((set, i) => set.forEach((m) => (m.visible = i === n)));
      }
      if (awake) t += dt;
      flag.rotation.y = 0.22 * Math.sin(t * 2.6);
      tip.rotation.y = 0.5 * Math.sin(t * 2.6 - 1.2);
    },
  };
}

// ─── the substation ─────────────────────────────────────────────────────────

const SUB_Y0 = 0.16;
const CAB_W = 1.46;
const CAB_D = 1.12;
const CAB_H = 1.1;
const CAB_Z = -0.1;
const CAB_FZ = CAB_Z + CAB_D / 2;
const CAB_TOP = SUB_Y0 + CAB_H + 0.14;
const COIL_X = 0.36;
const COIL_Z = 0.12;
const INSUL_Z = -0.42;
const WINDINGS = 6;

/** A lightning bolt, the substation's print (6 × 8). */
const BOLT_PIC = ['...BBB', '..BBB.', '.BBB..', 'BBBBBB', '..BBB.', '.BBB..', '.BB...', 'B.....'];

/** A white insulator at (x, z) standing on `y0`: a steel flange, porcelain skirts, a cap and a terminal; returns its top. */
function insulator(p: PartBuilder, x: number, z: number, y0: number, skirts: number): number {
  octagon(p, 0.22, 0.06, y0, STEEL_DARK, x, z);
  let y = y0 + 0.06;
  for (let i = 0; i < skirts; i++) {
    octagon(p, i % 2 ? 0.15 : 0.25, 0.07, y, PORCELAIN, x, z);
    y += 0.07;
  }
  octagon(p, 0.13, 0.06, y, STEEL, x, z);
  p.box([0.05, 0.08, 0.05], [x, y + 0.1, z], CHARCOAL);
  return y + 0.14;
}

/**
 * The substation: a teal transformer cabin on a stone plinth, a dark-teal skirting and a mustard
 * cornice, mint cooling fins down both sides, a door with mint panels, and a dark plate printed with
 * a gold lightning bolt (it glows while the town has power) over the power bulb. On the roof two
 * copper coils on steel bases, each joined by a copper bar to a white insulator in the row of three
 * behind them; the wires hang from the tallest one in the middle. While its network has power the
 * coils glow warm and hum (a quick pulse of light and a shiver).
 */
export function createCityPower(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_power';
  const kit = new Kit('city_power', skin);
  const p = kit.part('substation', root);
  // the plinth, the cabin, its skirting and cornice, the flat roof
  p.box([1.94, 0.12, 1.94], [0, 0.06, 0], STONE);
  p.box([1.98, 0.04, 1.98], [0, 0.14, 0], STONE_LIGHT);
  p.box([CAB_W, CAB_H, CAB_D], [0, SUB_Y0 + CAB_H / 2, CAB_Z], TEAL);
  p.box([CAB_W + 0.06, 0.12, CAB_D + 0.06], [0, SUB_Y0 + 0.06, CAB_Z], TEAL_DARK);
  p.box([CAB_W + 0.12, 0.08, CAB_D + 0.12], [0, SUB_Y0 + CAB_H + 0.04, CAB_Z], MUSTARD);
  p.box([CAB_W - 0.04, 0.06, CAB_D - 0.04], [0, SUB_Y0 + CAB_H + 0.11, CAB_Z], TEAL_DARK);
  // cooling fins down both sides
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) p.box([0.12, 0.74, 0.06], [sx * (CAB_W / 2 + 0.06), SUB_Y0 + 0.6, CAB_Z - 0.4 + i * 0.2], MINT);
    p.box([0.14, 0.05, 0.92], [sx * (CAB_W / 2 + 0.07), SUB_Y0 + 0.99, CAB_Z], TEAL_DARK);
  }
  // the door: dark teal, two mint panels, a mustard handle, a vent
  const DX = -0.32;
  p.box([0.56, 0.86, 0.04], [DX, SUB_Y0 + 0.13 + 0.43, CAB_FZ + 0.02], TEAL_DARK);
  for (const y of [0.36, 0.72]) p.box([0.42, 0.28, 0.03], [DX, SUB_Y0 + y, CAB_FZ + 0.045], MINT);
  p.box([0.06, 0.14, 0.05], [DX + 0.2, SUB_Y0 + 0.55, CAB_FZ + 0.07], MUSTARD);
  for (let i = 0; i < 3; i++) p.box([0.3, 0.025, 0.03], [DX, SUB_Y0 + 0.9 + i * 0.045 - 0.04, CAB_FZ + 0.05], TEAL_DARK);
  // the bolt's plate: dark with a mustard frame
  const PX = 0.36;
  const PY = SUB_Y0 + 0.72;
  p.box([0.4, 0.48, 0.03], [PX, PY, CAB_FZ + 0.015], CHARCOAL);
  for (const s of [-1, 1]) {
    p.box([0.46, 0.04, 0.05], [PX, PY + s * 0.25, CAB_FZ + 0.025], MUSTARD);
    p.box([0.04, 0.54, 0.05], [PX + s * 0.22, PY, CAB_FZ + 0.025], MUSTARD);
  }
  // on the roof: the coils' steel bases, three insulators behind them, copper bars between
  const top = SUB_Y0 + CAB_H + 0.14;
  const tops = [-0.5, 0, 0.5].map((x) => insulator(p, x, INSUL_Z, top, x === 0 ? 5 : 4));
  for (const sx of [-1, 1]) {
    octagon(p, 0.44, 0.06, top, STEEL_DARK, sx * COIL_X, COIL_Z);
    octagon(p, 0.24, 0.05, top + 0.06 + WINDINGS * 0.065, MUSTARD, sx * COIL_X, COIL_Z);
    p.box([0.06, 0.07, 0.06], [sx * COIL_X, top + 0.06 + WINDINGS * 0.065 + 0.08, COIL_Z], CHARCOAL);
    p.beam([sx * COIL_X, top + 0.06 + WINDINGS * 0.065 + 0.1, COIL_Z], [sx * 0.5, tops[sx < 0 ? 0 : 2] - 0.04, INSUL_Z], 0.04, COPPER);
  }
  p.beam([-0.5, tops[0] - 0.04, INSUL_Z], [0, tops[1] - 0.04, INSUL_Z], 0.035, COPPER);
  p.beam([0.5, tops[2] - 0.04, INSUL_Z], [0, tops[1] - 0.04, INSUL_Z], 0.035, COPPER);
  p.done();

  // the bolt (a sign: it glows while the town has power)
  const bolt = signGlow(skin, WARM, 0.5, MUSTARD_DARK);
  glassPart(kit, 'bolt', root, bolt, (g) => g.pixels(BOLT_PIC, { B: WARM }, [PX - 0.135, PY + 0.18, CAB_FZ + 0.03], 0.045, 0.025));

  // the coils: copper windings (one glowing material) with dark grooves, each on its own pivot to shiver
  const coilMat = ownGlow(skin, COPPER);
  const coils = [-1, 1].map((sx, i) => {
    const g = new THREE.Group();
    g.position.set(sx * COIL_X, top + 0.06, COIL_Z);
    root.add(g);
    const w = kit.part(`coil${i}`, g);
    for (let j = 0; j < WINDINGS; j++) octagon(w, 0.36, 0.05, j * 0.065, COPPER);
    for (const m of w.done()) m.material = coilMat;
    const c = kit.part(`core${i}`, g);
    for (let j = 0; j < WINDINGS; j++) octagon(c, 0.31, 0.015, j * 0.065 + 0.05, COPPER_DARK);
    c.done();
    return g;
  });

  const bulb = powerBulb(skin, root, [PX, SUB_Y0 + 0.3, CAB_FZ]);
  markShadows(root);
  let t = 0;
  let hum = -1;
  return {
    root,
    socket: new THREE.Vector3(0, tops[1], INSUL_Z),
    update(dt, k) {
      t += dt;
      bulb.update(t, k.power);
      const town = townOf(k);
      const on = town.joined && !!k.power?.on;
      bolt.set(on, nightOf(k));
      if (!on) {
        if (hum !== 0) {
          hum = 0;
          setGlow(coilMat, C_COPPER, 0);
          for (const c of coils) c.scale.set(1, 1, 1);
        }
        return;
      }
      hum = 1;
      const pulse = 0.5 + 0.5 * Math.sin(t * 7.5);
      setGlow(coilMat, COPPER_HOT, 0.35 + 0.35 * pulse + 0.2 * k.night);
      coils.forEach((c, i) => {
        const s = 1 + 0.025 * Math.sin(t * 31 + i * 1.7);
        c.scale.set(s, 1 + 0.02 * pulse, s);
      });
    },
  };
}

// ─── the barracks ───────────────────────────────────────────────────────────

const BR_FZ = 0.3;
const BR_Z = -0.55;
const BR_Y0 = 0.19;
const BR_WALL = 1.5;
const LOGS = 10;
const BR_ROOF = BR_Y0 + BR_WALL + 0.1;

/** A toy wooden sword standing hilt up in the rack at (x, z), its blade's foot on `y0`. */
function sword(p: PartBuilder, x: number, y0: number, z: number): void {
  p.box([0.08, 0.46, 0.03], [x, y0 + 0.23, z], SWORD);
  p.box([0.05, 0.05, 0.03], [x, y0 - 0.015, z], SWORD, [0, 0, Math.PI / 4]);
  p.box([0.02, 0.4, 0.035], [x, y0 + 0.24, z], LOG_END);
  p.box([0.2, 0.05, 0.06], [x, y0 + 0.48, z], MUSTARD);
  p.box([0.05, 0.13, 0.05], [x, y0 + 0.57, z], WOOD_DARK);
  p.box([0.08, 0.06, 0.07], [x, y0 + 0.66, z], MUSTARD);
}

/** A round toy shield on the wall (the plane z): a cream rim, a coloured face with a band, a mustard boss. */
function shield(p: PartBuilder, x: number, y: number, z: number, face: string, band: string): void {
  discZ(p, 0.44, 0.04, [x, y, z + 0.02], CREAM);
  discZ(p, 0.36, 0.03, [x, y, z + 0.05], face);
  p.box([0.08, 0.34, 0.02], [x, y, z + 0.07], band);
  discZ(p, 0.13, 0.04, [x, y, z + 0.08], MUSTARD);
}

/**
 * The barracks: a long log cabin on a stone plinth, wooden and light logs in turn with notched
 * corners, a coral tiled roof with plank gables, the town's pennant waving on a pole on the ridge.
 * A teal door under a mustard plaque with two crossed toy swords, a window with open teal shutters
 * on the left, a lantern on a bracket by the door (lit while the barracks is on the road). On the
 * right two round shields, coral and teal, hang on the wall over a rack of four toy wooden swords.
 * A stone step and a cobbled square in front where the soldiers line up, and a wooden coin box with
 * mustard bands at the left whose lid opens on a heap of coins.
 */
export function createCityBarracks(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_barracks';
  const kit = new Kit('city_barracks', skin);
  const p = kit.part('barracks', root);
  const g = kit.part('barracksGlass', root);
  // the plinth, the logs, the notched corners, the beam under the eave
  p.box([3.92, 0.14, 1.98], [0, 0.07, -0.5], STONE);
  p.box([3.96, 0.05, 2.02], [0, 0.165, -0.5], STONE_LIGHT);
  const lh = BR_WALL / LOGS;
  for (let i = 0; i < LOGS; i++) {
    const y = BR_Y0 + lh * (i + 0.5);
    p.box([3.6, lh, 1.7], [0, y, BR_Z], i % 2 ? PLANK : WOOD);
    for (const sx of [-1, 1]) for (const z of [BR_FZ, BR_Z * 2 - BR_FZ]) p.box([0.22, lh - 0.01, 0.22], [sx * 1.8, y, z], i % 2 ? WOOD_DARK : LOG_END);
  }
  p.box([3.76, 0.1, 1.86], [0, BR_Y0 + BR_WALL + 0.05, BR_Z], WOOD_DARK);
  // the coral roof, plank gables, the ridge
  roofAlongX(p, 1.05, 0.8, BR_ROOF, BR_Z, 4.0, [CORAL, CORAL_LIGHT], 4);
  const RIDGE = BR_ROOF + 0.87;
  p.box([4.06, 0.14, 0.22], [0, RIDGE, BR_Z], CORAL_DARK);
  for (const sx of [-1, 1]) gableX(p, 0.98, 0.76, BR_ROOF, sx * 1.75, 0.1, PLANK, 6, BR_Z);
  // the flagpole on the ridge's left end
  const POLE_X = -1.35;
  const POLE_TOP = RIDGE + 1.05;
  p.box([0.16, 0.1, 0.16], [POLE_X, RIDGE + 0.1, BR_Z], WOOD_DARK);
  p.box([0.05, POLE_TOP - RIDGE, 0.05], [POLE_X, (POLE_TOP + RIDGE) / 2, BR_Z], STEEL);
  p.box([0.11, 0.11, 0.11], [POLE_X, POLE_TOP + 0.04, BR_Z], MUSTARD);
  // the door, the step, the plaque with two crossed swords over it
  doorZ(p, 0, BR_FZ, 0.68, 1.05, BR_Y0, TEAL, MINT, WOOD_DARK);
  p.box([0.96, 0.1, 0.3], [0, 0.05, BR_FZ + 0.2], STONE_LIGHT);
  discZ(p, 0.4, 0.05, [0, 1.56, BR_FZ + 0.03], MUSTARD);
  discZ(p, 0.32, 0.03, [0, 1.56, BR_FZ + 0.06], MUSTARD_DARK);
  for (const s of [-1, 1]) {
    p.box([0.05, 0.36, 0.03], [0, 1.56, BR_FZ + 0.09], SWORD, [0, 0, s * 0.75]);
    p.box([0.12, 0.035, 0.04], [s * 0.1, 1.46, BR_FZ + 0.1], WOOD_DARK, [0, 0, s * 0.75]);
  }
  // the window with open shutters on the left, a window on each end
  windowZ(p, g, -1.05, 1.0, BR_FZ, 0.46, 0.46, TEAL);
  for (const s of [-1, 1]) {
    p.box([0.22, 0.58, 0.04], [-1.05 + s * 0.42, 1.0, BR_FZ + 0.03], TEAL);
    for (const y of [0.86, 1.14]) p.box([0.14, 0.04, 0.02], [-1.05 + s * 0.42, y, BR_FZ + 0.055], MINT);
  }
  for (const sx of [-1, 1]) windowX(p, g, sx * 1.8, 1.0, BR_Z, 0.46, 0.46, TEAL, sx);
  // two shields on the wall at the right, the sword rack under them
  shield(p, 1.0, 1.26, BR_FZ, CORAL, CREAM);
  shield(p, 1.45, 1.26, BR_FZ, TEAL, CREAM);
  const RZ = BR_FZ + 0.2;
  for (const x of [0.82, 1.64]) p.box([0.07, 0.8, 0.07], [x, 0.4, RZ], WOOD_DARK);
  p.box([0.9, 0.07, 0.28], [1.23, 0.1, RZ], WOOD);
  p.box([0.9, 0.06, 0.05], [1.23, 0.52, RZ + 0.06], WOOD);
  p.box([0.92, 0.05, 0.05], [1.23, 0.79, RZ], WOOD_DARK);
  for (let i = 0; i < 4; i++) sword(p, 0.95 + i * 0.18, 0.15, RZ);
  // the lantern's frame on a bracket right of the door
  const LX = 0.56;
  const LY = 1.33;
  const LZ = BR_FZ + 0.17;
  p.box([0.04, 0.04, 0.18], [LX, LY + 0.14, BR_FZ + 0.09], CHARCOAL);
  p.box([0.16, 0.04, 0.16], [LX, LY + 0.12, LZ], CHARCOAL);
  p.box([0.09, 0.04, 0.09], [LX, LY + 0.16, LZ], CHARCOAL);
  p.box([0.14, 0.04, 0.14], [LX, LY - 0.12, LZ], CHARCOAL);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.022, 0.2, 0.022], [LX + sx * 0.055, LY, LZ + sz * 0.055], CHARCOAL);
  // the cobbled square where the soldiers line up
  cobbles(p, -1.25, 1.25, 0.66, 1.46, 0, 0.3, 0.04, 7);
  // the coin box: wood, mustard bands, a lock
  const [cx, cy, cz] = BIG1.city_barracks.gift;
  p.box([0.38, 0.22, 0.26], [cx, cy + 0.11, cz], WOOD);
  for (const y of [0.05, 0.16]) p.box([0.39, 0.035, 0.27], [cx, cy + y, cz], MUSTARD);
  p.box([0.07, 0.08, 0.02], [cx, cy + 0.16, cz + 0.14], MUSTARD_DARK);
  p.done();
  const panes = glass(skin);
  for (const m of g.done()) m.material = panes.mat;

  // the lantern's glass
  const lantern = signGlow(skin, '#ffd98a', 0.35, '#5e4a36');
  glassPart(kit, 'lantern', root, lantern, (q) => q.box([0.09, 0.18, 0.09], [LX, LY, LZ], { c: '#ffd98a', glow: true }));

  // the lid on its back hinge, and the coins under it (the gift)
  const lid = new THREE.Group();
  lid.position.set(cx, cy + 0.22, cz - 0.13);
  root.add(lid);
  kit.part('lid', lid).box([0.4, 0.06, 0.28], [0, 0.03, 0.14], WOOD_DARK).box([0.41, 0.03, 0.06], [0, 0.03, 0.23], MUSTARD).done();
  const coins = new THREE.Group();
  coins.position.set(cx, cy + 0.22, cz);
  root.add(coins);
  const c = kit.part('coins', coins);
  c.box([0.32, 0.05, 0.2], [0, 0.0, 0], MUSTARD);
  for (const [x, z, y] of [[-0.08, 0.02, 0.04], [0.07, -0.03, 0.04], [0.0, 0.03, 0.07], [0.09, 0.05, 0.03]] as const) octagon(c, 0.1, 0.025, y, WARM, x, z);
  c.box([0.1, 0.1, 0.025], [-0.05, 0.09, -0.04], WARM, [0, 0.3, 0]);
  c.done();

  const flag = pennant(kit, root, [POLE_X + 0.025, POLE_TOP - 0.18, BR_Z]);
  markShadows(root);
  let open = -1;
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const night = nightOf(k);
      panes.set(town.joined, night);
      lantern.set(town.joined, night);
      flag.update(dt, k, town.joined);
      const want = town.gift ? 1 : 0;
      open = open < 0 ? want : open + (want - open) * Math.min(1, dt * 3);
      lid.rotation.x = -1.9 * open;
      coins.visible = open > 0.3;
    },
  };
}

// ─── the post office ────────────────────────────────────────────────────────

const PO_Y0 = 0.12;
const PO_FZ = -0.02;
const PO_TOP = 2.15;
const NOOK_X = BIG1.city_post.worker[0];
const NOOK_W = 1.0;
const NOOK_TOP = 1.9;
const NOOK_BACK = -0.62;
const PO_COUNTER_Y = 0.92;

/** A letter in an envelope, the post office's sign (11 × 8). */
const ENVELOPE_PIC = ['ooooooooooo', 'oFeeeeeeeFo', 'oeFeeeeeFeo', 'oeeFeeeFeeo', 'oeeeFrFeeeo', 'oeeeerreeeo', 'oeeeeeeeeeo', 'ooooooooooo'];
const ENVELOPE_PAL: Record<string, Paint> = { o: BLUE_DARK, F: BLUE, e: LETTER, r: CORAL };

/** A white paper plane, nose towards +X, its middle at the group's origin. */
function paperPlane(p: PartBuilder): void {
  p.box([0.4, 0.07, 0.02], [0, -0.03, 0], LETTER);
  for (const s of [-1, 1]) {
    p.box([0.4, 0.016, 0.07], [0, 0.0, s * 0.045], LETTER, [s * 0.12, 0, 0]);
    p.box([0.3, 0.016, 0.07], [-0.05, 0.01, s * 0.11], LETTER, [s * 0.12, 0, 0]);
    p.box([0.18, 0.016, 0.06], [-0.11, 0.018, s * 0.17], LETTER, [s * 0.12, 0, 0]);
  }
  p.box([0.08, 0.04, 0.03], [-0.17, 0.02, 0], BLUE);
}

/**
 * The post office: a narrow blue house on a stone plinth with cream corners and cornice, a mustard
 * tiled roof with blue gables, a mustard sign printed with a sealed envelope on the roof and a white
 * paper plane turning on a vane at the ridge's end. On the left a counter window under a blue-and-
 * cream striped awning: behind it, where the postman stands, a lit wall of pigeonholes with letters
 * in them; in front a cream counter with blue panels and a wooden top, a parcel and a stack of
 * letters on it. On the right a teal door, a lit window, and before them a big coral letter box with
 * a slot and a mustard flag that springs up, a letter peeking from the slot, when mail waits.
 */
export function createCityPost(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_post';
  const kit = new Kit('city_post', skin);
  const p = kit.part('post', root);
  const g = kit.part('postGlass', root);
  const wallH = PO_TOP - PO_Y0;
  const wallY = PO_Y0 + wallH / 2;
  const nx0 = NOOK_X - NOOK_W / 2;
  const nx1 = NOOK_X + NOOK_W / 2;
  const frontD = PO_FZ - NOOK_BACK;
  const frontZ = (PO_FZ + NOOK_BACK) / 2;
  // the plinth, the back wall, the two front blocks round the nook, the lintel over it
  p.box([2.96, PO_Y0, 0.98], [0, PO_Y0 / 2, -0.5], STONE);
  p.box([2.8, wallH, NOOK_BACK + 0.98], [0, wallY, (-0.98 + NOOK_BACK) / 2], BLUE);
  p.box([nx0 + 1.4, wallH, frontD], [(nx0 - 1.4) / 2, wallY, frontZ], BLUE);
  p.box([1.4 - nx1, wallH, frontD], [(1.4 + nx1) / 2, wallY, frontZ], BLUE);
  p.box([NOOK_W, PO_TOP - NOOK_TOP, frontD], [NOOK_X, (PO_TOP + NOOK_TOP) / 2, frontZ], BLUE);
  p.box([2.84, 0.12, 1.0], [0, PO_Y0 + 0.06, -0.5], BLUE_DARK);
  // cream corners, posts by the nook, the cornice
  for (const sx of [-1, 1]) for (const z of [PO_FZ, -0.98]) p.box([0.12, wallH, 0.12], [sx * 1.4, wallY, z], CREAM);
  for (const x of [nx0 - 0.04, nx1 + 0.04]) p.box([0.08, NOOK_TOP - PO_Y0, 0.08], [x, (NOOK_TOP + PO_Y0) / 2, PO_FZ + 0.01], CREAM);
  p.box([2.96, 0.1, 1.04], [0, PO_TOP + 0.05, -0.5], CREAM);
  // the mustard roof, blue gables, the ridge
  const R0 = PO_TOP + 0.1;
  roofAlongX(p, 0.62, 0.44, R0, -0.5, 3.04, [MUSTARD, MUSTARD_DARK], 2);
  const RIDGE = R0 + 0.5;
  p.box([3.1, 0.12, 0.2], [0, RIDGE, -0.5], MUSTARD_DARK);
  for (const sx of [-1, 1]) gableX(p, 0.56, 0.42, R0, sx * 1.42, 0.1, BLUE, 5, -0.5);
  // the sign on the roof: a mustard board with blue trims and an envelope
  const SY = RIDGE + 0.3;
  const SZ = -0.3;
  for (const sx of [-1, 1]) p.box([0.06, 0.4, 0.06], [sx * 0.36, SY - 0.4, SZ - 0.02], CHARCOAL);
  p.box([1.0, 0.56, 0.08], [0, SY, SZ], MUSTARD);
  for (const s of [-1, 1]) p.box([1.08, 0.06, 0.1], [0, SY + s * 0.29, SZ], BLUE_DARK);
  p.pixels(ENVELOPE_PIC, ENVELOPE_PAL, [-0.2475, SY + 0.18, SZ + 0.04], 0.045, 0.03);
  // the vane's pole at the ridge's right end
  const VX = 1.22;
  p.box([0.04, 0.5, 0.04], [VX, RIDGE + 0.3, -0.5], STEEL_DARK);
  p.box([0.1, 0.06, 0.1], [VX, RIDGE + 0.08, -0.5], CHARCOAL);
  // in the nook: the lit wall of pigeonholes with letters
  g.box([NOOK_W - 0.04, NOOK_TOP - PO_Y0 - 0.5, 0.03], [NOOK_X, (NOOK_TOP + PO_Y0 + 0.5) / 2, NOOK_BACK + 0.015], GLOW);
  for (const y of [1.08, 1.36, 1.64]) p.box([NOOK_W - 0.04, 0.035, 0.12], [NOOK_X, y, NOOK_BACK + 0.06], WOOD);
  for (const dx of [-0.24, 0, 0.24]) p.box([0.03, 0.62, 0.12], [NOOK_X + dx, 1.36, NOOK_BACK + 0.06], WOOD);
  const letters = [LETTER, PINK, CREAM, BLUE_LIGHT, LETTER, MINT];
  [[-0.36, 1.1], [-0.1, 1.1], [0.37, 1.1], [-0.36, 1.38], [0.12, 1.38], [-0.12, 1.66], [0.36, 1.66]].forEach(([dx, y], i) => {
    p.box([0.15, 0.1, 0.05], [NOOK_X + dx, y + 0.06, NOOK_BACK + 0.07], letters[i % letters.length], [0, 0, i % 2 ? 0.12 : -0.08]);
  });
  // the counter before the nook, a parcel and letters on it
  const CZ = 0.1;
  p.box([NOOK_W + 0.1, PO_COUNTER_Y - 0.06 - PO_Y0, 0.3], [NOOK_X, (PO_COUNTER_Y - 0.06 + PO_Y0) / 2, CZ], CREAM);
  for (const s of [-1, 1]) p.box([0.42, 0.42, 0.03], [NOOK_X + s * 0.26, PO_Y0 + 0.38, CZ + 0.155], BLUE);
  p.box([NOOK_W + 0.18, 0.06, 0.38], [NOOK_X, PO_COUNTER_Y - 0.03, CZ + 0.01], WOOD);
  p.box([0.26, 0.18, 0.2], [NOOK_X - 0.3, PO_COUNTER_Y + 0.09, CZ], PLANK);
  p.box([0.27, 0.035, 0.21], [NOOK_X - 0.3, PO_COUNTER_Y + 0.09, CZ], MUSTARD);
  p.box([0.035, 0.185, 0.21], [NOOK_X - 0.3, PO_COUNTER_Y + 0.09, CZ], MUSTARD);
  for (let i = 0; i < 3; i++) p.box([0.18, 0.025, 0.13], [NOOK_X + 0.28, PO_COUNTER_Y + 0.013 + i * 0.026, CZ], i % 2 ? PINK : LETTER, [0, i * 0.2 - 0.2, 0]);
  // the striped awning over the counter window
  const AW = 6;
  const aA = Math.atan2(0.16, 0.34);
  const aL = Math.hypot(0.16, 0.34);
  for (let i = 0; i < AW; i++) {
    const x = nx0 - 0.06 + (i + 0.5) * ((NOOK_W + 0.12) / AW);
    const c = i % 2 ? CREAM : BLUE;
    p.box([(NOOK_W + 0.12) / AW, 0.05, aL], [x, NOOK_TOP + 0.13, PO_FZ + 0.17], c, [aA, 0, 0]);
    p.box([(NOOK_W + 0.12) / AW - 0.03, 0.09, 0.04], [x, NOOK_TOP + 0.01, PO_FZ + 0.34], c);
  }
  // the door and the window on the right
  doorZ(p, 0.3, PO_FZ, 0.5, 1.0, PO_Y0, TEAL, MINT, CREAM);
  windowZ(p, g, 1.0, 1.32, PO_FZ, 0.36, 0.44, CREAM);
  // the letter box: a coral pillar on a dark foot, a stepped top, a slot, a cream plate with an envelope
  const [bx, by, bz] = BIG1.city_post.gift;
  p.box([0.46, 0.06, 0.4], [bx, by + 0.03, bz], CHARCOAL);
  p.box([0.38, 0.78, 0.32], [bx, by + 0.45, bz], CORAL);
  p.box([0.4, 0.05, 0.34], [bx, by + 0.18, bz], CORAL_DARK);
  p.box([0.42, 0.06, 0.36], [bx, by + 0.87, bz], CORAL_DARK);
  p.box([0.34, 0.07, 0.28], [bx, by + 0.935, bz], CORAL);
  p.box([0.22, 0.05, 0.18], [bx, by + 0.995, bz], CORAL_LIGHT);
  p.box([0.3, 0.035, 0.04], [bx, by + 0.765, bz + 0.17], CREAM);
  p.box([0.24, 0.04, 0.02], [bx, by + 0.72, bz + 0.165], INK);
  p.box([0.22, 0.16, 0.02], [bx, by + 0.47, bz + 0.165], CREAM);
  for (const s of [-1, 1]) p.box([0.12, 0.022, 0.02], [bx + s * 0.05, by + 0.5, bz + 0.177], BLUE, [0, 0, s * 0.55]);
  p.box([0.06, 0.06, 0.03], [bx + 0.2, by + 0.55, bz], CHARCOAL);
  p.done();
  const panes = glass(skin);
  for (const m of g.done()) m.material = panes.mat;

  // the flag on the letter box's side: up when mail waits, lying back when not
  const flag = new THREE.Group();
  flag.position.set(bx + 0.22, by + 0.55, bz);
  root.add(flag);
  kit.part('boxFlag', flag).box([0.035, 0.4, 0.035], [0, 0.18, 0], CHARCOAL).box([0.04, 0.16, 0.22], [0, 0.32, 0.1], MUSTARD).done();
  // the letter peeking from the slot
  const letter = new THREE.Group();
  letter.position.set(bx, by + 0.72, bz + 0.165);
  root.add(letter);
  kit.part('letter', letter).box([0.2, 0.13, 0.025], [0, 0.04, 0], LETTER, [-0.2, 0, 0.08]).box([0.05, 0.05, 0.03], [0.02, 0.06, 0.01], CORAL, [-0.2, 0, 0]).done();
  // the paper plane on the vane
  const vane = new THREE.Group();
  vane.position.set(VX, RIDGE + 0.6, -0.5);
  root.add(vane);
  const v = kit.part('plane', vane);
  paperPlane(v);
  v.done();

  markShadows(root);
  let up = -1;
  let t = 0;
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      panes.set(town.joined && !!town.staffed, nightOf(k));
      const want = town.gift ? 1 : 0;
      up = up < 0 ? want : up + (want - up) * Math.min(1, dt * 4);
      flag.rotation.x = -(1 - up) * (Math.PI / 2);
      letter.visible = up > 0.5;
      if (!town.joined) return;
      t += dt;
      letter.position.y = by + 0.72 + 0.015 * Math.sin(t * 3);
      vane.rotation.y = 0.5 + 0.6 * Math.sin(t * 0.4);
      vane.position.y = RIDGE + 0.6 + 0.02 * Math.sin(t * 1.7);
    },
  };
}

// ─── the hospital ───────────────────────────────────────────────────────────

const HO_Y0 = 0.19;
const HO_FZ = 0.3;
const HO_Z = -0.55;
const HO_TOP = 2.14;
const DOOR_TOP = 1.56;

/** A coral heart, the hospital's sign (9 × 8). */
const HEART_PIC = ['.HH...HH.', 'HHHH.HHHH', 'HHHHHHHHH', 'HHHHHHHHH', '.HHHHHHH.', '..HHHHH..', '...HHH...', '....H....'];

/**
 * The hospital: a white two-storey house on a stone plinth with teal corner pilasters, a mint skirting
 * and band, a teal-and-mint tiled roof with white gables, and on the roof's front a round white sign
 * with a teal rim and a big coral heart that glows while the doctor is in. In the middle an open
 * doorway, warm and lit, under a short teal hood, where the doctor stands on a wide stone step; teal
 * windows on both floors light up while the hospital is open. A cobble path, a mint bench by the
 * wall on the left and a potted bush on the right.
 */
export function createCityHospital(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_hospital';
  const kit = new Kit('city_hospital', skin);
  const p = kit.part('hospital', root);
  const g = kit.part('hospitalGlass', root);
  const wallH = HO_TOP - HO_Y0;
  // the plinth, the walls, the mint skirting and band, the pilasters, the cornice
  p.box([2.92, 0.14, 1.98], [0, 0.07, -0.5], STONE);
  p.box([2.96, 0.05, 2.02], [0, 0.165, -0.5], STONE_LIGHT);
  p.box([2.7, wallH, 1.7], [0, HO_Y0 + wallH / 2, HO_Z], WHITE);
  p.box([2.74, 0.14, 1.74], [0, HO_Y0 + 0.07, HO_Z], MINT);
  p.box([2.74, 0.06, 1.74], [0, 1.3, HO_Z], MINT);
  for (const sx of [-1, 1]) for (const z of [HO_FZ, HO_Z * 2 - HO_FZ]) p.box([0.16, wallH, 0.16], [sx * 1.35, HO_Y0 + wallH / 2, z], TEAL);
  p.box([2.86, 0.1, 1.86], [0, HO_TOP + 0.05, HO_Z], TEAL_DARK);
  // the teal roof, white gables, the ridge
  const R0 = HO_TOP + 0.1;
  roofAlongX(p, 1.05, 0.76, R0, HO_Z, 3.04, [TEAL, MINT], 4);
  const RIDGE = R0 + 0.83;
  p.box([3.1, 0.14, 0.22], [0, RIDGE, HO_Z], TEAL_DARK);
  for (const sx of [-1, 1]) gableX(p, 0.98, 0.72, R0, sx * 1.3, 0.1, WHITE, 6, HO_Z);
  // the heart sign on the roof's front: a teal rim, a white face (the heart is its own glowing part)
  const SY = RIDGE + 0.12;
  const SZ = -0.12;
  for (const sx of [-1, 1]) p.box([0.07, 0.6, 0.07], [sx * 0.24, SY - 0.42, SZ - 0.06], CHARCOAL);
  discZ(p, 0.84, 0.06, [0, SY, SZ - 0.05], TEAL);
  discZ(p, 0.72, 0.05, [0, SY, SZ], WHITE);
  // the doorway: lit inside, a teal frame, a short hood, a wide step and a cobble path
  g.box([0.66, DOOR_TOP - HO_Y0, 0.03], [0, (DOOR_TOP + HO_Y0) / 2, HO_FZ + 0.015], GLOW);
  p.box([0.86, 0.09, 0.1], [0, DOOR_TOP + 0.045, HO_FZ + 0.05], TEAL);
  for (const s of [-1, 1]) p.box([0.1, DOOR_TOP - HO_Y0, 0.1], [s * 0.38, (DOOR_TOP + HO_Y0) / 2, HO_FZ + 0.05], TEAL);
  p.box([1.0, 0.07, 0.24], [0, 1.82, HO_FZ + 0.12], TEAL, [0.35, 0, 0]);
  p.box([1.02, 0.05, 0.05], [0, 1.77, HO_FZ + 0.24], TEAL_DARK);
  for (const s of [-1, 1]) p.box([0.05, 0.16, 0.2], [s * 0.46, 1.72, HO_FZ + 0.1], TEAL_DARK);
  p.box([1.1, 0.12, 0.42], [0, 0.06, HO_FZ + 0.25], STONE_LIGHT);
  cobbles(p, -0.42, 0.42, 0.76, 1.48, 0, 0.3, 0.05, 4);
  // windows: two floors either side, one on each end
  for (const sx of [-1, 1]) {
    for (const y of [0.88, 1.7]) windowZ(p, g, sx * 0.88, y, HO_FZ, 0.4, 0.4, TEAL);
    windowX(p, g, sx * 1.35, 1.0, HO_Z, 0.44, 0.44, TEAL, sx);
  }
  // the bench by the wall on the left, a potted bush on the right
  const BX = -0.88;
  const BZ = HO_FZ + 0.3;
  for (const sx of [-1, 1]) {
    p.box([0.06, 0.32, 0.06], [BX + sx * 0.36, 0.16, BZ + 0.08], WOOD_DARK);
    p.box([0.06, 0.6, 0.06], [BX + sx * 0.36, 0.3, BZ - 0.12], WOOD_DARK);
  }
  p.box([0.86, 0.06, 0.3], [BX, 0.34, BZ - 0.02], MINT);
  p.box([0.86, 0.16, 0.05], [BX, 0.54, BZ - 0.14], MINT, [-0.15, 0, 0]);
  pottedBush(p, 0.95, 0.85, 0.9);
  p.done();
  const panes = glass(skin);
  for (const m of g.done()) m.material = panes.mat;

  // the heart: a sign that glows while the hospital is open
  const heart = signGlow(skin, CORAL, 0.4);
  glassPart(kit, 'heart', root, heart, (q) => q.pixels(HEART_PIC, { H: CORAL }, [-0.2475, SY + 0.22, SZ + 0.025], 0.055, 0.03));

  markShadows(root);
  return {
    root,
    update(_dt, k) {
      const town = townOf(k);
      const open = town.joined && !!town.staffed;
      const night = nightOf(k);
      panes.set(open, night);
      heart.set(open, night);
    },
  };
}
