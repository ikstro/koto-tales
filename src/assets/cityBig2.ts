/**
 * The big town's services, part two (DESIGN.md «Town»): toys from the same box as the hall and the
 * shop (city.ts, cityWork.ts). The railway halt, a raised cream-tiled platform under a teal-and-mint
 * canopy on posts with a round clock hanging from it, a little cream station house with a coral roof
 * at its left end, a bench and suitcases, rails on wooden sleepers before it and a toy steam train on
 * them: a coral engine with a teal cab, a mustard funnel and dome and a cowcatcher, and an open teal
 * carriage with coral rims and benches; a low boarding edge with a mustard line on the free row. The
 * school, a mustard house under a blue roof with a cream belfry and a brass bell on the ridge, a
 * recessed doorway, flower boxes, and a slate board on an easel with a chalk circle, triangle and
 * square. The fire station, a red hall with a wide gate where a toy fire engine's nose shows, a
 * helmet badge over it, lanterns either side, a hose tower with a brass bell and a hose reel. The
 * theatre, an open stage under a cream arch with a row of bulbs and two masks (a smiling one and a
 * surprised one), coral curtains, footlights, a painted backdrop of hills and a sun, four cushions
 * before it. Origin at the floor centre of the footprint, front towards +Z; static pieces merged by
 * the Kit, a part only per moving piece; glow materials only, no lights.
 *
 * `BuildingTick.town` is read through `townOf` (assets/city.ts), so the kit sprite and the preview
 * look alive: not `joined`, everything sleeps (dark, still); `staffed` lights the school's windows
 * and swings its bell, lights the fire station's lamps; `away` sends the train off along the rails
 * and back; `show` opens the curtains and runs the theatre's lights; `light` at night makes windows,
 * lamps and bulbs glow a little more.
 */
import * as THREE from 'three';
import type { Skin } from '../contracts';
import type { BuildingModel } from './buildings';
import { Kit, type Paint, type PartBuilder, type V3 } from './parts/kit';
import { CHARCOAL, CORAL, CORAL_DARK, CREAM, INK, MINT, MUSTARD, STEEL, STEEL_DARK, TEAL, WARM, WOOD, WOOD_DARK, markShadows, octagon, ownGlow, setGlow } from './buildingParts';
import {
  BLUE, BLUE_DARK, BLUE_LIGHT, CORAL_LIGHT, GREEN, GREEN_DARK, GREEN_LIGHT, MUSTARD_DARK, PINK, STONE, STONE_LIGHT, TEAL_DARK, WALL,
  chimneySmoke, discZ, doorZ, flowerBox, gableX, glassPart, roofAlongX, townOf, windowX, windowZ,
} from './city';

type P3 = readonly [number, number, number];

const PAVE = '#f3dfae';
const BALLAST = '#c9b48e';
const PLANK = '#a8743d';
const SLATE = '#35524a';
const SKY = '#9fdcff';
const BRASS = '#f2c13a';
const FIRE = '#e8463a';
const FIRE_WALL = '#cf4434';
const FIRE_WALL_DARK = '#a8382b';
const WINDSCREEN = '#bfe6f5';
const SLATE_ROOF = '#5f6670';
const GLOW: Paint = { c: '#ffe08a', glow: true };

const PANE_NIGHT = new THREE.Color('#ffbd57');
const PANE_OFF = new THREE.Color('#4d6478');
const BULB_OFF = new THREE.Color('#6b5a48');
const BULB_DIM = new THREE.Color('#c9a66a');

/** Where the people stand, in each model's own space (origin at the footprint's floor centre, front +Z). */
export const BIG2 = {
  /** Where the party boards the train: on the boarding edge of the free row, before the carriage. */
  city_station: { board: [-1.0, 0.06, 0.82] },
  /** The teacher in the doorway. */
  city_school: { worker: [0, 0.1, 0.24] },
  /** The fireman on the free row, right of the engine's gate. */
  city_fire: { worker: [0.85, 0.03, 0.72] },
  /** The actor on the stage while a show is on, by the stage's corner otherwise (the curtains are shut); four cushions before the stage for those who watch. */
  city_theatre: { worker: [0, 0.45, -0.2], wait: [-1.78, 0.03, 1.0], seats: [[-1.2, 0.05, 1.05], [-0.4, 0.05, 1.05], [0.4, 0.05, 1.05], [1.2, 0.05, 1.05]] },
} as const satisfies Record<string, { worker?: P3; wait?: P3; board?: P3; seats?: readonly P3[] }>;

// ─── shared bits ────────────────────────────────────────────────────────────

/** A pane or lamp with its own glow: dark when off; on, warm and stronger at night, a little more on a lit road. */
interface Pane {
  mat: THREE.MeshStandardMaterial;
  set(on: boolean, night: number, light?: boolean): void;
}

function pane(skin: Skin, hex = '#ffe08a', base = 0.3, off = PANE_OFF): Pane {
  const mat = ownGlow(skin, hex);
  const day = new THREE.Color(hex);
  const col = new THREE.Color();
  let last = '';
  return {
    mat,
    set(on, night, light = false) {
      const k = on ? base + (1 - base) * night + (light ? 0.45 * night : 0) : 0;
      const key = on ? `${Math.round(k * 20)}:${Math.round(night * 10)}` : 'off';
      if (key === last) return;
      last = key;
      if (on) setGlow(mat, col.copy(day).lerp(PANE_NIGHT, night * 0.5), k);
      else setGlow(mat, off, 0);
    },
  };
}

/** A barrel lying along x (an octagon of four boxes), `s` across. */
function barrelX(p: PartBuilder, len: number, s: number, at: V3, paint: Paint): void {
  const t = s * 0.4142;
  p.box([len, s, t], at, paint);
  p.box([len, t, s], at, paint);
  p.box([len, s, t], at, paint, [Math.PI / 4, 0, 0]);
  p.box([len, s, t], at, paint, [-Math.PI / 4, 0, 0]);
}

/** A toy bell hanging from `y` (its top) at (x, z): brass steps widening down, a dark clapper. */
function bell(p: PartBuilder, x: number, y: number, z: number, s = 1): void {
  p.box([0.04 * s, 0.06 * s, 0.04 * s], [x, y - 0.03 * s, z], CHARCOAL);
  p.box([0.1 * s, 0.05 * s, 0.1 * s], [x, y - 0.08 * s, z], BRASS);
  p.box([0.17 * s, 0.1 * s, 0.17 * s], [x, y - 0.15 * s, z], BRASS);
  p.box([0.22 * s, 0.08 * s, 0.22 * s], [x, y - 0.24 * s, z], BRASS);
  p.box([0.27 * s, 0.04 * s, 0.27 * s], [x, y - 0.3 * s, z], MUSTARD_DARK);
  p.box([0.05 * s, 0.06 * s, 0.05 * s], [x, y - 0.35 * s, z], CHARCOAL);
}

/** A stepped pyramid roof standing on `y0` at (x, z): `sizes` from the eave up, colours in turn, a mustard knob on top. */
function stepRoof(p: PartBuilder, x: number, y0: number, z: number, sizes: readonly number[], cols: readonly string[], h = 0.1): number {
  sizes.forEach((s, i) => p.box([s, h, s], [x, y0 + h * (i + 0.5), z], cols[i % cols.length]));
  const top = y0 + h * sizes.length;
  p.box([0.1, 0.12, 0.1], [x, top + 0.06, z], MUSTARD);
  return top;
}

// ─── the station ────────────────────────────────────────────────────────────

const ST_PT = 0.32;
const ST_PZ0 = -1.48;
const ST_PZ1 = -0.46;
const RAIL_Z = 0.02;
const RAIL_TOP = 0.17;
const CANOPY_Y = ST_PT + 1.6;
const TRAIN_AWAY = 7;
const TRAIN_MOVE = 1.5;
/** Front wheels that turn as the train rolls: x, radius. */
const WHEELS: readonly (readonly [number, number])[] = [
  [0.72, 0.2],
  [1.2, 0.2],
  [1.98, 0.13],
  [-1.64, 0.15],
  [-0.4, 0.15],
];

/** A train wheel facing +Z centred on `at`: a dark tyre, a coral web, a mustard hub and spoke. */
function wheel(p: PartBuilder, r: number, at: V3): void {
  discZ(p, 2 * r, 0.07, at, CHARCOAL);
  discZ(p, 2 * r * 0.72, 0.075, [at[0], at[1], at[2] + 0.005], CORAL);
  p.box([2 * r * 0.66, 0.05, 0.08], [at[0], at[1], at[2] + 0.01], MUSTARD);
  discZ(p, 2 * r * 0.3, 0.09, [at[0], at[1], at[2] + 0.01], MUSTARD);
}

/**
 * The railway halt (5×3): the platform at the back, the rails and the train in the middle row, the
 * boarding edge on the free row. The train rolls off to the right when the party is `away` and rolls
 * back in from the left; while joined its funnel puffs now and then and the clock goes round.
 */
export function createCityStation(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_station';
  const kit = new Kit('city_station', skin);
  const p = kit.part('station', root);
  const g = kit.part('stationGlass', root);

  // the platform: a stone body with brick lines, cream tiles, a mustard edge line
  const pd = ST_PZ1 - ST_PZ0;
  const pz = (ST_PZ0 + ST_PZ1) / 2;
  p.box([4.96, ST_PT - 0.05, pd], [0, (ST_PT - 0.05) / 2, pz], STONE);
  for (let i = 0; i < 12; i++) p.box([0.4, 0.05, pd], [-2.273 + i * 0.413, ST_PT - 0.025, pz], i % 2 ? CREAM : PAVE);
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < 9; i++) {
      const x = -2.2 + i * 0.55 + (c ? 0.275 : 0);
      if (x > 2.25) continue;
      p.box([0.48, 0.1, 0.02], [x, 0.07 + c * 0.13, ST_PZ1 + 0.005], STONE_LIGHT);
    }
  }
  p.box([4.98, 0.02, 0.08], [0, ST_PT + 0.005, ST_PZ1 - 0.07], MUSTARD);

  // the rails: a gravel bed, wooden sleepers, two steel rails
  p.box([4.98, 0.04, 0.9], [0, 0.02, RAIL_Z], BALLAST);
  for (let i = 0; i < 14; i++) p.box([0.16, 0.06, 0.84], [-2.34 + i * 0.36, 0.07, RAIL_Z], WOOD_DARK);
  for (const s of [-1, 1]) {
    p.box([4.98, 0.02, 0.11], [0, 0.11, RAIL_Z + s * 0.3], STEEL_DARK);
    p.box([4.98, 0.07, 0.06], [0, 0.135, RAIL_Z + s * 0.3], STEEL);
  }

  // the boarding edge on the free row: low cream tiles and a mustard line
  for (let i = 0; i < 10; i++) p.box([0.48, 0.05, 0.56], [-2.235 + i * 0.497, 0.025, 0.8], i % 2 ? CREAM : PAVE);
  p.box([4.96, 0.055, 0.07], [0, 0.0275, 0.55], MUSTARD);

  // the station house at the left end: cream walls, coral corners, a teal door, a lit window, a coral roof
  const HX = -1.8;
  const HZ = -1.0;
  const HW = 1.24;
  const HD = 0.84;
  const HT = ST_PT + 1.22;
  const hf = HZ + HD / 2;
  p.box([HW, HT - ST_PT, HD], [HX, (HT + ST_PT) / 2, HZ], WALL);
  p.box([HW + 0.03, 0.12, HD + 0.03], [HX, ST_PT + 0.06, HZ], TEAL);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.09, HT - ST_PT, 0.09], [HX + sx * HW / 2, (HT + ST_PT) / 2, HZ + sz * HD / 2], CORAL);
  doorZ(p, HX - 0.3, hf, 0.34, 0.8, ST_PT, TEAL, MINT, CORAL_DARK);
  windowZ(p, g, HX + 0.27, ST_PT + 0.7, hf, 0.36, 0.38, CORAL);
  windowX(p, g, HX + HW / 2, ST_PT + 0.7, HZ, 0.34, 0.36, CORAL, 1);
  roofAlongX(p, HD / 2 + 0.14, 0.5, HT, HZ, HW + 0.18, [CORAL, CORAL_LIGHT], 4, HX, 0.1);
  p.box([HW + 0.22, 0.09, 0.12], [HX, HT + 0.55, HZ], CORAL_DARK);
  for (const sx of [-1, 1]) gableX(p, HD / 2, 0.47, HT, HX + sx * (HW / 2 - 0.04), 0.08, WALL, 6, HZ);

  // the canopy over the rest of the platform: teal posts, a teal-and-mint roof, a scalloped edge
  const CX0 = -1.06;
  const CX1 = 2.44;
  const ccx = (CX0 + CX1) / 2;
  const cw = CX1 - CX0;
  const czF = -0.6;
  const czB = -1.36;
  for (const x of [-0.92, 0.82, 2.3]) {
    for (const z of [czF, czB]) {
      p.box([0.09, CANOPY_Y - ST_PT, 0.09], [x, (CANOPY_Y + ST_PT) / 2, z], TEAL_DARK);
      p.box([0.16, 0.06, 0.16], [x, ST_PT + 0.03, z], MUSTARD);
      p.box([0.15, 0.06, 0.15], [x, CANOPY_Y - 0.06, z], MUSTARD);
    }
  }
  for (const z of [czF, czB]) p.box([cw, 0.1, 0.1], [ccx, CANOPY_Y, z], TEAL_DARK);
  roofAlongX(p, 0.62, 0.22, CANOPY_Y + 0.05, (czF + czB) / 2, cw + 0.1, [TEAL, MINT], 4, ccx, 0.07);
  p.box([cw + 0.14, 0.06, 0.1], [ccx, CANOPY_Y + 0.33, (czF + czB) / 2], MUSTARD);
  const TABS = 14;
  for (let i = 0; i < TABS; i++) {
    p.box([cw / TABS - 0.03, 0.1, 0.03], [CX0 + 0.05 + (i + 0.5) * (cw / TABS), CANOPY_Y - 0.01, czF + 0.27], i % 2 ? CREAM : MUSTARD);
  }

  // a bench, two suitcases, a flower tub, the hanging lamp
  const BX = 1.55;
  const BZ = -1.12;
  p.box([0.8, 0.06, 0.26], [BX, ST_PT + 0.28, BZ], WOOD);
  p.box([0.8, 0.2, 0.05], [BX, ST_PT + 0.46, BZ - 0.13], WOOD);
  for (const sx of [-1, 1]) p.box([0.06, 0.28, 0.24], [BX + sx * 0.33, ST_PT + 0.14, BZ], MUSTARD);
  p.box([0.34, 0.24, 0.14], [0.35, ST_PT + 0.12, -1.1], MUSTARD);
  p.box([0.12, 0.04, 0.03], [0.35, ST_PT + 0.26, -1.1], WOOD_DARK);
  p.box([0.26, 0.2, 0.12], [0.62, ST_PT + 0.1, -1.18], TEAL);
  p.box([0.27, 0.04, 0.13], [0.62, ST_PT + 0.1, -1.18], CREAM);
  p.box([0.3, 0.2, 0.3], [2.18, ST_PT + 0.1, -1.18], CORAL);
  p.box([0.32, 0.12, 0.32], [2.18, ST_PT + 0.26, -1.18], GREEN);
  for (const [dx, dz, c] of [[-0.07, 0.06, PINK], [0.08, -0.04, WARM], [0.02, 0.1, CREAM]] as const) p.box([0.08, 0.08, 0.08], [2.18 + dx, ST_PT + 0.35, -1.18 + dz], c);
  const LX = BX;
  const LZ = -0.98;
  p.box([0.02, 0.3, 0.02], [LX, CANOPY_Y - 0.1, LZ], CHARCOAL);
  p.box([0.22, 0.07, 0.22], [LX, CANOPY_Y - 0.27, LZ], MUSTARD);
  g.box([0.12, 0.1, 0.12], [LX, CANOPY_Y - 0.35, LZ], GLOW);

  // the clock's hangers
  const CLX = -0.1;
  for (const sx of [-1, 1]) p.box([0.025, 0.2, 0.025], [CLX + sx * 0.12, CANOPY_Y - 0.13, czF], CHARCOAL);
  p.done();
  const panes = pane(skin);
  for (const m of g.done()) m.material = panes.mat;

  // the round clock, leaning back a little to face the camera; its two hands
  const clock = new THREE.Group();
  clock.position.set(CLX, CANOPY_Y - 0.44, czF + 0.02);
  clock.rotation.x = -0.28;
  root.add(clock);
  const c = kit.part('clock', clock);
  discZ(c, 0.52, 0.08, [0, 0, 0], MUSTARD);
  discZ(c, 0.43, 0.03, [0, 0, 0.045], CREAM);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const big = i % 3 === 0;
    c.box([big ? 0.035 : 0.025, big ? 0.07 : 0.035, 0.02], [Math.sin(a) * 0.165, Math.cos(a) * 0.165, 0.065], CHARCOAL, [0, 0, -a]);
  }
  c.box([0.05, 0.05, 0.03], [0, 0, 0.1], MUSTARD_DARK);
  c.done();
  const hand = (name: string, len: number, w: number, z: number, start: number): THREE.Group => {
    const h = new THREE.Group();
    h.position.z = z;
    h.rotation.z = start;
    clock.add(h);
    kit.part(name, h).box([w, len, 0.015], [0, len / 2 - 0.02, 0], CHARCOAL).done();
    return h;
  };
  const minute = hand('minute', 0.17, 0.025, 0.07, -Math.PI / 3);
  const hour = hand('hour', 0.12, 0.035, 0.082, Math.PI / 3);

  // the train
  const train = new THREE.Group();
  root.add(train);
  const t = kit.part('train', train);
  const tg = kit.part('trainGlass', train);
  const R = RAIL_TOP;
  const Z = RAIL_Z;
  // the engine: chassis, cab, boiler with bands, smokebox, funnel, dome, buffers and cowcatcher
  t.box([2.0, 0.14, 0.6], [1.32, R + 0.25, Z], CHARCOAL);
  t.box([0.66, 0.82, 0.8], [0.62, R + 0.73, Z], TEAL);
  t.box([0.68, 0.08, 0.82], [0.62, R + 0.5, Z], MINT);
  t.box([0.8, 0.08, 0.94], [0.62, R + 1.18, Z], CORAL);
  t.box([0.6, 0.06, 0.7], [0.62, R + 1.25, Z], CORAL_DARK);
  for (const s of [-1, 1]) {
    tg.box([0.32, 0.26, 0.02], [0.62, R + 0.88, Z + s * 0.405], GLOW);
    t.box([0.42, 0.05, 0.03], [0.62, R + 1.035, Z + s * 0.41], MUSTARD);
    t.box([0.42, 0.05, 0.03], [0.62, R + 0.725, Z + s * 0.41], MUSTARD);
  }
  barrelX(t, 1.2, 0.56, [1.55, R + 0.62, Z], CORAL);
  for (const x of [1.08, 1.6, 2.04]) barrelX(t, 0.06, 0.6, [x, R + 0.62, Z], MUSTARD);
  barrelX(t, 0.16, 0.6, [2.2, R + 0.62, Z], CHARCOAL);
  barrelX(t, 0.03, 0.36, [2.29, R + 0.62, Z], STEEL_DARK);
  t.box([0.1, 0.17, 0.2], [2.22, R + 0.99, Z], CHARCOAL);
  tg.box([0.03, 0.11, 0.14], [2.275, R + 0.99, Z], GLOW);
  octagon(t, 0.2, 0.32, R + 0.84, MUSTARD, 1.92, Z);
  octagon(t, 0.32, 0.1, R + 1.16, MUSTARD, 1.92, Z);
  octagon(t, 0.24, 0.02, R + 1.255, INK, 1.92, Z);
  octagon(t, 0.24, 0.14, R + 0.84, MUSTARD, 1.38, Z);
  octagon(t, 0.12, 0.06, R + 0.98, MUSTARD_DARK, 1.38, Z);
  t.box([0.08, 0.14, 0.76], [2.32, R + 0.25, Z], CORAL_DARK);
  for (const s of [-1, 1]) t.box([0.08, 0.08, 0.08], [2.39, R + 0.26, Z + s * 0.26], CHARCOAL);
  for (let i = -2; i <= 2; i++) t.beam([2.35, R + 0.18, Z + i * 0.12], [2.47, R + 0.03, Z + i * 0.12], 0.04, MUSTARD);
  t.box([0.05, 0.04, 0.6], [2.47, R + 0.03, Z], MUSTARD);
  // the coupling
  t.box([0.3, 0.06, 0.08], [0.18, R + 0.24, Z], CHARCOAL);
  // the open carriage: chassis, a teal tub with coral rims and a mustard band, two benches inside
  const CA = -1.02;
  const CL = 2.16;
  t.box([CL - 0.1, 0.12, 0.6], [CA, R + 0.22, Z], CHARCOAL);
  t.box([CL, 0.08, 0.86], [CA, R + 0.32, Z], TEAL_DARK);
  for (const s of [-1, 1]) {
    t.box([CL, 0.44, 0.07], [CA, R + 0.58, Z + s * 0.395], TEAL);
    t.box([0.07, 0.44, 0.86], [CA + s * (CL / 2 - 0.035), R + 0.58, Z], TEAL);
    t.box([CL + 0.06, 0.06, 0.11], [CA, R + 0.82, Z + s * 0.395], CORAL);
    t.box([0.11, 0.06, 0.9], [CA + s * (CL / 2 - 0.035), R + 0.82, Z], CORAL);
  }
  t.box([CL - 0.24, 0.08, 0.02], [CA, R + 0.56, Z + 0.435], MUSTARD);
  for (const x of [CA - 0.55, CA + 0.45]) {
    t.box([0.32, 0.06, 0.72], [x, R + 0.55, Z], WOOD);
    t.box([0.06, 0.3, 0.72], [x - 0.15, R + 0.7, Z], WOOD_DARK);
  }
  t.box([0.08, 0.14, 0.7], [CA - CL / 2 - 0.04, R + 0.25, Z], CORAL_DARK);
  for (const s of [-1, 1]) t.box([0.08, 0.08, 0.08], [CA - CL / 2 - 0.1, R + 0.26, Z + s * 0.24], CHARCOAL);
  // the back wheels stand still (the camera hardly sees them)
  for (const [x, r] of WHEELS) wheel(t, r, [x, R + r, Z - 0.34]);
  t.done();
  const lamps = pane(skin, '#ffe08a', 0.4);
  for (const m of tg.done()) m.material = lamps.mat;
  const wheels = WHEELS.map(([x, r], i) => {
    const w = new THREE.Group();
    w.position.set(x, R + r, Z + 0.34);
    train.add(w);
    const wp = kit.part(`wheel${i}`, w);
    wheel(wp, r, [0, 0, 0]);
    wp.done();
    return w;
  });
  const smoke = chimneySmoke(skin, train, [1.92, R + 1.32, Z]);

  markShadows(root);
  // 0 here, 1 leaving, 2 gone, 3 coming back
  let mode = -1;
  let x = 0;
  let x0 = 0;
  let tm = 0;
  let puff = 0;
  let clockT = 0;
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const on = town.joined;
      const away = !!town.away;
      if (mode < 0) mode = away ? 2 : 0;
      else if (away && (mode === 0 || mode === 3)) {
        mode = 1;
        tm = 0;
        x0 = x;
      } else if (!away && (mode === 1 || mode === 2)) {
        x0 = mode === 2 ? -TRAIN_AWAY : x;
        mode = 3;
        tm = 0;
      }
      const px = x;
      if (mode === 1) {
        tm += dt;
        const f = Math.min(1, tm / TRAIN_MOVE);
        x = x0 + (TRAIN_AWAY - x0) * f * f;
        if (f >= 1) mode = 2;
      } else if (mode === 3) {
        tm += dt;
        const f = Math.min(1, tm / TRAIN_MOVE);
        x = x0 * (1 - f) * (1 - f);
        if (f >= 1) mode = 0;
      } else x = mode === 2 ? TRAIN_AWAY : 0;
      train.position.x = x;
      train.visible = mode !== 2;
      const dx = x - px;
      if (Math.abs(dx) < 1) wheels.forEach((w, i) => (w.rotation.z -= dx / WHEELS[i][1]));

      panes.set(on, k.night, town.light);
      lamps.set(on && mode !== 2, k.night, town.light);
      // the funnel puffs now and then while the train waits (never in the sprite, the preview or the ghost)
      if (on) puff += dt;
      smoke.update(dt, !!k.town && on && mode === 0 && puff % 7 < 2.6, !on || !k.town || mode === 2);
      if (!on) return;
      clockT += dt;
      minute.rotation.z = -Math.PI / 3 - clockT * 0.3;
      hour.rotation.z = Math.PI / 3 - clockT * 0.025;
    },
  };
}

// ─── the school ─────────────────────────────────────────────────────────────

const SC_FLOOR = 0.1;
const SC_FZ = 0.3;
const SC_BZ = -1.36;
const SC_TOP = 1.8;
const SC_W = 2.7;
const SC_RECESS = 0.26;
const SC_DOOR_W = 0.66;
const SC_DOOR_H = 1.12;

/** Chalk on the slate: a circle, a triangle and a square (19 × 5). */
const SHAPES_PIC = [
  '..ccc....t....sssss',
  '.ccccc...t....sssss',
  '.ccccc..ttt...sssss',
  '.ccccc..ttt...sssss',
  '..ccc..ttttt..sssss',
];
const SHAPES_PAL: Record<string, Paint> = { c: PINK, t: WARM, s: CREAM };

/**
 * The school (3×3): a mustard house with cream corners and cornice under a blue tiled roof, an open
 * cream belfry on the ridge with a brass bell under a coral stepped roof, a recessed doorway under a
 * little blue canopy (a teal door while nobody teaches, the lit hall behind the teacher while
 * someone does), cream-framed windows with flower boxes, and a slate board on an easel by the door
 * with a chalk circle, triangle and square and a red apple on top.
 */
export function createCitySchool(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_school';
  const kit = new Kit('city_school', skin);
  const p = kit.part('school', root);
  const g = kit.part('schoolGlass', root);
  const mid = (SC_FZ + SC_BZ) / 2;
  const wallH = SC_TOP - SC_FLOOR;
  const wallY = SC_FLOOR + wallH / 2;
  const back = SC_FZ - SC_RECESS;
  const dx = SC_DOOR_W / 2;
  // the plinth, a step before the door
  p.box([2.94, SC_FLOOR, 1.86], [0, SC_FLOOR / 2, -0.55], STONE);
  p.box([0.96, 0.05, 0.22], [0, 0.025, 0.48], STONE_LIGHT);
  // the walls: a back block, two front blocks round the doorway, a lintel over it
  p.box([SC_W, wallH, back - SC_BZ], [0, wallY, (back + SC_BZ) / 2], MUSTARD);
  for (const s of [-1, 1]) p.box([SC_W / 2 - dx, wallH, SC_RECESS], [s * (SC_W / 2 + dx) / 2, wallY, SC_FZ - SC_RECESS / 2], MUSTARD);
  p.box([SC_DOOR_W, SC_TOP - SC_FLOOR - SC_DOOR_H, SC_RECESS], [0, (SC_TOP + SC_FLOOR + SC_DOOR_H) / 2, SC_FZ - SC_RECESS / 2], MUSTARD);
  p.box([SC_W + 0.04, 0.14, SC_FZ - SC_BZ + 0.04], [0, SC_FLOOR + 0.07, mid], MUSTARD_DARK);
  for (const sx of [-1, 1]) for (const z of [SC_FZ, SC_BZ]) p.box([0.12, wallH, 0.12], [sx * SC_W / 2, wallY, z], WALL);
  p.box([SC_W + 0.12, 0.1, SC_FZ - SC_BZ + 0.12], [0, SC_TOP - 0.03, mid], WALL);
  // the doorway: a cream frame, the hall behind it (lit while someone teaches), a blue canopy
  g.box([SC_DOOR_W - 0.04, SC_DOOR_H - 0.02, 0.02], [0, SC_FLOOR + SC_DOOR_H / 2, back + 0.011], GLOW);
  p.box([SC_DOOR_W + 0.2, 0.1, 0.1], [0, SC_FLOOR + SC_DOOR_H + 0.05, SC_FZ + 0.04], WALL);
  for (const s of [-1, 1]) p.box([0.1, SC_DOOR_H, 0.1], [s * (dx + 0.05), SC_FLOOR + SC_DOOR_H / 2, SC_FZ + 0.04], WALL);
  p.box([1.0, 0.06, 0.42], [0, SC_FLOOR + SC_DOOR_H + 0.22, SC_FZ + 0.17], BLUE, [0.35, 0, 0]);
  p.box([1.02, 0.04, 0.05], [0, SC_FLOOR + SC_DOOR_H + 0.13, SC_FZ + 0.37], BLUE_DARK);
  for (const s of [-1, 1]) p.beam([s * 0.42, SC_FLOOR + SC_DOOR_H + 0.04, SC_FZ + 0.06], [s * 0.42, SC_FLOOR + SC_DOOR_H + 0.18, SC_FZ + 0.3], 0.05, WALL);
  // windows: two in front with flower boxes, one on each end
  for (const s of [-1, 1]) {
    windowZ(p, g, s * 0.88, 1.08, SC_FZ, 0.46, 0.52, WALL);
    flowerBox(p, s * 0.88, 0.68, SC_FZ + 0.09, 0.6);
    windowX(p, g, s * SC_W / 2, 1.08, -0.58, 0.5, 0.5, WALL, s);
  }
  // the blue roof, the ridge cap, the mustard gables
  const RISE = 0.72;
  const RY = SC_TOP + 0.03 + RISE;
  roofAlongX(p, (SC_FZ - SC_BZ) / 2 + 0.16, RISE, SC_TOP + 0.03, mid, SC_W + 0.22, [BLUE, BLUE_LIGHT], 5, 0, 0.12);
  p.box([SC_W + 0.26, 0.1, 0.16], [0, RY + 0.08, mid], BLUE_DARK);
  for (const sx of [-1, 1]) gableX(p, 0.83, RISE - 0.02, SC_TOP + 0.03, sx * (SC_W / 2 - 0.04), 0.08, MUSTARD, 6, mid);
  // the belfry on the ridge: a cream base, four posts, a mustard plate, a coral stepped roof
  p.box([0.58, 0.5, 0.58], [0, RY - 0.02, mid], WALL);
  p.box([0.66, 0.07, 0.66], [0, RY + 0.24, mid], MUSTARD);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.08, 0.46, 0.08], [sx * 0.23, RY + 0.5, mid + sz * 0.23], WALL);
  p.box([0.66, 0.08, 0.66], [0, RY + 0.77, mid], MUSTARD);
  stepRoof(p, 0, RY + 0.81, mid, [0.74, 0.6, 0.46, 0.32, 0.18], [CORAL, CORAL_LIGHT], 0.1);
  // the easel's legs (the board leans on them)
  const EX = 0.94;
  const EZ = 0.8;
  for (const s of [-1, 1]) p.beam([EX + s * 0.42, 0, EZ + 0.08], [EX + s * 0.38, 0.86, EZ - 0.05], 0.05, WOOD);
  p.beam([EX, 0, EZ - 0.34], [EX, 0.8, EZ - 0.08], 0.05, WOOD_DARK);
  p.done();
  const panes = pane(skin);
  for (const m of g.done()) m.material = panes.mat;

  // the door, shut while nobody teaches
  const door = new THREE.Group();
  root.add(door);
  const dp = kit.part('door', door);
  doorZ(dp, 0, back, SC_DOOR_W - 0.06, SC_DOOR_H - 0.04, SC_FLOOR, TEAL, MINT, TEAL_DARK);
  dp.done();

  // the slate board, leaning back on the easel
  const board = new THREE.Group();
  board.position.set(EX, 0.6, EZ);
  board.rotation.x = -0.22;
  root.add(board);
  kit
    .part('slate', board)
    .box([1.02, 0.5, 0.05], [0, 0, 0], WOOD)
    .box([0.94, 0.42, 0.03], [0, 0, 0.03], SLATE)
    .box([1.0, 0.04, 0.09], [0, -0.25, 0.04], WOOD_DARK)
    .box([0.09, 0.03, 0.03], [0.3, -0.215, 0.07], CREAM)
    .box([0.1, 0.1, 0.1], [-0.38, 0.3, 0.0], '#e8463a')
    .box([0.02, 0.05, 0.02], [-0.38, 0.38, 0.0], WOOD_DARK)
    .box([0.05, 0.02, 0.03], [-0.35, 0.38, 0.0], GREEN_LIGHT, [0, 0, 0.4])
    .pixels(SHAPES_PIC, SHAPES_PAL, [-0.428, 0.112, 0.045], 0.045, 0.012)
    .done();

  // the bell, swinging while school is on
  const bellG = new THREE.Group();
  bellG.position.set(0, RY + 0.74, mid);
  root.add(bellG);
  const bp = kit.part('bell', bellG);
  bell(bp, 0, 0, 0, 1.1);
  bp.done();

  markShadows(root);
  let t = 0;
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const open = town.joined && !!town.staffed;
      panes.set(open, k.night, town.light);
      door.visible = !open;
      if (open) {
        t += dt;
        bellG.rotation.z = 0.22 * Math.sin(t * 2.6);
      } else bellG.rotation.z *= Math.max(0, 1 - dt * 3);
    },
  };
}

// ─── the fire station ───────────────────────────────────────────────────────

const FS_FLOOR = 0.08;
const FS_FZ = 0.28;
const FS_BZ = -1.42;
const FS_TOP = 2.3;
const FS_X0 = -1.44;
const FS_X1 = 0.66;
const GATE_X = -0.39;
const GATE_W = 1.44;
const GATE_H = 1.36;
const GATE_D = 0.6;
const TW_X = 1.07;
const TW_Z = -0.9;
const TW_TOP = 3.3;

/** A fireman's helmet with a mustard badge, the station's sign (9 × 5). */
const HELMET_PIC = ['...HHH...', '..HHHHH..', '.HHHmHHH.', '.HHHHHHH.', 'BBBBBBBBB'];
const HELMET_PAL: Record<string, Paint> = { H: FIRE, m: WARM, B: CORAL_DARK };

/**
 * The fire station (3×3): a red hall with cream corners and cornice under a grey slate roof, a wide
 * gate in a cream frame where a toy fire engine's nose shows (a windscreen, a cream stripe, a grille,
 * headlamps, a mustard bumper, blue beacons and a ladder on the roof), a round cream badge with a
 * helmet over the gate between two windows, a lantern either side of the gate (lit while someone is
 * on duty), a tall hose tower at the back right with an open top and a brass bell, a hose reel on its
 * stand before it, and a pale drive with mustard lines on the free row.
 */
export function createCityFire(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_fire';
  const kit = new Kit('city_fire', skin);
  const p = kit.part('fire', root);
  const g = kit.part('fireGlass', root);
  const l = kit.part('fireLamps', root);
  const mid = (FS_FZ + FS_BZ) / 2;
  const wallH = FS_TOP - FS_FLOOR;
  const wallY = FS_FLOOR + wallH / 2;
  const gx0 = GATE_X - GATE_W / 2;
  const gx1 = GATE_X + GATE_W / 2;
  const hallW = FS_X1 - FS_X0;
  const hallX = (FS_X0 + FS_X1) / 2;
  const inner = FS_FZ - GATE_D;
  // the plinth, the drive on the free row
  p.box([2.94, FS_FLOOR, 1.86], [0, FS_FLOOR / 2, -0.55], STONE);
  p.box([GATE_W + 0.1, 0.03, 0.62], [GATE_X, 0.015, 0.69], STONE_LIGHT);
  for (const s of [-1, 1]) p.box([0.06, 0.035, 0.56], [GATE_X + s * (GATE_W / 2 - 0.08), 0.0175, 0.69], MUSTARD);
  // the hall: a back block, two piers by the gate, a block over it
  p.box([hallW, wallH, inner - FS_BZ], [hallX, wallY, (inner + FS_BZ) / 2], FIRE_WALL);
  p.box([gx0 - FS_X0, wallH, GATE_D], [(gx0 + FS_X0) / 2, wallY, FS_FZ - GATE_D / 2], FIRE_WALL);
  p.box([FS_X1 - gx1, wallH, GATE_D], [(gx1 + FS_X1) / 2, wallY, FS_FZ - GATE_D / 2], FIRE_WALL);
  p.box([GATE_W, FS_TOP - FS_FLOOR - GATE_H, GATE_D], [GATE_X, (FS_TOP + FS_FLOOR + GATE_H) / 2, FS_FZ - GATE_D / 2], FIRE_WALL);
  p.box([hallW + 0.04, 0.14, FS_FZ - FS_BZ + 0.04], [hallX, FS_FLOOR + 0.07, mid], FIRE_WALL_DARK);
  for (const x of [FS_X0, FS_X1]) for (const z of [FS_FZ, FS_BZ]) p.box([0.12, wallH, 0.12], [x, wallY, z], WALL);
  p.box([hallW + 0.12, 0.1, FS_FZ - FS_BZ + 0.12], [hallX, FS_TOP - 0.03, mid], WALL);
  p.box([hallW + 0.04, 0.07, 0.06], [hallX, FS_FLOOR + GATE_H + 0.25, FS_FZ + 0.02], WALL);
  // the gate: the dark garage, a cream frame
  p.box([GATE_W, GATE_H, 0.02], [GATE_X, FS_FLOOR + GATE_H / 2, inner + 0.011], INK);
  p.box([GATE_W, 0.012, GATE_D], [GATE_X, FS_FLOOR + 0.006, FS_FZ - GATE_D / 2], CHARCOAL);
  p.box([GATE_W + 0.24, 0.12, 0.1], [GATE_X, FS_FLOOR + GATE_H + 0.06, FS_FZ + 0.04], WALL);
  for (const s of [-1, 1]) p.box([0.12, GATE_H, 0.1], [GATE_X + s * (GATE_W / 2 + 0.06), FS_FLOOR + GATE_H / 2, FS_FZ + 0.04], WALL);
  // the fire engine's nose in the gate
  const EB = FS_FLOOR;
  const ez = FS_FZ - 0.3;
  for (const s of [-1, 1]) {
    p.box([0.16, 0.36, 0.36], [GATE_X + s * 0.5, EB + 0.18, FS_FZ - 0.24], CHARCOAL);
    p.box([0.17, 0.14, 0.14], [GATE_X + s * 0.5, EB + 0.18, FS_FZ - 0.24], STEEL);
  }
  p.box([1.16, 0.42, 0.66], [GATE_X, EB + 0.43, ez + 0.01], FIRE);
  p.box([1.1, 0.52, 0.5], [GATE_X, EB + 0.89, ez - 0.06], FIRE);
  p.box([1.14, 0.06, 0.54], [GATE_X, EB + 1.17, ez - 0.06], CREAM);
  p.box([0.92, 0.3, 0.02], [GATE_X, EB + 0.93, ez + 0.195], WINDSCREEN);
  p.box([0.04, 0.3, 0.03], [GATE_X, EB + 0.93, ez + 0.2], FIRE);
  p.box([1.18, 0.08, 0.02], [GATE_X, EB + 0.57, ez + 0.345], CREAM);
  p.box([0.5, 0.2, 0.02], [GATE_X, EB + 0.38, ez + 0.345], STEEL);
  for (let i = 0; i < 4; i++) p.box([0.5, 0.025, 0.03], [GATE_X, EB + 0.31 + i * 0.05, ez + 0.355], STEEL_DARK);
  for (const s of [-1, 1]) p.box([0.18, 0.16, 0.03], [GATE_X + s * 0.4, EB + 0.38, ez + 0.345], CHARCOAL);
  p.box([1.24, 0.1, 0.12], [GATE_X, EB + 0.18, ez + 0.37], MUSTARD);
  for (const s of [-1, 1]) {
    p.box([0.14, 0.1, 0.12], [GATE_X + s * 0.42, EB + 1.25, ez - 0.02], BLUE);
    p.box([0.05, 0.05, 0.62], [GATE_X + s * 0.16, EB + 1.23, ez - 0.12], STEEL);
  }
  for (let i = 0; i < 4; i++) p.box([0.32, 0.03, 0.04], [GATE_X, EB + 1.23, ez + 0.14 - i * 0.16], MUSTARD);
  l.box([0.12, 0.1, 0.02], [GATE_X - 0.4, EB + 0.38, ez + 0.365], GLOW);
  l.box([0.12, 0.1, 0.02], [GATE_X + 0.4, EB + 0.38, ez + 0.365], GLOW);
  // the badge with the helmet over the gate, a window either side
  const BY = FS_FLOOR + GATE_H + 0.5;
  discZ(p, 0.5, 0.04, [GATE_X, BY, FS_FZ + 0.02], MUSTARD);
  discZ(p, 0.44, 0.04, [GATE_X, BY, FS_FZ + 0.04], CREAM);
  p.pixels(HELMET_PIC, HELMET_PAL, [GATE_X - 0.18, BY + 0.1, FS_FZ + 0.06], 0.04, 0.03);
  for (const s of [-1, 1]) windowZ(p, g, GATE_X + s * 0.62, BY, FS_FZ, 0.3, 0.32, WALL);
  // a lantern on each pier
  for (const x of [(FS_X0 + gx0) / 2, (gx1 + FS_X1) / 2]) {
    p.box([0.04, 0.04, 0.16], [x, 1.22, FS_FZ + 0.08], CHARCOAL);
    p.box([0.16, 0.04, 0.16], [x, 1.25, FS_FZ + 0.16], CHARCOAL);
    p.box([0.14, 0.03, 0.14], [x, 1.03, FS_FZ + 0.16], CHARCOAL);
    l.box([0.11, 0.17, 0.11], [x, 1.135, FS_FZ + 0.16], { c: '#ffd98a', glow: true });
  }
  // the grey slate roof, its gables, the ridge
  const RISE = 0.6;
  roofAlongX(p, (FS_FZ - FS_BZ) / 2 + 0.14, RISE, FS_TOP + 0.03, mid, hallW + 0.2, [SLATE_ROOF, STEEL_DARK], 5, hallX, 0.12);
  p.box([hallW + 0.24, 0.1, 0.16], [hallX, FS_TOP + RISE + 0.1, mid], CHARCOAL);
  for (const sx of [-1, 1]) gableX(p, 0.84, RISE - 0.02, FS_TOP + 0.03, hallX + sx * (hallW / 2 - 0.04), 0.08, FIRE_WALL, 6, mid);
  // the hose tower: red walls, cream corners, two windows, an open top with the bell, a stepped roof
  const TW = 0.7;
  const TD = 1.0;
  p.box([TW, TW_TOP - FS_FLOOR, TD], [TW_X, (TW_TOP + FS_FLOOR) / 2, TW_Z], FIRE_WALL);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.1, TW_TOP - FS_FLOOR, 0.1], [TW_X + sx * TW / 2, (TW_TOP + FS_FLOOR) / 2, TW_Z + sz * TD / 2], WALL);
  for (const y of [1.25, 2.35]) windowZ(p, g, TW_X, y, TW_Z + TD / 2, 0.24, 0.42, WALL);
  p.box([TW + 0.12, 0.1, TD + 0.12], [TW_X, TW_TOP + 0.05, TW_Z], WALL);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box([0.09, 0.56, 0.09], [TW_X + sx * 0.3, TW_TOP + 0.38, TW_Z + sz * 0.42], WALL);
  p.box([TW + 0.14, 0.08, TD + 0.14], [TW_X, TW_TOP + 0.7, TW_Z], MUSTARD);
  bell(p, TW_X, TW_TOP + 0.66, TW_Z, 1.2);
  stepRoof(p, TW_X, TW_TOP + 0.74, TW_Z, [0.9, 0.72, 0.54, 0.36, 0.2], [SLATE_ROOF, STEEL_DARK], 0.1);
  // the hose reel on its stand before the tower
  const RX = TW_X;
  const RZ = 0.02;
  const RY = 0.58;
  for (const s of [-1, 1]) p.beam([RX + s * 0.3, 0, RZ - 0.12], [RX + s * 0.06, RY, RZ - 0.12], 0.06, CHARCOAL);
  discZ(p, 0.64, 0.05, [RX, RY, RZ - 0.1], FIRE);
  discZ(p, 0.56, 0.1, [RX, RY, RZ - 0.02], CREAM);
  discZ(p, 0.44, 0.1, [RX, RY, RZ + 0.0], '#e9d6ad');
  discZ(p, 0.32, 0.1, [RX, RY, RZ + 0.02], CREAM);
  for (const a of [0, Math.PI / 2]) p.box([0.6, 0.05, 0.03], [RX, RY, RZ + 0.08], FIRE, [0, 0, a]);
  discZ(p, 0.14, 0.05, [RX, RY, RZ + 0.1], MUSTARD);
  p.beam([RX + 0.24, RY - 0.18, RZ + 0.03], [RX + 0.3, 0.06, RZ + 0.22], 0.07, CREAM);
  p.box([0.08, 0.06, 0.16], [RX + 0.3, 0.04, RZ + 0.32], BRASS);
  p.done();
  const panes = pane(skin);
  for (const m of g.done()) m.material = panes.mat;
  const lamps = pane(skin, '#ffd98a', 0.45, new THREE.Color('#5b4a3a'));
  for (const m of l.done()) m.material = lamps.mat;

  markShadows(root);
  return {
    root,
    update(_dt, k) {
      const town = townOf(k);
      const open = town.joined && !!town.staffed;
      panes.set(open, k.night, town.light);
      lamps.set(open, k.night, town.light);
    },
  };
}

// ─── the theatre ────────────────────────────────────────────────────────────

const TH_SH = BIG2.city_theatre.worker[1];
const TH_SX = 1.6;
const TH_SZ0 = -1.36;
const TH_SZ1 = 0.42;
const ARCH_Z = 0.41;
const ARCH_D = 0.18;
const ARCH_Y = 2.45;
const CURTAIN_Z = 0.22;
const CURTAIN_FOLDS = 8;

/** A smiling mask (9 × 9). */
const SMILE_PIC = ['.MMMMMMM.', 'MMMMMMMMM', 'MeeMMMeeM', 'MeeMMMeeM', 'MpMMMMMpM', 'MeMMMMMeM', 'MMeeeeeMM', '.MMMMMMM.', '..MMMMM..'];
/** A surprised mask (9 × 9): round eyes, an O mouth. */
const WOW_PIC = ['.SSSSSSS.', 'SSSSSSSSS', 'SeeSSSeeS', 'SeeSSSeeS', 'SSSSSSSSS', 'SSSeeeSSS', 'SSSeeeSSS', '.SSSSSSS.', '..SSSSS..'];
const MASK_PAL: Record<string, Paint> = { M: WARM, S: PINK, e: INK, p: CORAL_LIGHT };

/**
 * The theatre (4×3): a wooden stage with a teal front and a mustard lip, a painted backdrop (a pale
 * sky, green hills, a sun, a cloud) between dark teal wings, a cream arch in front with mustard bases
 * and capitals, rounded inner corners and a stepped crest where the two masks sit (a smiling gold one
 * and a surprised pink one), a row of bulbs round the arch and footlights along the stage's edge,
 * coral curtains under a coral pelmet with a mustard fringe, four coloured cushions before it. A show
 * (`town.show`) draws the curtains aside, lights the footlights and runs the bulbs in turn.
 */
export function createCityTheatre(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_theatre';
  const kit = new Kit('city_theatre', skin);
  const p = kit.part('theatre', root);
  const fl = kit.part('footlights', root);
  const SH = TH_SH;
  const sd = TH_SZ1 - TH_SZ0;
  const sz = (TH_SZ0 + TH_SZ1) / 2;
  // the stage: a wooden body, plank top, a teal front with mint panels, a mustard lip
  p.box([2 * TH_SX, SH - 0.06, sd], [0, (SH - 0.06) / 2, sz], WOOD_DARK);
  const rows = 6;
  for (let i = 0; i < rows; i++) p.box([2 * TH_SX, 0.06, sd / rows - 0.01], [0, SH - 0.03, TH_SZ0 + (i + 0.5) * (sd / rows)], i % 2 ? PLANK : WOOD);
  p.box([2 * TH_SX + 0.02, SH - 0.1, 0.03], [0, (SH - 0.1) / 2, TH_SZ1 + 0.01], TEAL);
  for (let i = 0; i < 4; i++) p.box([0.62, SH - 0.22, 0.03], [-1.2 + i * 0.8, (SH - 0.1) / 2, TH_SZ1 + 0.025], MINT);
  p.box([2 * TH_SX + 0.04, 0.05, 0.08], [0, SH - 0.01, TH_SZ1 - 0.01], MUSTARD);
  // footlights: low dark hoods, their bulbs
  for (let i = 0; i < 7; i++) {
    const x = -1.2 + i * 0.4;
    p.box([0.24, 0.05, 0.06], [x, SH + 0.025, TH_SZ1 - 0.04], CHARCOAL);
    fl.box([0.14, 0.07, 0.07], [x, SH + 0.035, TH_SZ1 - 0.11], GLOW);
  }
  // the backdrop: a pale sky, two green hills, a sun, a cloud; dark teal wings either side
  const BZ = TH_SZ0 + 0.04;
  const BT = 2.6;
  p.box([2 * TH_SX, BT - SH, 0.08], [0, (BT + SH) / 2, BZ], SKY);
  for (const [x, w, h, c] of [[-0.85, 1.5, 0.8, GREEN], [-0.85, 1.0, 1.0, GREEN], [-0.85, 0.5, 1.15, GREEN], [0.75, 1.7, 0.6, GREEN_LIGHT], [0.75, 1.1, 0.8, GREEN_LIGHT], [0.75, 0.56, 0.95, GREEN_LIGHT]] as const) {
    p.box([w, h, 0.02], [x, SH + h / 2, BZ + (c === GREEN ? 0.06 : 0.05)], c);
  }
  p.box([2 * TH_SX, 0.16, 0.02], [0, SH + 0.08, BZ + 0.07], GREEN_DARK);
  discZ(p, 0.46, 0.02, [0.95, 2.22, BZ + 0.05], WARM);
  for (const [x, y, w] of [[-0.2, 2.3, 0.5], [-0.07, 2.42, 0.3], [-0.35, 2.38, 0.22]] as const) p.box([w, 0.14, 0.02], [x, y, BZ + 0.05], CREAM);
  for (const s of [-1, 1]) p.box([0.08, BT - SH, TH_SZ1 - 0.2 - BZ], [s * (TH_SX - 0.04), (BT + SH) / 2, (BZ + TH_SZ1 - 0.2) / 2], TEAL_DARK);
  // the arch: two cream pillars with mustard bases and capitals, the beam, rounded inner corners
  const PX = TH_SX + 0.18;
  for (const s of [-1, 1]) {
    p.box([0.36, ARCH_Y, ARCH_D], [s * PX, ARCH_Y / 2, ARCH_Z], WALL);
    p.box([0.44, 0.18, ARCH_D + 0.08], [s * PX, 0.09, ARCH_Z], MUSTARD);
    p.box([0.44, 0.1, ARCH_D + 0.08], [s * PX, ARCH_Y - 0.12, ARCH_Z], MUSTARD);
    [0.36, 0.22, 0.1].forEach((w, i) => p.box([w, 0.1, ARCH_D], [s * (TH_SX - w / 2), ARCH_Y - 0.05 - i * 0.1, ARCH_Z], WALL));
  }
  p.box([2 * PX + 0.36, 0.46, ARCH_D], [0, ARCH_Y + 0.23, ARCH_Z], WALL);
  p.box([2 * PX + 0.44, 0.07, ARCH_D + 0.06], [0, ARCH_Y + 0.46, ARCH_Z], MUSTARD);
  // the stepped crest over the beam
  [2.7, 2.1, 1.5].forEach((w, i) => {
    p.box([w, 0.16, ARCH_D - 0.02], [0, ARCH_Y + 0.57 + i * 0.16, ARCH_Z - 0.01], WALL);
    p.box([w + 0.04, 0.04, ARCH_D], [0, ARCH_Y + 0.65 + i * 0.16, ARCH_Z - 0.01], MUSTARD);
  });
  // the masks on the crest and two coral ribbons under them
  const MP = 0.045;
  const MY = ARCH_Y + 1.02;
  const MZ = ARCH_Z + ARCH_D / 2 + 0.01;
  p.pixels(SMILE_PIC, MASK_PAL, [-0.34 - 4.5 * MP, MY, MZ], MP, 0.05);
  p.pixels(WOW_PIC, MASK_PAL, [0.34 - 4.5 * MP, MY, MZ], MP, 0.05);
  // the pelmet over the curtains: coral with scallops and a mustard fringe
  const pw = 2 * TH_SX;
  p.box([pw, 0.2, 0.08], [0, ARCH_Y - 0.1, CURTAIN_Z + 0.06], CORAL_DARK);
  for (let i = 0; i < 9; i++) p.box([pw / 9 - 0.05, 0.1, 0.06], [-TH_SX + (i + 0.5) * (pw / 9), ARCH_Y - 0.24, CURTAIN_Z + 0.07], CORAL);
  p.box([pw, 0.04, 0.09], [0, ARCH_Y - 0.19, CURTAIN_Z + 0.08], MUSTARD);
  // four cushions before the stage
  BIG2.city_theatre.seats.forEach(([x, , z], i) => {
    octagon(p, 0.4, 0.05, 0, [CORAL, MUSTARD, PINK, BLUE][i], x, z);
    p.box([0.08, 0.02, 0.08], [x, 0.055, z], CREAM);
  });
  p.done();
  const foot = pane(skin, '#ffe7a0', 0.5, BULB_OFF);
  for (const m of fl.done()) m.material = foot.mat;

  // the bulbs round the arch: up the left pillar, along the beam, down the right one; three sets in turn
  const spots: V3[] = [];
  const pillarYs = [0.5, 0.9, 1.3, 1.7, 2.1];
  for (const y of pillarYs) spots.push([-PX, y, ARCH_Z + ARCH_D / 2 + 0.02]);
  for (let i = 0; i < 11; i++) spots.push([-1.75 + i * 0.35, ARCH_Y + 0.25, ARCH_Z + ARCH_D / 2 + 0.02]);
  for (const y of [...pillarYs].reverse()) spots.push([PX, y, ARCH_Z + ARCH_D / 2 + 0.02]);
  const sk = kit.part('sockets', root);
  for (const at of spots) sk.box([0.15, 0.15, 0.03], at, CHARCOAL);
  sk.done();
  const sets = [0, 1, 2].map((j) => {
    const mat = ownGlow(skin, '#ffe7a0');
    glassPart(kit, `bulbs${j}`, root, { mat, set() {} }, (b) => {
      spots.forEach((at, i) => {
        if (i % 3 === j) b.box([0.1, 0.1, 0.05], [at[0], at[1], at[2] + 0.02], { c: '#ffe7a0', glow: true });
      });
    });
    return mat;
  });
  const BULB_ON = new THREE.Color('#ffd23a');

  // the curtains: two halves of folds hung from their outer edges; drawn aside they bunch up
  const halves = [-1, 1].map((s, i) => {
    const h = new THREE.Group();
    h.position.set(s * TH_SX, ARCH_Y - 0.02, CURTAIN_Z);
    root.add(h);
    const cp = kit.part(`curtain${i}`, h);
    const fw = TH_SX / CURTAIN_FOLDS;
    const ch = ARCH_Y - 0.02 - SH - 0.02;
    for (let f = 0; f < CURTAIN_FOLDS; f++) {
      cp.box([fw + 0.01, ch, 0.06], [-s * (f + 0.5) * fw, -ch / 2, f % 2 ? 0.025 : -0.02], f % 2 ? CORAL_DARK : CORAL);
    }
    cp.box([TH_SX, 0.06, 0.08], [-s * TH_SX / 2, -ch + 0.03, 0.01], MUSTARD);
    cp.done();
    return h;
  });

  markShadows(root);
  let open = -1;
  let t = 0;
  let lastBulbs = '';
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const on = town.joined;
      const show = on && !!town.show;
      // the curtains draw aside in about a second and close again
      const want = show ? 1 : 0;
      if (open < 0) open = want;
      else open = want > open ? Math.min(want, open + dt) : Math.max(want, open - dt);
      const e = open * open * (3 - 2 * open);
      for (const h of halves) h.scale.x = 1 - 0.84 * e;
      foot.set(show, k.night, town.light);
      // the bulbs: off asleep; a soft steady glow while joined; running in turn during a show
      if (show) t += dt;
      const step = Math.floor(t * 5) % 3;
      const base = on ? 0.25 + 0.5 * k.night + (town.light ? 0.3 * k.night : 0) : 0;
      const key = show ? `s${step}:${Math.round(k.night * 10)}` : `${Math.round(base * 20)}`;
      if (key === lastBulbs) return;
      lastBulbs = key;
      sets.forEach((m, j) => {
        if (!on) setGlow(m, BULB_OFF, 0);
        else if (show) setGlow(m, j === step ? BULB_ON : BULB_DIM, j === step ? 1.4 : 0.08);
        else setGlow(m, BULB_ON, base);
      });
    },
  };
}
