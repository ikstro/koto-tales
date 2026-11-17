/**
 * The town's buildings (DESIGN.md «Town around home», content/city.ts, systems/city.ts): the hall
 * that grows with the town (a turret, a belfry with a bell, a clock tower) and shows its joy in a
 * ring of studs over the door, the townsfolk's house with flower boxes and a
 * smoking chimney, the restaurant with its kitchen hatch, striped awning and a terrace of little
 * tables, the stone well with a winch and a bucket, the striped water tower on four legs and a piece
 * of cobbled road. Toy pieces in the skin's plastic, like the kiosk (food.ts) and the garden bed:
 * origin at the floor centre of the footprint, front towards +Z, static parts merged by the Kit, a
 * part only per moving piece. Windows and the kitchen glow with their own materials; no lights.
 *
 * `BuildingTick.town` says how the town is doing. Not `joined` (no road to the hall): the building
 * is asleep, windows dark and nothing moving. Without it (the kit sprite, the preview, the ghost)
 * it looks alive: joined, two residents at home, a half-full jar, a few dishes on the counter
 * (but no chimney smoke: a still puff in a picture reads as a lump).
 */
import * as THREE from 'three';
import type { Skin } from '../contracts';
import type { BuildingModel, BuildingTick } from './buildings';
import { Kit, type Paint, type PartBuilder, type V3 } from './parts/kit';
import {
  CHARCOAL,
  CORAL,
  CORAL_DARK,
  CREAM,
  INK,
  MINT,
  MUSTARD,
  STEEL,
  STEEL_DARK,
  TEAL,
  WARM,
  WOOD,
  WOOD_DARK,
  markShadows,
  octagon,
  ownGlow,
  setGlow,
} from './buildingParts';

const BLUE = '#2f7fd6';
const BLUE_DARK = '#2163b3';
const BLUE_LIGHT = '#4f95e0';
const GREEN = '#3fa142';
const GREEN_LIGHT = '#62bb4a';
const GREEN_DARK = '#2f8034';
const PINK = '#ee6a82';
const MUSTARD_DARK = '#c98f1c';
const TEAL_DARK = '#226e69';
const CORAL_LIGHT = '#ec7a5f';
const WALL = '#fbf0d8';
const STONE = '#b98d5a';
const STONE_DARK = '#9c7346';
const STONE_LIGHT = '#d2ab78';
const COBBLES = ['#f3dfae', '#ead29c', '#f7e6bd', '#eedaa8'];
const PLATE = '#fff8ec';
const WATER = '#3d9be0';
const WATER_LIGHT = '#9fdcff';
const SMOKE = '#e4ded4';
const JAR = '#d6f1fb';
const GLOW: Paint = { c: '#ffe08a', glow: true };

const GLASS_DAY = new THREE.Color('#ffe08a');
const GLASS_NIGHT = new THREE.Color('#ffbd57');
const GLASS_DARK = new THREE.Color('#4d6478');
const ROOM_DARK = new THREE.Color('#6b4a33');

type Town = NonNullable<BuildingTick['town']>;
/** How a building looks with no word from the town (the kit sprite, the preview, the ghost). */
const ALIVE: Town = { joined: true, water: true, lit: 2, dishes: 3, jar: 0.5, cooking: true, staffed: true, gift: true };
const townOf = (k: BuildingTick): Town => k.town ?? ALIVE;
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

// ─── shared bits ────────────────────────────────────────────────────────────

/** A pane's own glow: warm and stronger at night when lit, dark glass (or a dark room) when not. */
interface Glass {
  mat: THREE.MeshStandardMaterial;
  set(on: boolean, night: number): void;
}

function glass(skin: Skin, off = GLASS_DARK): Glass {
  const mat = ownGlow(skin, '#ffe08a');
  const col = new THREE.Color();
  let last = '';
  return {
    mat,
    set(on, night) {
      const key = on ? 'on' + Math.round(night * 10) : 'off';
      if (key === last) return;
      last = key;
      if (on) setGlow(mat, col.copy(GLASS_DAY).lerp(GLASS_NIGHT, night), 0.3 + 0.7 * night);
      else setGlow(mat, off, 0);
    },
  };
}

/** Builds `draw`'s boxes as one mesh in `parent`, drawn with the pane's own material. */
function glassPart(kit: Kit, name: string, parent: THREE.Object3D, g: Glass, draw: (p: PartBuilder) => void): void {
  const p = kit.part(name, parent);
  draw(p);
  for (const m of p.done()) m.material = g.mat;
}

/** A window in a wall whose face is the plane z (facing +Z): frame, sill and cross bars in `p`, the pane in `g`. */
function windowZ(p: PartBuilder, g: PartBuilder, x: number, y: number, z: number, w: number, h: number, frame: string): void {
  const f = 0.07;
  g.box([w, h, 0.04], [x, y, z + 0.02], GLOW);
  p.box([w + 2 * f, f, 0.08], [x, y + h / 2 + f / 2, z + 0.04], frame);
  p.box([w + 2 * f + 0.08, f, 0.13], [x, y - h / 2 - f / 2, z + 0.065], frame);
  for (const s of [-1, 1]) p.box([f, h, 0.08], [x + s * (w / 2 + f / 2), y, z + 0.04], frame);
  p.box([0.04, h, 0.05], [x, y, z + 0.055], frame);
  p.box([w, 0.04, 0.05], [x, y, z + 0.055], frame);
}

/** The same in a wall whose face is the plane x, facing `s` (±1) along x. */
function windowX(p: PartBuilder, g: PartBuilder, x: number, y: number, z: number, w: number, h: number, frame: string, s: number): void {
  const f = 0.07;
  g.box([0.04, h, w], [x + s * 0.02, y, z], GLOW);
  p.box([0.08, f, w + 2 * f], [x + s * 0.04, y + h / 2 + f / 2, z], frame);
  p.box([0.13, f, w + 2 * f + 0.08], [x + s * 0.065, y - h / 2 - f / 2, z], frame);
  for (const k of [-1, 1]) p.box([0.08, h, f], [x + s * 0.04, y, z + k * (w / 2 + f / 2)], frame);
  p.box([0.05, h, 0.04], [x + s * 0.055, y, z], frame);
  p.box([0.05, 0.04, w], [x + s * 0.055, y, z], frame);
}

/** A door in a wall whose face is the plane z: a slab with two raised panels, a knob and a frame. */
function doorZ(p: PartBuilder, x: number, z: number, w: number, h: number, y0: number, colour: string, panel: string, frame: string): void {
  p.box([w, h, 0.06], [x, y0 + h / 2, z + 0.03], colour);
  for (const k of [0.3, 0.72]) p.box([w * 0.62, h * 0.27, 0.03], [x, y0 + h * k, z + 0.07], panel);
  p.box([0.07, 0.07, 0.06], [x + w * 0.32, y0 + h * 0.5, z + 0.09], MUSTARD);
  p.box([w + 0.16, 0.08, 0.1], [x, y0 + h + 0.04, z + 0.05], frame);
  for (const s of [-1, 1]) p.box([0.08, h, 0.1], [x + s * (w / 2 + 0.04), y0 + h / 2, z + 0.05], frame);
}

/** A round toy disc facing +Z (an octagon of four boxes), `s` across, `d` deep, centred at `at`. */
function discZ(p: PartBuilder, s: number, d: number, at: V3, paint: Paint): void {
  const t = s * 0.4142;
  p.box([s, t, d], at, paint);
  p.box([t, s, d], at, paint);
  p.box([s, t, d], at, paint, [0, 0, Math.PI / 4]);
  p.box([s, t, d], at, paint, [0, 0, -Math.PI / 4]);
}

/** Tiled slopes of a gable roof whose ridge runs along z: `rows` shingle strips a side, colours in turn. */
function roofAlongZ(p: PartBuilder, halfW: number, rise: number, y0: number, z0: number, depth: number, cols: readonly string[], rows: number, x0 = 0, thick = 0.12): void {
  const a = Math.atan2(rise, halfW);
  const L = Math.hypot(halfW, rise);
  for (const s of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const f = (i + 0.5) / rows;
      const lift = thick / 2 + (i % 2) * 0.014;
      p.box(
        [L / rows + 0.02, thick, depth],
        [x0 + s * halfW * (1 - f) + s * Math.sin(a) * lift, y0 + rise * f + Math.cos(a) * lift, z0],
        cols[i % cols.length],
        [0, 0, -s * a],
      );
    }
  }
}

/** The same with the ridge along x: the front slope faces the camera. */
function roofAlongX(p: PartBuilder, halfD: number, rise: number, y0: number, z0: number, width: number, cols: readonly string[], rows: number, x0 = 0, thick = 0.12): void {
  const a = Math.atan2(rise, halfD);
  const L = Math.hypot(halfD, rise);
  for (const s of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const f = (i + 0.5) / rows;
      const lift = thick / 2 + (i % 2) * 0.014;
      p.box(
        [width, thick, L / rows + 0.02],
        [x0, y0 + rise * f + Math.cos(a) * lift, z0 + s * halfD * (1 - f) + s * Math.sin(a) * lift],
        cols[i % cols.length],
        [s * a, 0, 0],
      );
    }
  }
}

/** A stepped gable under a roof whose ridge runs along z, in the plane z. */
function gableZ(p: PartBuilder, halfW: number, rise: number, y0: number, z: number, depth: number, colour: string, rows = 6, x0 = 0): void {
  const h = rise / rows;
  for (let i = 0; i < rows; i++) {
    const w = 2 * halfW * (1 - (i + 0.9) / rows);
    if (w > 0.04) p.box([w, h, depth], [x0, y0 + h * (i + 0.5), z], colour);
  }
}

/** A stepped gable under a roof whose ridge runs along x, in the plane x. */
function gableX(p: PartBuilder, halfD: number, rise: number, y0: number, x: number, thick: number, colour: string, rows = 6, z0 = 0): void {
  const h = rise / rows;
  for (let i = 0; i < rows; i++) {
    const w = 2 * halfD * (1 - (i + 0.9) / rows);
    if (w > 0.04) p.box([thick, h, w], [x, y0 + h * (i + 0.5), z0], colour);
  }
}

/** A wooden flower box under a window (its middle at `y`), full of leaves and blossoms. */
function flowerBox(p: PartBuilder, x: number, y: number, z: number, w: number): void {
  p.box([w, 0.16, 0.18], [x, y, z], WOOD);
  p.box([w + 0.04, 0.04, 0.2], [x, y + 0.08, z], WOOD_DARK);
  p.box([w - 0.06, 0.08, 0.13], [x, y + 0.12, z], GREEN);
  const n = Math.max(2, Math.round(w / 0.2));
  const blooms = [PINK, MUSTARD, CORAL, CREAM];
  for (let i = 0; i < n; i++) {
    const fx = x - w / 2 + (i + 0.5) * (w / n);
    const fz = z + (i % 2 ? 0.035 : -0.02);
    p.box([0.07, 0.06, 0.05], [fx + 0.04, y + 0.15, fz + 0.02], GREEN_LIGHT, [0, 0, 0.5]);
    p.box([0.09, 0.09, 0.09], [fx, y + 0.21, fz], blooms[i % blooms.length]);
    p.box([0.04, 0.04, 0.04], [fx, y + 0.265, fz], i % 4 === 1 ? CORAL : WARM);
  }
}

/** A round bush in a coral pot standing on the ground at (x, z). */
function pottedBush(p: PartBuilder, x: number, z: number, s = 1): void {
  p.box([0.34 * s, 0.22 * s, 0.34 * s], [x, 0.11 * s, z], CORAL);
  p.box([0.39 * s, 0.05 * s, 0.39 * s], [x, 0.235 * s, z], CORAL_DARK);
  p.box([0.44 * s, 0.3 * s, 0.44 * s], [x, 0.41 * s, z], GREEN);
  p.box([0.32 * s, 0.16 * s, 0.32 * s], [x + 0.02 * s, 0.61 * s, z - 0.01 * s], GREEN_LIGHT);
  p.box([0.28 * s, 0.2 * s, 0.05 * s], [x - 0.06 * s, 0.4 * s, z + 0.22 * s], GREEN_DARK);
  p.box([0.07 * s, 0.07 * s, 0.07 * s], [x + 0.13 * s, 0.56 * s, z + 0.19 * s], PINK);
  p.box([0.07 * s, 0.07 * s, 0.07 * s], [x - 0.15 * s, 0.5 * s, z + 0.17 * s], WARM);
  p.box([0.07 * s, 0.07 * s, 0.07 * s], [x + 0.05 * s, 0.71 * s, z + 0.08 * s], PINK);
}

/** Cobble tiles in a running bond over a rectangle (x0..x1, z0..z1), standing on `y`. */
function cobbles(p: PartBuilder, x0: number, x1: number, z0: number, z1: number, y: number, size: number, h: number, seed = 1): void {
  let s = seed * 7919;
  const rnd = (): number => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const gap = 0.035;
  const rows = Math.max(1, Math.round((z1 - z0) / size));
  const dz = (z1 - z0) / rows;
  for (let r = 0; r < rows; r++) {
    const cols = Math.max(1, Math.round((x1 - x0) / size));
    const dx = (x1 - x0) / cols;
    const shift = r % 2 ? dx / 2 : 0;
    const edges = [x0];
    for (let c = 1; c <= cols; c++) {
      const e = x0 + c * dx - shift;
      if (e > x0 + 0.05 && e < x1 - 0.05) edges.push(e);
    }
    edges.push(x1);
    for (let c = 0; c < edges.length - 1; c++) {
      const a = edges[c];
      const b = edges[c + 1];
      const hh = h * (0.85 + rnd() * 0.3);
      p.box([b - a - gap, hh, dz - gap], [(a + b) / 2, y + hh / 2, z0 + dz * (r + 0.5)], COBBLES[Math.floor(rnd() * COBBLES.length)]);
    }
  }
}

const CUBE = new THREE.BoxGeometry(1, 1, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

interface Smoke {
  /** `on`: puffing; `hard`: stop at once (asleep), no fading out. */
  update(dt: number, on: boolean, hard?: boolean): void;
}

/** Soft cubes of smoke rising from a chimney top at `at`, swelling and shrinking away; one draw. */
function chimneySmoke(skin: Skin, root: THREE.Object3D, at: V3, n = 5): Smoke {
  const mesh = new THREE.InstancedMesh(CUBE, skin.partMaterial(SMOKE), n);
  mesh.name = 'smoke';
  mesh.frustumCulled = false;
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, ZERO);
  root.add(mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  let amount = -1;
  let t = 0;
  return {
    update(dt, on, hard = false) {
      const want = on ? 1 : 0;
      if (amount < 0 || hard) amount = want;
      else amount += (want - amount) * Math.min(1, dt * 1.2);
      mesh.visible = amount > 0.02;
      if (!mesh.visible) return;
      t += dt;
      for (let i = 0; i < n; i++) {
        const life = (t * 0.42 + i / n) % 1;
        pos.set(at[0] + life * 0.32 + Math.sin(t * 1.7 + i * 2) * 0.05, at[1] + life * 1.1, at[2] + Math.cos(t * 1.3 + i) * 0.04);
        const s = (0.08 + 0.22 * Math.sin(Math.PI * life) ** 0.7) * amount;
        scl.set(s, s, s);
        q.setFromEuler(e.set(life * 2 + i, life * 3, 0));
        mesh.setMatrixAt(i, m.compose(pos, q, scl));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ─── the hall ───────────────────────────────────────────────────────────────

/** Where the hall's turret, belfry or clock tower stands: on the ridge, over the middle of the hall. */
const HALL_CZ = -0.55;
/** The pennant's height on the turret (level 1), the belfry (2), the clock tower (3) and its golden dome (4). */
const FLAG_YS = [4.12, 4.29, 5.58, 5.9];
/** The pennant's colour and its dark hem for each town (`town.flag`): 0 coral, 1 blue, 2 green. */
const FLAG_COLOURS: [string, string][] = [
  [CORAL, CORAL_DARK],
  [BLUE, BLUE_DARK],
  [GREEN, GREEN_DARK],
];
/** Where the bell hangs from in the belfry (level 2) and in the tower (3), and its size there. */
const BELL_Y2 = 3.08;
const BELL_Y3 = 4.24;
const BELL_S3 = 1.2;
/** The clock on the tower's front: its middle, and how far it leans back to face the steep camera. */
const CLOCK_Y = 3.2;
const CLOCK_Z = HALL_CZ + 0.55;
const CLOCK_TILT = 0.3;
/** The joy shelf over the door: its middle and its tilt (front edge down, facing the steep camera). */
const JOY_Y = 1.47;
const JOY_Z = 0.465;
const JOY_A = 0.55;
const JOY_D = 0.34;
const JOY_STUDS = 8;
/** How long a newly lit stud takes to settle from its pop (seconds). */
const JOY_POP = 0.3;
const C_JOY_ON = new THREE.Color(WARM);
const C_JOY_OFF = new THREE.Color(TEAL);

/** A box on a plane through `c`, turned by `ax` about x (+ = front edge down); `at` is in the plane's own space. */
function tiltedBox(p: PartBuilder, c: V3, ax: number, size: V3, at: V3, paint: Paint, rz = 0): void {
  const s = Math.sin(ax);
  const k = Math.cos(ax);
  p.box(size, [c[0] + at[0], c[1] + at[1] * k - at[2] * s, c[2] + at[1] * s + at[2] * k], paint, [ax, 0, rz]);
}

/** A round disc facing the plane's +Z (four boxes, the toy way), on a tilted plane as `tiltedBox`. */
function tiltedDisc(p: PartBuilder, c: V3, ax: number, size: number, depth: number, at: V3, paint: Paint): void {
  const t = size * 0.4142;
  tiltedBox(p, c, ax, [size, t, depth], at, paint);
  tiltedBox(p, c, ax, [t, size, depth], at, paint);
  tiltedBox(p, c, ax, [size, t, depth], at, paint, Math.PI / 4);
  tiltedBox(p, c, ax, [size, t, depth], at, paint, -Math.PI / 4);
}

/**
 * The town hall, on a stone plinth over the back two rows: cream walls with mustard corner pilasters
 * and cornice, a blue tiled gable roof facing the front with a diamond window in the gable, a teal
 * door in the middle, lit windows either side and on the ends, a stone step, a cobble path and two
 * potted bushes on the doorstep row. It grows with the town (`town.level`), all three built at once
 * and switched by `visible`: a little shuttered turret on the ridge with a pennant in the town's colour
 * (`town.flag`: coral, blue or green) (1); an open
 * belfry with a mustard bell swinging gently (2); a clock tower out of the roof, a round cream clock
 * leaning back a little with two dark hands slowly going round, the bell in the open belfry over it,
 * a stepped blue spire with the pennant, and a second, teal pennant over the front gable (3); the same
 * tower crowned with a golden dome, wider than the tower, golden finials at its corners, a little
 * lantern and a golden spire carrying the pennant (4). In the town's festival (`town.feast`) a string
 * of bulbs along the front gable and the side eaves blinks in turn, coral, mustard and teal.
 * Over the door a dark wooden shelf leans out towards the camera with the town's joy (`town.joy`):
 * eight round studs in a gentle arch, the lit ones glowing gold, the rest teal; a newly lit one pops.
 */
export function createCityHall(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_hall';
  const kit = new Kit('city_hall', skin);
  const p = kit.part('hall', root);
  const g = kit.part('hallGlass', root);
  const pane = glass(skin);
  const FZ = 0.3;
  // the plinth, the walls with a stone skirting, pilasters at the corners, the cornice
  p.box([2.9, 0.14, 1.98], [0, 0.07, -0.5], STONE);
  p.box([2.94, 0.05, 2.02], [0, 0.165, -0.5], STONE_LIGHT);
  p.box([2.6, 1.45, 1.7], [0, 0.915, -0.55], CREAM);
  p.box([2.64, 0.16, 1.74], [0, 0.27, -0.55], STONE_LIGHT);
  for (const sx of [-1, 1]) for (const z of [FZ, -1.4]) p.box([0.18, 1.45, 0.18], [sx * 1.3, 0.915, z], MUSTARD);
  p.box([2.82, 0.12, 1.92], [0, 1.7, -0.55], MUSTARD);
  // the blue gable roof, ridge front to back, the cream gables under it with a diamond window
  roofAlongZ(p, 1.5, 0.78, 1.76, -0.55, 2.06, [BLUE, BLUE_LIGHT], 4);
  p.box([0.2, 0.14, 2.1], [0, 2.61, -0.55], BLUE_DARK);
  gableZ(p, 1.38, 0.74, 1.76, FZ - 0.05, 0.1, CREAM);
  gableZ(p, 1.38, 0.74, 1.76, -1.35, 0.1, CREAM);
  p.box([0.34, 0.34, 0.04], [0, 2.06, FZ + 0.02], MUSTARD, [0, 0, Math.PI / 4]);
  g.box([0.22, 0.22, 0.04], [0, 2.06, FZ + 0.045], GLOW, [0, 0, Math.PI / 4]);
  p.box([0.03, 0.3, 0.03], [0, 2.06, FZ + 0.07], MUSTARD);
  const CZ = HALL_CZ;
  // the door, and the joy shelf over it: a dark board leaning out on two mustard brackets, a mustard lip
  doorZ(p, 0, FZ, 0.6, 0.9, 0.19, TEAL, MINT, WOOD_DARK);
  const JOY: V3 = [0, JOY_Y, JOY_Z];
  tiltedBox(p, JOY, JOY_A, [1.62, 0.07, JOY_D], [0, 0, 0], WOOD_DARK);
  tiltedBox(p, JOY, JOY_A, [1.66, 0.06, 0.06], [0, 0.01, JOY_D / 2], MUSTARD);
  for (const sx of [-1, 1]) {
    tiltedBox(p, JOY, JOY_A, [0.06, 0.08, JOY_D + 0.04], [sx * 0.8, 0.01, 0], MUSTARD);
    p.box([0.08, 0.3, 0.12], [sx * 0.48, JOY_Y - 0.11, FZ + 0.06], MUSTARD_DARK);
  }
  // windows: two in front, one on each end
  for (const sx of [-1, 1]) {
    windowZ(p, g, sx * 0.82, 0.98, FZ, 0.42, 0.52, TEAL);
    windowX(p, g, sx * 1.3, 0.98, -0.55, 0.5, 0.52, TEAL, sx);
  }
  // the step, a cobble path and two potted bushes on the doorstep row
  p.box([1.0, 0.1, 0.3], [0, 0.05, 0.65], STONE_LIGHT);
  p.box([1.04, 0.03, 0.04], [0, 0.1, 0.8], STONE);
  cobbles(p, -0.42, 0.42, 0.82, 1.48, 0, 0.3, 0.05, 3);
  for (const sx of [-1, 1]) pottedBush(p, sx * 1.02, 1.0, 0.95);
  p.done();
  for (const m of g.done()) m.material = pane.mat;

  // level 1: a little turret on the ridge with a shuttered window, a stepped blue cap and the pole
  const turret = new THREE.Group();
  turret.name = 'turret';
  root.add(turret);
  const u = kit.part('turret', turret);
  u.box([0.62, 0.7, 0.62], [0, 2.675, CZ], CREAM);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) u.box([0.08, 0.7, 0.08], [sx * 0.31, 2.675, CZ + sz * 0.31], MUSTARD);
  u.box([0.28, 0.34, 0.03], [0, 2.77, CZ + 0.315], MUSTARD);
  u.box([0.2, 0.26, 0.03], [0, 2.77, CZ + 0.33], TEAL);
  u.box([0.025, 0.26, 0.03], [0, 2.77, CZ + 0.345], TEAL_DARK);
  u.box([0.32, 0.05, 0.06], [0, 2.6, CZ + 0.33], MUSTARD);
  u.box([0.76, 0.08, 0.76], [0, 3.06, CZ], MUSTARD);
  u.box([0.66, 0.12, 0.66], [0, 3.16, CZ], BLUE);
  u.box([0.48, 0.12, 0.48], [0, 3.28, CZ], BLUE_LIGHT);
  u.box([0.3, 0.12, 0.3], [0, 3.4, CZ], BLUE);
  u.box([0.14, 0.1, 0.14], [0, 3.51, CZ], BLUE_DARK);
  u.box([0.05, 0.76, 0.05], [0, 3.94, CZ], STEEL);
  u.box([0.12, 0.12, 0.12], [0, 4.36, CZ], MUSTARD);
  u.done();

  // level 2: an open belfry on the ridge (a cream base, four posts under arched lintels, the bell's beam)
  const belfry = new THREE.Group();
  belfry.name = 'belfry';
  root.add(belfry);
  const f = kit.part('belfry', belfry);
  f.box([0.62, 0.34, 0.62], [0, 2.49, CZ], CREAM);
  f.box([0.72, 0.05, 0.72], [0, 2.685, CZ], MUSTARD);
  f.box([0.5, 0.02, 0.5], [0, 2.715, CZ], WOOD_DARK);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) f.box([0.11, 0.48, 0.11], [sx * 0.29, 2.95, CZ + sz * 0.29], CREAM);
    // the lintels, with a little corner under each end so the openings read as arches
    f.box([0.69, 0.09, 0.1], [0, 3.145, CZ + sx * 0.29], MUSTARD);
    f.box([0.1, 0.09, 0.69], [sx * 0.29, 3.145, CZ], MUSTARD);
    for (const s2 of [-1, 1]) {
      f.box([0.07, 0.06, 0.1], [s2 * 0.2, 3.07, CZ + sx * 0.29], CREAM);
      f.box([0.1, 0.06, 0.07], [sx * 0.29, 3.07, CZ + s2 * 0.2], CREAM);
    }
  }
  f.box([0.52, 0.05, 0.05], [0, BELL_Y2 + 0.04, CZ], WOOD_DARK);
  f.box([0.78, 0.08, 0.78], [0, 3.23, CZ], MUSTARD);
  f.box([0.66, 0.12, 0.66], [0, 3.33, CZ], BLUE);
  f.box([0.48, 0.12, 0.48], [0, 3.45, CZ], BLUE_LIGHT);
  f.box([0.3, 0.12, 0.3], [0, 3.57, CZ], BLUE);
  f.box([0.14, 0.1, 0.14], [0, 3.68, CZ], BLUE_DARK);
  f.box([0.05, 0.76, 0.05], [0, 4.11, CZ], STEEL);
  f.box([0.12, 0.12, 0.12], [0, 4.53, CZ], MUSTARD);
  f.done();

  // level 3: the clock tower out of the roof, the clock leaning back, the open belfry, the spire
  const tower = new THREE.Group();
  tower.name = 'tower';
  root.add(tower);
  const w = kit.part('tower', tower);
  w.box([0.86, 1.5, 0.86], [0, 2.95, CZ], CREAM);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) w.box([0.13, 1.5, 0.13], [sx * 0.43, 2.95, CZ + sz * 0.43], MUSTARD);
  w.box([0.94, 0.08, 0.94], [0, 2.7, CZ], MUSTARD);
  w.box([1.0, 0.1, 1.0], [0, 3.75, CZ], MUSTARD);
  // the clock: a blue rim, a cream face, four dark marks; a mustard ledge under it
  const CL: V3 = [0, CLOCK_Y, CLOCK_Z];
  tiltedDisc(w, CL, -CLOCK_TILT, 0.66, 0.06, [0, 0, -0.01], BLUE);
  tiltedDisc(w, CL, -CLOCK_TILT, 0.55, 0.04, [0, 0, 0.02], PLATE);
  for (const [mx, my] of [[0, 0.21], [0.21, 0], [0, -0.21], [-0.21, 0]]) tiltedBox(w, CL, -CLOCK_TILT, [0.05, 0.05, 0.02], [mx, my, 0.045], INK);
  w.box([0.6, 0.06, 0.2], [0, CLOCK_Y - 0.33, CZ + 0.5], MUSTARD);
  // the belfry: mustard posts going on from the pilasters, cream lintels, the bell's beam
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) w.box([0.14, 0.56, 0.14], [sx * 0.4, 4.08, CZ + sz * 0.4], MUSTARD);
    w.box([0.94, 0.1, 0.12], [0, 4.31, CZ + sx * 0.4], CREAM);
    w.box([0.12, 0.1, 0.94], [sx * 0.4, 4.31, CZ], CREAM);
    for (const s2 of [-1, 1]) {
      w.box([0.08, 0.07, 0.12], [s2 * 0.29, 4.225, CZ + sx * 0.4], CREAM);
      w.box([0.12, 0.07, 0.08], [sx * 0.4, 4.225, CZ + s2 * 0.29], CREAM);
    }
  }
  w.box([0.72, 0.05, 0.05], [0, BELL_Y3 + 0.05, CZ], WOOD_DARK);
  w.box([1.0, 0.08, 1.0], [0, 4.4, CZ], MUSTARD);
  // a dark floor in the belfry, so the bell shows against it from above
  w.box([0.7, 0.02, 0.7], [0, 3.81, CZ], WOOD_DARK);
  // the second pennant's pole out of the roof's front right corner
  w.box([0.05, 0.62, 0.05], [1.1, 2.31, 0.22], STEEL);
  w.box([0.09, 0.09, 0.09], [1.1, 2.64, 0.22], MUSTARD);
  w.done();
  // the clock's hands: the short one and the long one, on the clock's tilted plane
  const clock = new THREE.Group();
  clock.position.set(...CL);
  clock.rotation.x = -CLOCK_TILT;
  tower.add(clock);
  const hourHand = new THREE.Group();
  const minuteHand = new THREE.Group();
  clock.add(hourHand, minuteHand);
  kit.part('hourHand', hourHand).box([0.055, 0.17, 0.02], [0, 0.07, 0.05], INK).done();
  kit
    .part('minuteHand', minuteHand)
    .box([0.04, 0.23, 0.02], [0, 0.1, 0.068], INK)
    .box([0.075, 0.075, 0.02], [0, 0, 0.085], MUSTARD)
    .done();
  // the second pennant: teal with a cream spot, waving on its own
  const flag2 = new THREE.Group();
  flag2.position.set(1.125, 2.5, 0.22);
  tower.add(flag2);
  kit
    .part('flag2', flag2)
    .box([0.24, 0.2, 0.03], [0.12, 0, 0], TEAL)
    .box([0.12, 0.11, 0.03], [0.29, 0, 0], TEAL)
    .box([0.24, 0.03, 0.035], [0.12, -0.09, 0], TEAL_DARK)
    .box([0.08, 0.08, 0.04], [0.13, 0.005, 0], CREAM)
    .done();

  // level 3: the stepped blue spire over the belfry, the pole and its knob
  const spire = new THREE.Group();
  spire.name = 'spire';
  tower.add(spire);
  kit
    .part('spire', spire)
    .box([0.86, 0.12, 0.86], [0, 4.5, CZ], BLUE)
    .box([0.66, 0.12, 0.66], [0, 4.62, CZ], BLUE_LIGHT)
    .box([0.46, 0.12, 0.46], [0, 4.74, CZ], BLUE)
    .box([0.28, 0.12, 0.28], [0, 4.86, CZ], BLUE_LIGHT)
    .box([0.14, 0.1, 0.14], [0, 4.97, CZ], BLUE_DARK)
    .box([0.05, 0.76, 0.05], [0, 5.4, CZ], STEEL)
    .box([0.12, 0.12, 0.12], [0, 5.82, CZ], MUSTARD)
    .done();

  // level 4: a golden dome over the belfry, wider than the tower, golden finials at its corners,
  // a little lantern and a golden spire that is the pennant's pole
  const dome = new THREE.Group();
  dome.name = 'dome';
  tower.add(dome);
  const dm = kit.part('dome', dome);
  octagon(dm, 1.02, 0.1, 4.44, MUSTARD_DARK, 0, CZ);
  const DOME: [number, number][] = [[1.12, 0.16], [1.06, 0.16], [0.94, 0.14], [0.76, 0.12], [0.54, 0.1], [0.3, 0.08]];
  let dy = 4.54;
  DOME.forEach(([s, h], i) => {
    octagon(dm, s, h, dy, i % 2 ? MUSTARD : WARM, 0, CZ);
    dy += h;
  });
  // a bright band round the dome's belly
  octagon(dm, 1.15, 0.04, 4.62, '#fff1b8', 0, CZ);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      dm.box([0.12, 0.1, 0.12], [sx * 0.46, 4.49, CZ + sz * 0.46], MUSTARD_DARK);
      dm.box([0.08, 0.14, 0.08], [sx * 0.46, 4.61, CZ + sz * 0.46], WARM);
      dm.box([0.05, 0.05, 0.05], [sx * 0.46, 4.71, CZ + sz * 0.46], MUSTARD);
    }
  }
  // the lantern on top: four little posts and a cap, then the spire
  dm.box([0.24, 0.04, 0.24], [0, dy + 0.02, CZ], MUSTARD_DARK);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) dm.box([0.05, 0.18, 0.05], [sx * 0.08, dy + 0.13, CZ + sz * 0.08], WARM);
  dm.box([0.12, 0.16, 0.12], [0, dy + 0.12, CZ], WOOD_DARK);
  dm.box([0.26, 0.05, 0.26], [0, dy + 0.245, CZ], MUSTARD);
  dm.box([0.16, 0.08, 0.16], [0, dy + 0.31, CZ], WARM);
  dm.box([0.05, FLAG_YS[3] + 0.2 - (dy + 0.35), 0.05], [0, (FLAG_YS[3] + 0.2 + dy + 0.35) / 2, CZ], WARM);
  dm.box([0.13, 0.13, 0.13], [0, FLAG_YS[3] + 0.26, CZ], WARM);
  dm.done();

  // the festival: a string of bulbs along the front gable's eaves and both side eaves, blinking in turn
  // in coral, mustard and teal (one glow per colour, so three draws); built once, hidden otherwise
  const feast = new THREE.Group();
  feast.name = 'feast';
  feast.visible = false;
  root.add(feast);
  const FEAST_COLOURS = [new THREE.Color('#ff6a4a'), new THREE.Color(WARM), new THREE.Color('#3fc4b8')];
  const bulbMats = FEAST_COLOURS.map((c) => {
    const m = ownGlow(skin, '#ffffff');
    setGlow(m, c, 1);
    return m;
  });
  const wire = kit.part('feastWire', feast);
  const bulbParts = FEAST_COLOURS.map((_, i) => kit.part(`feastBulb${i}`, feast));
  let nBulb = 0;
  const bulb = (x: number, y: number, z: number): void => {
    wire.box([0.05, 0.04, 0.05], [x, y + 0.045, z], CHARCOAL);
    bulbParts[nBulb++ % 3].box([0.14, 0.16, 0.14], [x, y - 0.05, z], GLOW);
  };
  // the front gable's two slopes, just in front of the roof's edge, and the apex
  const RZ = 0.52;
  const rakeY = (x: number): number => 1.76 + 0.78 * (1 - Math.abs(x) / 1.5) + 0.12;
  for (const s of [-1, 1]) wire.beam([s * 1.5, rakeY(1.5) + 0.04, RZ], [0, rakeY(0) + 0.04, RZ], 0.025, CHARCOAL);
  for (let i = -6; i <= 6; i++) {
    const x = (i / 6) * 1.42;
    bulb(x, rakeY(x), RZ);
  }
  // the side eaves, under the roof's lower edge
  for (const s of [-1, 1]) {
    wire.box([0.025, 0.025, 1.9], [s * 1.54, 1.76, -0.55], CHARCOAL);
    for (let i = 0; i < 6; i++) bulb(s * 1.54, 1.72, -1.4 + i * 0.34);
  }
  wire.done();
  bulbParts.forEach((bp, i) => {
    for (const m of bp.done()) m.material = bulbMats[i];
  });

  // the bell (levels 2, 3): hung by its top, swinging a little from side to side
  const bell = new THREE.Group();
  bell.name = 'bell';
  root.add(bell);
  const b = kit.part('bell', bell);
  b.box([0.04, 0.06, 0.04], [0, -0.01, 0], MUSTARD_DARK);
  octagon(b, 0.1, 0.05, -0.07, MUSTARD_DARK);
  octagon(b, 0.18, 0.08, -0.15, WARM);
  octagon(b, 0.22, 0.1, -0.25, WARM);
  octagon(b, 0.29, 0.05, -0.3, MUSTARD_DARK);
  b.box([0.03, 0.12, 0.02], [-0.05, -0.19, 0.115], '#fff1b8');
  b.box([0.07, 0.07, 0.07], [0, -0.33, 0], WOOD_DARK);
  b.done();

  // the joy ring: eight studs in a gentle arch on the shelf, each its own glow so it can light and pop
  const joyStuds: THREE.Group[] = [];
  const joyMats: THREE.MeshStandardMaterial[] = [];
  const joyPop: number[] = [];
  for (let i = 0; i < JOY_STUDS; i++) {
    const x = (i - (JOY_STUDS - 1) / 2) * 0.175;
    const up = -0.055 + 0.11 * (1 - (x / 0.7) ** 2);
    const s = new THREE.Group();
    const sn = Math.sin(JOY_A);
    const cs = Math.cos(JOY_A);
    s.position.set(x, JOY_Y + 0.035 * cs + up * sn, JOY_Z + 0.035 * sn - up * cs);
    s.rotation.x = JOY_A;
    root.add(s);
    const sb = kit.part(`joy${i}`, s);
    octagon(sb, 0.15, 0.07, 0, GLOW);
    const mat = ownGlow(skin, WARM);
    for (const m of sb.done()) m.material = mat;
    joyStuds.push(s);
    joyMats.push(mat);
    joyPop.push(JOY_POP);
  }

  // the pennant: two pieces that wave, the outer one following the inner. One set per town colour,
  // all in the kit's shared plastic (no material of its own), so a hall shows its town's by `visible`
  const flag = new THREE.Group();
  flag.position.set(0.025, FLAG_YS[0], CZ);
  root.add(flag);
  const tip = new THREE.Group();
  tip.position.set(0.32, 0, 0);
  flag.add(tip);
  const flagSets: THREE.Mesh[][] = FLAG_COLOURS.map(([c, dark], i) => [
    ...kit
      .part(`flagA${i}`, flag)
      .box([0.32, 0.34, 0.035], [0.16, 0, 0], c)
      .box([0.32, 0.04, 0.04], [0.16, -0.15, 0], dark)
      .box([0.11, 0.08, 0.045], [0.15, -0.035, 0], CREAM)
      .box([0.13, 0.04, 0.045], [0.15, 0.025, 0], CREAM)
      .box([0.07, 0.04, 0.045], [0.15, 0.06, 0], CREAM)
      .done(),
    ...kit
      .part(`flagB${i}`, tip)
      .box([0.18, 0.26, 0.035], [0.09, 0.01, 0], c)
      .box([0.14, 0.14, 0.035], [0.25, 0.03, 0], c)
      .box([0.18, 0.04, 0.04], [0.09, -0.11, 0], dark)
      .done(),
  ]);
  const showFlag = (n: number): void => flagSets.forEach((set, i) => set.forEach((m) => (m.visible = i === n)));
  showFlag(0);

  markShadows(root);
  let t = 0;
  let shownLevel = 0;
  let shownJoy = -1;
  let shownFlag = 0;
  let shownBulb = -1;
  return {
    root,
    update(dt, k) {
      const awake = townOf(k).joined;
      const flagN = clamp(Math.round(k.town?.flag ?? 0), 0, FLAG_COLOURS.length - 1);
      if (flagN !== shownFlag) showFlag((shownFlag = flagN));
      pane.set(awake, k.night);
      if (awake) t += dt;
      flag.rotation.y = 0.22 * Math.sin(t * 2.6);
      tip.rotation.y = 0.5 * Math.sin(t * 2.6 - 1.2);

      // no word from the town (the kit sprite, the preview): the young hall, no joy yet
      const level = k.town ? clamp(Math.round(k.town.level ?? 1), 1, 4) : 1;
      if (level !== shownLevel) {
        shownLevel = level;
        turret.visible = level === 1;
        belfry.visible = level === 2;
        tower.visible = level >= 3;
        spire.visible = level === 3;
        dome.visible = level === 4;
        bell.visible = level >= 2;
        bell.position.set(0, level >= 3 ? BELL_Y3 : BELL_Y2, CZ);
        bell.scale.setScalar(level >= 3 ? BELL_S3 : 1);
        flag.position.y = FLAG_YS[level - 1];
      }
      // the festival's bulbs: one colour bright at a time, going round
      const party = !!k.town?.feast;
      if (party !== feast.visible) feast.visible = party;
      if (party) {
        const on = Math.floor(t * 3) % 3;
        if (on !== shownBulb) {
          shownBulb = on;
          bulbMats.forEach((m, i) => setGlow(m, FEAST_COLOURS[i], i === on ? 1.8 : 0.2));
        }
      }
      if (level >= 2) bell.rotation.z = 0.2 * Math.sin(t * 2.1);
      if (level >= 3) {
        // the clock starts at ten past ten; the long hand goes round in two minutes
        minuteHand.rotation.z = -Math.PI * 2 * (10 / 60 + t / 120);
        hourHand.rotation.z = -Math.PI * 2 * (10 / 12 + 10 / 720 + t / 1440);
        flag2.rotation.y = 0.25 * Math.sin(t * 2.9 + 0.8);
      }

      const joy = k.town ? clamp(Math.round(k.town.joy ?? 0), 0, JOY_STUDS) : 0;
      if (joy !== shownJoy) {
        for (let i = 0; i < JOY_STUDS; i++) {
          const on = i < joy;
          setGlow(joyMats[i], on ? C_JOY_ON : C_JOY_OFF, on ? 0.9 : 0);
          // only a stud that lights while the hall is standing pops, not the ones it starts with
          if (on && shownJoy >= 0 && i >= shownJoy) joyPop[i] = 0;
        }
        shownJoy = joy;
      }
      for (let i = 0; i < JOY_STUDS; i++) {
        if (joyPop[i] >= JOY_POP) continue;
        joyPop[i] = Math.min(JOY_POP, joyPop[i] + dt);
        const e = 1 - joyPop[i] / JOY_POP;
        joyStuds[i].scale.setScalar(1 + 0.5 * e * e);
      }
    },
  };
}

// ─── the townsfolk's house ──────────────────────────────────────────────────

/** The four front windows, in the order they light (the inner two first). */
const HOUSE_WINDOWS = [-0.72, 0.72, -1.3, 1.3];

/**
 * A long cosy house for townsfolk on a stone plinth over the back two rows: warm white walls with
 * wooden corner posts, a coral tiled roof sloping to the front, a stone chimney, a blue door and
 * four teal-framed windows that light one per resident at home, with flower boxes under them; a
 * cobble path and two potted bushes in front. Level 1 adds a porch (a deck, two posts, a teal-and-
 * cream striped awning and a header brick whose two studs turn gold with the level); level 2 a
 * dormer on the roof with its own window. The chimney smokes while somebody is home.
 */
export function createCityHouse(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_house';
  const kit = new Kit('city_house', skin);
  const p = kit.part('house', root);
  const FZ = 0.3;
  p.box([3.92, 0.14, 1.98], [0, 0.07, -0.5], STONE);
  p.box([3.96, 0.05, 2.02], [0, 0.165, -0.5], STONE_LIGHT);
  p.box([3.6, 1.43, 1.7], [0, 0.905, -0.55], WALL);
  for (const sx of [-1, 1]) for (const z of [FZ, -1.4]) p.box([0.16, 1.43, 0.16], [sx * 1.8, 0.905, z], WOOD);
  p.box([3.76, 0.1, 1.86], [0, 1.67, -0.55], WOOD);
  // the coral roof, sloping to the front and back, white gables at the ends
  roofAlongX(p, 1.05, 0.8, 1.72, -0.55, 4.0, [CORAL, CORAL_LIGHT], 4);
  p.box([4.06, 0.14, 0.22], [0, 2.59, -0.55], CORAL_DARK);
  for (const sx of [-1, 1]) gableX(p, 0.98, 0.76, 1.72, sx * 1.75, 0.1, WALL, 6, -0.55);
  // the chimney out of the back slope
  p.box([0.34, 0.95, 0.34], [1.15, 2.35, -0.95], STONE);
  p.box([0.38, 0.06, 0.38], [1.15, 2.62, -0.95], STONE_LIGHT);
  p.box([0.44, 0.08, 0.44], [1.15, 2.86, -0.95], CHARCOAL);
  // the door, the window frames and the flower boxes
  doorZ(p, 0, FZ, 0.56, 0.95, 0.19, BLUE, BLUE_LIGHT, WOOD);
  const panes: Glass[] = [];
  HOUSE_WINDOWS.forEach((x, i) => {
    const pane = glass(skin);
    panes.push(pane);
    glassPart(kit, `pane${i}`, root, pane, (g) => windowZ(p, g, x, 0.98, FZ, 0.4, 0.48, TEAL));
  });
  for (const sx of [-1, 1]) flowerBox(p, sx * 1.01, 0.6, FZ + 0.09, 1.12);
  // the path and two bushes on the front row
  cobbles(p, -0.4, 0.4, 0.55, 1.48, 0, 0.3, 0.05, 5);
  for (const sx of [-1, 1]) pottedBush(p, sx * 1.62, 1.05, 0.9);
  p.done();

  // level 1: the porch
  const porch = new THREE.Group();
  porch.name = 'porch';
  root.add(porch);
  const q = kit.part('porch', porch);
  q.box([1.76, 0.15, 0.7], [0, 0.075, 0.85], WOOD);
  for (const z of [0.62, 0.85, 1.08]) q.box([1.78, 0.02, 0.03], [0, 0.155, z], WOOD_DARK);
  q.box([0.7, 0.08, 0.2], [0, 0.04, 1.3], STONE_LIGHT);
  for (const sx of [-1, 1]) q.box([0.1, 1.17, 0.1], [sx * 0.8, 0.735, 1.15], WOOD_DARK);
  q.box([1.8, 0.12, 0.14], [0, 1.38, 1.15], TEAL);
  for (const sx of [-1, 1]) octagon(q, 0.13, 0.025, 1.44, TEAL_DARK, sx * 0.22, 1.15);
  const AW = 6;
  const aA = Math.atan2(0.22, 0.62);
  const aL = Math.hypot(0.22, 0.62);
  for (let i = 0; i < AW; i++) {
    const x = -0.9 + (i + 0.5) * (1.8 / AW);
    const c = i % 2 ? CREAM : TEAL;
    q.box([1.8 / AW, 0.05, aL], [x, 1.58, 0.46 + 0.31], c, [aA, 0, 0]);
    q.box([1.8 / AW - 0.04, 0.1, 0.04], [x, 1.42, 1.08], c);
  }
  q.done();
  // the level's gold studs on the porch header
  const studs = [-1, 1].map((sx, i) => {
    const s = new THREE.Group();
    s.position.set(sx * 0.22, 1.44, 1.15);
    porch.add(s);
    const b = kit.part(`stud${i}`, s);
    octagon(b, 0.12, 0.07, 0, WARM);
    b.done();
    return s;
  });

  // level 2: the dormer on the front slope
  const dormer = new THREE.Group();
  dormer.name = 'dormer';
  root.add(dormer);
  const DX = -0.95;
  const d = kit.part('dormer', dormer);
  d.box([0.62, 0.5, 0.6], [DX, 2.14, -0.18], WALL);
  for (const sx of [-1, 1]) d.box([0.08, 0.5, 0.08], [DX + sx * 0.31, 2.14, 0.1], WOOD);
  roofAlongZ(d, 0.42, 0.26, 2.39, -0.17, 0.72, [CORAL], 1, DX, 0.1);
  d.box([0.12, 0.1, 0.74], [DX, 2.67, -0.17], CORAL_DARK);
  gableZ(d, 0.36, 0.24, 2.39, 0.08, 0.06, WALL, 3, DX);
  const dormerPane = glass(skin);
  glassPart(kit, 'dormerPane', dormer, dormerPane, (g) => windowZ(d, g, DX, 2.14, 0.12, 0.3, 0.26, TEAL));
  d.done();

  const smoke = chimneySmoke(skin, root, [1.15, 2.95, -0.95]);
  markShadows(root);
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const awake = town.joined;
      const n = awake ? clamp(Math.round(town.lit), 0, 4) : 0;
      panes.forEach((pane, i) => pane.set(i < n, k.night));
      dormerPane.set(n > 0, k.night);
      const lv = clamp(Math.round(k.level ?? 0), 0, 2);
      porch.visible = lv >= 1;
      dormer.visible = lv >= 2;
      studs.forEach((s, i) => (s.visible = i < lv));
      // no smoke in the sprite, the preview or the ghost: a still puff reads as a lump
      smoke.update(dt, !!k.town && n > 0, !awake || !k.town);
    },
  };
}

// ─── the restaurant ─────────────────────────────────────────────────────────

/** The counter's top (where dishes stand) and the pot's place on it. */
const COUNTER_Y = 0.95;
const COUNTER_Z = -0.26;
const POT_X = 0.7;
const TABLES_X = [-1.0, 0.8];
const TABLE_Z = 0.8;
const DECK_Y = 0.06;

/** Where things stand on a restaurant, in its own space (origin at the floor centre, front +Z). */
export const RESTAURANT = {
  /** Guests at the terrace tables: where their feet stand on the deck, two at each table, facing it across. */
  seats: TABLES_X.flatMap((x) => [
    [x - 0.48, DECK_Y, TABLE_Z],
    [x + 0.48, DECK_Y, TABLE_Z],
  ]) as [number, number, number][],
  /** Ready portions on the counter (the counter's top surface). */
  counter: [0, 1, 2, 3, 4, 5].map((i) => [-1.62 + i * 0.38, COUNTER_Y, COUNTER_Z]) as [number, number, number][],
  /** The coin jar's stand by the door (its foot on the deck; the model builds the jar on it). */
  jar: [1.74, DECK_Y, -0.24] as [number, number, number],
  /**
   * Where the cook's feet stand, facing +Z: at the counter's end by the pot, in front of the kitchen
   * door, between the counter and the jar (the counter is flush with the kitchen wall: no room behind it).
   */
  cook: [1.3, DECK_Y, 0.12] as [number, number, number],
};

/** A coin jar (the restaurant's, the bakery's). */
export interface CoinJar {
  /** `fill` 0 empty … 1 full; the coins rise towards it. */
  update(dt: number, fill: number): void;
}

/**
 * A glass coin jar on a wooden stand whose foot is at `at`: the stand and the jar go into the static
 * part `p` (clear back and sides, the front left open so the coins show, glints at its corners, a
 * mustard lid with a slot); the coins are a pile of gold layers of their own, scaled up as it fills.
 */
export function coinJar(kit: Kit, p: PartBuilder, root: THREE.Object3D, at: V3): CoinJar {
  const [jx, jy, jz] = at;
  p.box([0.3, 0.04, 0.3], [jx, jy + 0.02, jz], WOOD_DARK);
  p.box([0.1, 0.5, 0.1], [jx, jy + 0.29, jz], WOOD_DARK);
  p.box([0.34, 0.05, 0.34], [jx, jy + 0.565, jz], CREAM);
  const JB = jy + 0.59;
  p.box([0.26, 0.02, 0.26], [jx, JB + 0.01, jz], JAR);
  p.box([0.28, 0.3, 0.02], [jx, JB + 0.15, jz - 0.13], { c: JAR, clear: true });
  for (const s of [-1, 1]) {
    p.box([0.02, 0.3, 0.24], [jx + s * 0.13, JB + 0.15, jz], { c: JAR, clear: true });
    p.box([0.03, 0.3, 0.03], [jx + s * 0.125, JB + 0.15, jz + 0.125], '#f4fcff');
  }
  p.box([0.28, 0.04, 0.03], [jx, JB + 0.285, jz + 0.125], JAR);
  p.box([0.24, 0.05, 0.24], [jx, JB + 0.325, jz], MUSTARD);
  p.box([0.11, 0.012, 0.03], [jx, JB + 0.352, jz], INK);

  const coins = new THREE.Group();
  coins.position.set(jx, JB + 0.02, jz);
  root.add(coins);
  const c = kit.part('coins', coins);
  for (let i = 0; i < 7; i++) {
    const o = ((i * 37) % 5) * 0.006 - 0.012;
    c.box([0.21, 0.038, 0.21], [o, 0.019 + i * 0.038, -o], i % 2 ? MUSTARD : WARM);
  }
  c.done();
  let shown = -1;
  return {
    update(dt, fill) {
      const want = clamp(fill, 0, 1);
      shown = shown < 0 ? want : shown + (want - shown) * Math.min(1, dt * 3);
      coins.visible = shown > 0.01;
      coins.scale.y = Math.max(0.01, shown);
    },
  };
}

/**
 * A little restaurant. In the back row a mustard kitchen with a wide window of the warm lit kitchen
 * (a shelf of jars and hanging pans showing in it), a short coral-and-cream striped awning over it,
 * a teal door at the right, a flat roof with a stovepipe chimney and a teal sign printed with a
 * plate, a fork and a spoon. Along the window runs a teal serving counter with a cream top, where
 * the dishes stand, and a coral pot with a lid at its end. In front a plank terrace with two little
 * round tables (a vase of flowers on each) and a low fence with the way in between, and by the door
 * a glass jar on a stand whose coins rise as it fills. While the cook is at it the chimney smokes
 * and the lid rattles.
 */
export function createCityRestaurant(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_restaurant';
  const kit = new Kit('city_restaurant', skin);
  const p = kit.part('restaurant', root);
  const KZ = -1.0;
  const FZ = -0.55;
  // the kitchen block on its stone floor, a darker base band, cream corners
  p.box([3.96, 0.1, 0.96], [0, 0.05, KZ], STONE);
  p.box([3.9, 1.75, 0.9], [0, 0.975, KZ], MUSTARD);
  p.box([3.94, 0.14, 0.94], [0, 0.17, KZ], MUSTARD_DARK);
  for (const sx of [-1, 1]) p.box([0.14, 1.75, 0.14], [sx * 1.9, 0.975, FZ + 0.02], CREAM);
  // the kitchen window's frame and bars; what shows in it: a shelf of jars, pans on a rail
  const WX = -0.43;
  const WY = 1.27;
  const WW = 2.6;
  const WH = 0.52;
  p.box([WW + 0.14, 0.07, 0.08], [WX, WY + WH / 2 + 0.035, FZ + 0.04], TEAL);
  for (const sx of [-1, 1]) p.box([0.07, WH, 0.08], [WX + sx * (WW / 2 + 0.035), WY, FZ + 0.04], TEAL);
  for (const k of [-1, 0, 1]) p.box([0.05, WH, 0.05], [WX + k * (WW / 4), WY, FZ + 0.065], TEAL);
  p.box([WW, 0.04, 0.04], [WX, WY - 0.06, FZ + 0.05], WOOD);
  [PINK, MINT, CORAL, WARM, GREEN, BLUE].forEach((c, i) => {
    const x = -1.55 + i * 0.42 + (i > 2 ? 0.08 : 0);
    p.box([0.12, 0.14, 0.03], [x, WY + 0.02, FZ + 0.05], c);
    p.box([0.09, 0.035, 0.035], [x, WY + 0.1, FZ + 0.05], CREAM);
  });
  for (const x of [-1.25, -0.6, 0.2]) {
    p.box([0.02, 0.06, 0.02], [x, WY + 0.21, FZ + 0.05], STEEL_DARK);
    discZ(p, 0.13, 0.025, [x, WY + 0.13, FZ + 0.05], STEEL_DARK);
  }
  // the serving counter along the window: a teal body with cream boards, a cream top
  p.box([2.84, COUNTER_Y - 0.13, 0.4], [WX, (COUNTER_Y - 0.13) / 2 + 0.06, -0.37], TEAL);
  for (let i = 0; i < 4; i++) p.box([0.6, 0.5, 0.03], [-1.5 + i * 0.71, 0.5, -0.155], CREAM);
  p.box([2.92, 0.08, 0.5], [WX, COUNTER_Y - 0.04, -0.34], CREAM);
  p.box([2.94, 0.05, 0.05], [WX, COUNTER_Y - 0.1, -0.08], TEAL_DARK);
  // the short striped awning high over the window, with a scalloped edge
  const AW = 10;
  const slope = 0.75;
  const L = 0.32;
  for (let i = 0; i < AW; i++) {
    const x = WX - 1.43 + (i + 0.5) * (2.86 / AW);
    const c = i % 2 ? CREAM : CORAL;
    p.box([2.86 / AW, 0.05, L], [x, 1.8 - (Math.sin(slope) * L) / 2, FZ + (Math.cos(slope) * L) / 2], c, [slope, 0, 0]);
    p.box([2.86 / AW - 0.04, 0.1, 0.04], [x, 1.8 - Math.sin(slope) * L - 0.05, FZ + Math.cos(slope) * L], c);
  }
  // the door
  doorZ(p, 1.38, FZ, 0.48, 1.05, 0.1, TEAL, MINT, CREAM);
  // the flat roof, the sign on it and the stovepipe
  p.box([4.02, 0.1, 1.06], [0, 1.88, KZ], TEAL);
  p.box([3.9, 0.08, 0.96], [0, 1.97, KZ], CREAM);
  for (const sx of [-1, 1]) p.box([0.06, 0.4, 0.06], [-0.43 + sx * 0.5, 2.15, -0.72], CHARCOAL);
  p.box([1.32, 0.58, 0.08], [-0.43, 2.4, -0.66], TEAL);
  p.box([1.42, 0.06, 0.1], [-0.43, 2.71, -0.66], MUSTARD);
  p.box([1.42, 0.06, 0.1], [-0.43, 2.09, -0.66], MUSTARD);
  discZ(p, 0.4, 0.03, [-0.43, 2.4, -0.61], PLATE);
  discZ(p, 0.27, 0.03, [-0.43, 2.4, -0.595], '#f0dcb4');
  discZ(p, 0.14, 0.03, [-0.43, 2.41, -0.58], CORAL);
  // a fork on the left, a spoon on the right
  p.box([0.05, 0.26, 0.03], [-0.83, 2.33, -0.61], STEEL);
  p.box([0.14, 0.05, 0.03], [-0.83, 2.48, -0.61], STEEL);
  for (const dx of [-0.05, 0, 0.05]) p.box([0.03, 0.1, 0.03], [-0.83 + dx, 2.55, -0.61], STEEL);
  p.box([0.05, 0.26, 0.03], [-0.03, 2.33, -0.61], STEEL);
  discZ(p, 0.13, 0.03, [-0.03, 2.52, -0.61], STEEL);
  p.box([0.22, 0.75, 0.22], [1.35, 2.35, -1.1], STEEL_DARK);
  p.box([0.3, 0.06, 0.3], [1.35, 2.74, -1.1], CHARCOAL);
  p.box([0.38, 0.05, 0.38], [1.35, 2.86, -1.1], CHARCOAL);
  for (const sx of [-1, 1]) p.box([0.03, 0.08, 0.03], [1.35 + sx * 0.14, 2.8, -1.1], CHARCOAL);
  // the pot at the counter's end (its lid rattles)
  p.box([0.32, 0.22, 0.32], [POT_X, COUNTER_Y + 0.11, COUNTER_Z], CORAL);
  p.box([0.34, 0.04, 0.34], [POT_X, COUNTER_Y + 0.21, COUNTER_Z], CORAL_DARK);
  for (const sx of [-1, 1]) p.box([0.06, 0.05, 0.1], [POT_X + sx * 0.19, COUNTER_Y + 0.16, COUNTER_Z], STEEL_DARK);
  // the terrace: planks, two tables, a low fence with the way in in the middle
  for (let i = 0; i < 5; i++) p.box([3.96, DECK_Y, 0.39], [0, DECK_Y / 2, FZ + 0.2 + i * 0.4], i % 2 ? '#a8743d' : WOOD);
  for (const x of TABLES_X) {
    octagon(p, 0.36, 0.05, DECK_Y, CHARCOAL, x, TABLE_Z);
    p.box([0.08, 0.58, 0.08], [x, DECK_Y + 0.33, TABLE_Z], STEEL_DARK);
    octagon(p, 0.66, 0.05, DECK_Y + 0.6, CREAM, x, TABLE_Z);
    octagon(p, 0.5, 0.015, DECK_Y + 0.65, CORAL, x, TABLE_Z);
    p.box([0.09, 0.13, 0.09], [x, DECK_Y + 0.73, TABLE_Z], MINT);
    p.box([0.025, 0.08, 0.025], [x, DECK_Y + 0.83, TABLE_Z], GREEN);
    p.box([0.09, 0.09, 0.09], [x, DECK_Y + 0.89, TABLE_Z], x < 0 ? PINK : WARM);
    p.box([0.07, 0.03, 0.04], [x + 0.05, DECK_Y + 0.84, TABLE_Z], GREEN_LIGHT, [0, 0, 0.5]);
  }
  for (const [x0, x1] of [[-1.92, -0.6], [0.6, 1.92]] as const) {
    const n = Math.round((x1 - x0) / 0.33);
    for (let i = 0; i <= n; i++) p.box([0.08, 0.38, 0.08], [x0 + ((x1 - x0) * i) / n, DECK_Y + 0.19, 1.38], CREAM);
    for (const y of [0.16, 0.32]) p.box([x1 - x0 + 0.06, 0.06, 0.05], [(x0 + x1) / 2, DECK_Y + y, 1.38], TEAL);
  }
  const jar = coinJar(kit, p, root, RESTAURANT.jar);
  p.done();

  // the lit kitchen: the window's glow behind the shelf
  const inside = glass(skin, ROOM_DARK);
  glassPart(kit, 'inside', root, inside, (g) => g.box([2.6, 0.52, 0.04], [-0.43, 1.27, -0.53], GLOW));

  // the pot's lid
  const LID_Y = COUNTER_Y + 0.24;
  const lid = new THREE.Group();
  lid.position.set(POT_X, LID_Y, COUNTER_Z);
  root.add(lid);
  kit.part('lid', lid).box([0.32, 0.04, 0.32], [0, 0.02, 0], STEEL).box([0.08, 0.06, 0.08], [0, 0.07, 0], CHARCOAL).done();

  // a few dishes on the counter, shown only with no word from the town (the system brings the real ones)
  const demo = new THREE.Group();
  root.add(demo);
  const dd = kit.part('demo', demo);
  RESTAURANT.counter.slice(0, 3).forEach(([x, y, z], i) => {
    octagon(dd, 0.3, 0.03, y, PLATE, x, z);
    if (i === 0) {
      dd.box([0.14, 0.05, 0.08], [x - 0.04, y + 0.055, z], '#fff1d8');
      dd.box([0.14, 0.05, 0.08], [x + 0.05, y + 0.055, z + 0.06], '#fff1d8');
      dd.box([0.05, 0.03, 0.05], [x, y + 0.09, z + 0.02], CORAL);
    } else if (i === 1) {
      dd.box([0.2, 0.07, 0.12], [x, y + 0.065, z], '#d9a35b');
      dd.box([0.15, 0.04, 0.08], [x, y + 0.115, z], '#e9b860');
    } else {
      dd.box([0.18, 0.06, 0.18], [x, y + 0.06, z], GREEN);
      dd.box([0.06, 0.05, 0.06], [x + 0.04, y + 0.1, z - 0.03], CORAL);
      dd.box([0.06, 0.05, 0.06], [x - 0.05, y + 0.1, z + 0.04], '#f08a24');
    }
  });
  dd.done();

  const smoke = chimneySmoke(skin, root, [1.35, 2.95, -1.1]);
  markShadows(root);
  let lt = 0;
  return {
    root,
    update(dt, k) {
      const town = townOf(k);
      const awake = town.joined;
      inside.set(awake, k.night);
      demo.visible = !k.town;
      jar.update(dt, town.jar);
      const cooking = awake && town.cooking;
      if (cooking) {
        lt += dt;
        lid.position.y = LID_Y + Math.abs(Math.sin(lt * 19)) * 0.03;
        lid.rotation.set(Math.sin(lt * 11) * 0.05, 0, Math.sin(lt * 13) * 0.08);
      } else if (lid.position.y !== LID_Y) {
        lid.position.y = LID_Y;
        lid.rotation.set(0, 0, 0);
      }
      smoke.update(dt, !!k.town && cooking, !awake || !k.town);
    },
  };
}

// ─── the well ───────────────────────────────────────────────────────────────

const RIM_Y = 0.88;
const AXLE_Y = 1.64;
const BUCKET_Y = 1.06;

/**
 * A stone well on a cobbled pad: a square shaft of toy stone bricks in courses, a light stone rim,
 * water inside with light flecks on it, two wooden posts holding a little teal roof and a winch
 * (a log with rope wound on it and a crank) from which a coral bucket with steel bands hangs over
 * the opening. While the town is joined the bucket bobs gently on its rope, the winch turns with
 * it and the flecks on the water shimmer.
 */
export function createCityWell(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_well';
  const kit = new Kit('city_well', skin);
  const p = kit.part('well', root);
  // the pad: a stone slab with a ring of cobbles
  p.box([1.96, 0.06, 1.96], [0, 0.03, 0], STONE_DARK);
  cobbles(p, -0.95, 0.95, -0.95, -0.62, 0.06, 0.33, 0.04, 2);
  cobbles(p, -0.95, 0.95, 0.62, 0.95, 0.06, 0.33, 0.04, 4);
  cobbles(p, -0.95, -0.62, -0.62, 0.62, 0.06, 0.33, 0.04, 6);
  cobbles(p, 0.62, 0.95, -0.62, 0.62, 0.06, 0.33, 0.04, 8);
  // the shaft: three courses of bricks, each course split differently
  const shades = [STONE, STONE_LIGHT, '#c79a64'];
  const H = 0.25;
  for (let c = 0; c < 3; c++) {
    const y = 0.06 + H * (c + 0.5);
    const split = c % 2 ? [0.5, 0.5] : [0.3, 0.4, 0.3];
    const wall = (len: number, at: (u: number) => V3, along: 'x' | 'z', k: number) => {
      let u = -len / 2;
      split.forEach((f, i) => {
        const l = len * f;
        const size: V3 = along === 'x' ? [l - 0.02, H - 0.02, 0.2] : [0.2, H - 0.02, l - 0.02];
        p.box(size, at(u + l / 2), shades[(c + i + k) % 3]);
        u += l;
      });
    };
    for (const s of [-1, 1]) {
      wall(1.24, (u) => [u, y, s * 0.52], 'x', s > 0 ? 0 : 1);
      wall(0.84, (u) => [s * 0.52, y, u], 'z', s > 0 ? 2 : 1);
    }
  }
  // the rim, the water, the posts, the roof
  for (const s of [-1, 1]) {
    p.box([1.34, 0.1, 0.26], [0, RIM_Y - 0.05, s * 0.54], STONE_LIGHT);
    p.box([0.26, 0.1, 0.82], [s * 0.54, RIM_Y - 0.05, 0], STONE_LIGHT);
  }
  p.box([0.86, 0.04, 0.86], [0, 0.66, 0], WATER);
  // the roof sits high and shallow, so the bucket under it shows from the steep camera
  const POST = 1.08;
  for (const s of [-1, 1]) {
    p.box([0.14, POST, 0.14], [s * 0.6, RIM_Y + POST / 2, 0], WOOD_DARK);
    p.box([0.22, 0.06, 0.22], [s * 0.6, RIM_Y + 0.03, 0], WOOD);
    p.beam([s * 0.6, RIM_Y + POST - 0.26, 0], [s * 0.36, RIM_Y + POST - 0.03, 0], 0.07, WOOD_DARK);
  }
  p.box([1.34, 0.1, 0.1], [0, RIM_Y + POST - 0.02, 0], WOOD);
  roofAlongX(p, 0.52, 0.3, RIM_Y + POST, 0, 1.6, [TEAL, MINT], 2);
  p.box([1.66, 0.1, 0.16], [0, RIM_Y + POST + 0.38, 0], TEAL_DARK);
  p.done();

  // the water's flecks: a few light strips that drift round and swell
  const flecks = new THREE.Group();
  flecks.position.set(0, 0.685, 0);
  root.add(flecks);
  const f = kit.part('flecks', flecks);
  for (const [x, z, w] of [[-0.22, 0.12, 0.16], [0.18, -0.2, 0.12], [0.1, 0.24, 0.1], [-0.15, -0.18, 0.08], [0.26, 0.06, 0.07]] as const) {
    f.box([w, 0.01, 0.04], [x, 0, z], WATER_LIGHT);
  }
  f.done();

  // the winch: the log, the rope wound on it, the crank on the right
  const winch = new THREE.Group();
  winch.position.set(0, AXLE_Y, 0);
  root.add(winch);
  kit
    .part('winch', winch)
    .box([1.34, 0.14, 0.14], [0.08, 0, 0], WOOD)
    .box([0.38, 0.18, 0.18], [0, 0, 0], CREAM)
    .box([0.04, 0.19, 0.19], [-0.12, 0, 0], '#e8cf94')
    .box([0.04, 0.19, 0.19], [0.12, 0, 0], '#e8cf94')
    .box([0.05, 0.05, 0.3], [0.77, 0, 0.13], WOOD_DARK)
    .box([0.16, 0.07, 0.07], [0.84, 0, 0.27], CORAL)
    .done();

  // the rope down to the bucket (a unit length, scaled) and the bucket
  const rope = new THREE.Group();
  rope.position.set(0, AXLE_Y - 0.06, 0.1);
  root.add(rope);
  kit.part('rope', rope).box([0.035, 1, 0.035], [0, -0.5, 0], CREAM).done();
  const bucket = new THREE.Group();
  bucket.position.set(0, BUCKET_Y, 0.1);
  root.add(bucket);
  const b = kit.part('bucket', bucket);
  b.box([0.3, 0.26, 0.3], [0, 0, 0], CORAL);
  b.box([0.24, 0.04, 0.24], [0, -0.14, 0], CORAL_DARK);
  for (const y of [-0.08, 0.08]) b.box([0.32, 0.04, 0.32], [0, y, 0], STEEL_DARK);
  b.box([0.24, 0.02, 0.24], [0, 0.125, 0], WATER);
  for (const s of [-1, 1]) b.beam([s * 0.16, 0.1, 0], [s * 0.04, 0.27, 0], 0.03, STEEL);
  b.box([0.1, 0.03, 0.03], [0, 0.275, 0], STEEL);
  b.done();

  markShadows(root);
  let t = 0;
  const place = (): void => {
    const bob = Math.sin(t * 1.6);
    bucket.position.y = BUCKET_Y + bob * 0.05;
    bucket.rotation.y = Math.sin(t * 0.7) * 0.25;
    rope.scale.y = AXLE_Y - 0.06 - (bucket.position.y + 0.28);
    winch.rotation.x = -bob * 0.5;
    flecks.rotation.y = t * 0.35;
    const s = 1 + 0.12 * Math.sin(t * 2.7);
    flecks.scale.set(s, 1, 2 - s);
  };
  place();
  return {
    root,
    update(dt, k) {
      if (!townOf(k).joined) return;
      t += dt;
      place();
    },
  };
}

// ─── the water tower ────────────────────────────────────────────────────────

const TANK_Y = 1.63;
const BAND = 0.27;
const GAUGE_LO = TANK_Y + 0.15;
const GAUGE_H = 0.78;

/**
 * A water tower: a big octagonal tank in coral and cream stripes on four teal legs braced with
 * cream bars, a stepped teal roof with a mustard knob and a little weather vane, a wooden ladder up
 * the right side, a blue pipe down the middle with a coral valve wheel. A gauge window on the front
 * of the tank fills with blue as `waterFill` rises, behind cream marks. While the town is joined
 * the vane turns slowly.
 */
export function createCityTower(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_tower';
  const kit = new Kit('city_tower', skin);
  const p = kit.part('tower', root);
  // footings, legs, braces
  const L0 = 0.66;
  const L1 = 0.5;
  const half = (y: number): number => L0 + ((L1 - L0) * (y - 0.14)) / (TANK_Y - 0.22);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      p.box([0.32, 0.14, 0.32], [sx * L0, 0.07, sz * L0], STONE);
      p.beam([sx * L0, 0.12, sz * L0], [sx * L1, TANK_Y - 0.06, sz * L1], 0.13, TEAL);
    }
  }
  for (const y of [0.75, 1.35]) {
    const h = half(y);
    for (const s of [-1, 1]) {
      p.box([2 * h, 0.07, 0.07], [0, y, s * h], CREAM);
      p.box([0.07, 0.07, 2 * h], [s * h, y, 0], CREAM);
    }
  }
  {
    const y0 = 0.2;
    const y1 = 0.75;
    const h0 = half(y0);
    const h1 = half(y1);
    for (const s of [-1, 1]) {
      p.beam([-h0, y0, s * h0], [h1, y1, s * h1], 0.05, CREAM);
      p.beam([s * h0, y0, -h0], [s * h1, y1, h1], 0.05, CREAM);
    }
  }
  // the ladder up the right side
  const LADDER = TANK_Y + 4 * BAND;
  for (const z of [-0.13, 0.13]) p.box([0.05, LADDER, 0.05], [0.78, LADDER / 2, z], WOOD_DARK);
  for (let y = 0.2; y < LADDER - 0.05; y += 0.24) p.box([0.05, 0.04, 0.3], [0.78, y, 0], WOOD);
  for (const z of [-0.13, 0.13]) p.box([0.1, 0.05, 0.05], [0.73, TANK_Y + 2 * BAND, z], WOOD_DARK);
  p.box([0.2, 0.05, 0.05], [0.69, 1.35, 0.13], WOOD_DARK);
  p.box([0.2, 0.05, 0.05], [0.69, 1.35, -0.13], WOOD_DARK);
  // the pipe down the middle, a valve wheel, its foot
  p.box([0.14, TANK_Y - 0.05, 0.14], [0, (TANK_Y - 0.05) / 2 + 0.05, 0], BLUE);
  p.box([0.26, 0.12, 0.26], [0, 0.06, 0], STONE_LIGHT);
  p.box([0.2, 0.06, 0.2], [0, 0.7, 0], BLUE_DARK);
  p.box([0.08, 0.08, 0.12], [0, 0.6, 0.1], STEEL_DARK);
  discZ(p, 0.24, 0.03, [0, 0.6, 0.17], CORAL);
  discZ(p, 0.12, 0.035, [0, 0.6, 0.18], CORAL_DARK);
  // the tank in stripes, a steel bottom, a teal rim and the stepped roof
  octagon(p, 1.3, 0.08, TANK_Y - 0.08, STEEL_DARK);
  for (let i = 0; i < 4; i++) octagon(p, 1.4, BAND, TANK_Y + i * BAND, i % 2 ? CREAM : CORAL);
  const TOP = TANK_Y + 4 * BAND;
  octagon(p, 1.48, 0.07, TOP, TEAL);
  octagon(p, 1.5, 0.1, TOP + 0.07, TEAL);
  octagon(p, 1.1, 0.12, TOP + 0.17, MINT);
  octagon(p, 0.72, 0.12, TOP + 0.29, TEAL);
  octagon(p, 0.36, 0.1, TOP + 0.41, MINT);
  p.box([0.14, 0.14, 0.14], [0, TOP + 0.58, 0], MUSTARD);
  p.box([0.03, 0.14, 0.03], [0, TOP + 0.71, 0], STEEL_DARK);
  // the gauge window on the front face (z = 0.7): a frame, a dark back, cream marks over the fill
  const GZ = 0.7;
  const GY = GAUGE_LO + GAUGE_H / 2;
  p.box([0.38, GAUGE_H + 0.12, 0.04], [0, GY, GZ + 0.02], TEAL_DARK);
  p.box([0.28, GAUGE_H, 0.02], [0, GY, GZ + 0.045], '#24425a');
  for (let i = 1; i < 6; i++) p.box([0.3, 0.025, 0.02], [0, GAUGE_LO + (GAUGE_H * i) / 6, GZ + 0.085], CREAM);
  for (const y of [GAUGE_LO - 0.03, GAUGE_LO + GAUGE_H + 0.03]) p.box([0.06, 0.06, 0.03], [0.13, y, GZ + 0.05], MUSTARD);
  // a water drop printed beside the gauge
  p.box([0.13, 0.13, 0.03], [-0.405, TANK_Y + 1.5 * BAND, 0.595], BLUE, [0, -Math.PI / 4, Math.PI / 4]);
  p.done();

  // the fill: a unit-high blue column scaled up from the bottom of the window
  const fill = new THREE.Group();
  fill.position.set(0, GAUGE_LO, GZ + 0.065);
  root.add(fill);
  kit.part('fill', fill).box([0.24, 1, 0.02], [0, 0.5, 0], BLUE_LIGHT).box([0.24, 0.03, 0.025], [0, 0.985, 0.002], WATER_LIGHT).done();

  // the little vane on the knob
  const vane = new THREE.Group();
  vane.position.set(0, TOP + 0.8, 0);
  root.add(vane);
  kit
    .part('vane', vane)
    .box([0.03, 0.03, 0.4], [0, 0, 0], STEEL_DARK)
    .box([0.025, 0.12, 0.12], [0, 0, -0.2], CORAL)
    .box([0.025, 0.09, 0.09], [0, 0, 0.2], MUSTARD, [Math.PI / 4, 0, 0])
    .done();

  markShadows(root);
  let shown = -1;
  let t = 0;
  return {
    root,
    update(dt, k) {
      const want = clamp(k.waterFill ?? 0.6, 0, 1);
      shown = shown < 0 ? want : shown + (want - shown) * Math.min(1, dt * 2);
      fill.visible = shown > 0.005;
      fill.scale.y = Math.max(0.001, shown) * GAUGE_H;
      if (!townOf(k).joined) return;
      t += dt;
      vane.rotation.y = 0.9 * Math.sin(t * 0.35) + 0.25 * Math.sin(t * 1.3);
    },
  };
}

// ─── the road ───────────────────────────────────────────────────────────────

/** A flat piece of toy road (the kit sprite): cream cobbles in a running bond set in a warm stone base, a low kerb each side. */
export function createCityRoad(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_road';
  const p = new Kit('city_road', skin).part('road', root);
  p.box([1.98, 0.06, 1.98], [0, 0.03, 0], STONE);
  cobbles(p, -0.8, 0.8, -0.97, 0.97, 0.06, 0.32, 0.05, 11);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) p.box([0.16, 0.12, 0.31], [s * 0.9, 0.12, -0.825 + i * 0.33], i % 2 ? '#e0bd8a' : STONE_LIGHT);
  }
  p.done();
  markShadows(root);
  return { root, update: () => {} };
}

// ─── shared with the town's work places (cityWork.ts) ───────────────────────

export type { Town, Glass, Smoke };
export {
  BLUE, BLUE_DARK, BLUE_LIGHT, GREEN, GREEN_LIGHT, GREEN_DARK, PINK, MUSTARD_DARK, TEAL_DARK, CORAL_LIGHT, WALL,
  STONE, STONE_DARK, STONE_LIGHT, PLATE, WATER, WATER_LIGHT, GLOW, ROOM_DARK, FLAG_COLOURS,
  townOf, clamp, glass, glassPart, windowZ, windowX, doorZ, discZ, roofAlongZ, roofAlongX, gableZ, gableX,
  flowerBox, pottedBush, cobbles, chimneySmoke,
};
