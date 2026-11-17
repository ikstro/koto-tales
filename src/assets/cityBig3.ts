/**
 * The big town's pride (DESIGN.md «Town»): the monument to the four heroes, the bench and the town's flag.
 * Origin at the floor centre of the footprint, front towards +Z; static pieces merged by the Kit, a
 * part only per moving piece; glow materials only, no lights. `BuildingTick.town` is read through
 * `townOf` (assets/city.ts), so the kit sprite and the preview look alive.
 *
 * The monument: a stepped stone plinth ringed with gold studs, a gold medal on its front, and on top
 * four chunky gold figures standing together — Давид raising his toy sword, Соломія her star wand,
 * Льоша with his bow, and Пупся sitting in front of them with her tail up. In the town's festival
 * (`town.feast`) the gold glows softly and little sparkles twinkle round the figures.
 * The bench: a wooden park bench of light and dark slats on two teal iron sides with curled armrests.
 * The flag: a tall steel pole on a stepped stone foot, a big flag in the town's colour (`town.flag`:
 * coral, blue, green) with a cream house on it, waving in three pieces, each following the last.
 */
import * as THREE from 'three';
import type { Skin } from '../contracts';
import type { BuildingModel } from './buildings';
import { Kit, paintKey, type Paint, type PartBuilder, type V3 } from './parts/kit';
import { CREAM, MUSTARD, STEEL, STEEL_DARK, TEAL, WARM, WOOD, WOOD_DARK, markShadows, octagon, ownGlow, setGlow } from './buildingParts';
import { FLAG_COLOURS, STONE, STONE_DARK, STONE_LIGHT, TEAL_DARK, clamp, townOf } from './city';

const GOLD = '#ffd23a';
const GOLD_DEEP = '#d99a1f';
const GOLD_EYE = '#6b4210';
const SPARK = '#fff4c2';
const WOOD_LIGHT = '#b07a3f';
const C_GOLD = new THREE.Color(GOLD);
const C_GOLD_DEEP = new THREE.Color(GOLD_DEEP);

// ─── the monument ───────────────────────────────────────────────────────────

/** The top of the plinth, where the figures stand, and their size against the heroes' own figures. */
const TOP = 1.6;
const FIG = 0.7;
const G: Paint = { c: GOLD, glow: true };
const GD: Paint = { c: GOLD_DEEP, glow: true };
const SPARKS = 10;

/** Boxes of one figure, in the hero's own measures (feet at 0, facing +Z), shrunk and set on the plinth at (x, z). */
type Fig = { box(size: V3, at: V3, paint: Paint, rot?: V3): Fig; beam(a: V3, b: V3, thick: number, paint: Paint): Fig };

function figure(p: PartBuilder, x: number, z: number): Fig {
  const at = (v: V3): V3 => [x + v[0] * FIG, TOP + v[1] * FIG, z + v[2] * FIG];
  const f: Fig = {
    box(size, v, paint, rot) {
      p.box([size[0] * FIG, size[1] * FIG, size[2] * FIG], at(v), paint, rot);
      return f;
    },
    beam(a, b, thick, paint) {
      p.beam(at(a), at(b), thick * FIG, paint);
      return f;
    },
  };
  return f;
}

/** A toy child's legs, body, head and a smiling face; `up` raises an arm (+1 the left one, -1 the right). */
function child(f: Fig, up: -1 | 0 | 1, smile: number): void {
  for (const s of [-1, 1]) {
    f.box([0.2, 0.42, 0.22], [s * 0.115, 0.29, 0], GD).box([0.21, 0.1, 0.27], [s * 0.115, 0.05, 0.025], GD);
    if (s === up) {
      f.box([0.16, 0.44, 0.17], [s * 0.315, 1.13, 0], G).box([0.14, 0.12, 0.15], [s * 0.315, 1.38, 0], G);
    } else {
      f.box([0.16, 0.44, 0.17], [s * 0.315, 0.72, 0], G).box([0.14, 0.12, 0.15], [s * 0.315, 0.46, 0], G);
    }
  }
  f.box([0.48, 0.46, 0.27], [0, 0.73, 0], G);
  f.box([0.5, 0.48, 0.46], [0, 1.2, 0], G);
  // eyes and a smile in plain dark gold (they never glow)
  for (const s of [-1, 1]) f.box([0.08, 0.1, 0.03], [s * 0.11, 1.2, 0.235], GOLD_EYE);
  f.box([smile, 0.045, 0.03], [0, 1.06, 0.235], GOLD_EYE);
  for (const s of [-1, 1]) f.box([0.045, 0.045, 0.03], [s * (smile / 2 + 0.01), 1.085, 0.235], GOLD_EYE);
}

/** Пупся sitting up, tail curled at her side, ears pricked. */
function cat(f: Fig): void {
  f.box([0.38, 0.34, 0.42], [0, 0.17, -0.06], G);
  f.box([0.32, 0.34, 0.26], [0, 0.46, 0.06], G);
  for (const s of [-1, 1]) {
    f.box([0.1, 0.32, 0.1], [s * 0.09, 0.16, 0.2], G).box([0.12, 0.06, 0.14], [s * 0.09, 0.03, 0.22], GD);
    f.box([0.12, 0.16, 0.2], [s * 0.2, 0.1, -0.05], GD);
  }
  f.box([0.44, 0.34, 0.32], [0, 0.78, 0.06], G);
  for (const s of [-1, 1]) {
    f.box([0.13, 0.1, 0.08], [s * 0.14, 1.0, 0.0], G).box([0.08, 0.07, 0.07], [s * 0.155, 1.08, 0.0], G).box([0.04, 0.05, 0.05], [s * 0.17, 1.13, 0.0], GD);
    f.box([0.09, 0.11, 0.03], [s * 0.1, 0.81, 0.225], GOLD_EYE);
  }
  f.box([0.2, 0.1, 0.06], [0, 0.69, 0.24], GD).box([0.07, 0.04, 0.03], [0, 0.73, 0.275], GOLD_EYE);
  f.beam([0.2, 0.08, -0.24], [0.3, 0.42, -0.12], 0.1, GD).beam([0.3, 0.42, -0.12], [0.24, 0.62, -0.04], 0.09, GD);
}

/**
 * The monument to the four heroes, 2×2: a stone plinth with a ring of gold studs and four chunky
 * gold figures on top. In the town's festival (`town.feast`) the gold glows and sparkles.
 */
export function createCityMonument(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_monument';
  const kit = new Kit('city_monument', skin);

  // the stone: a wide foot, a step, the plinth with a lighter skirting and cornice, a top slab
  const p = kit.part('stone', root);
  p.box([1.96, 0.16, 1.96], [0, 0.08, 0], STONE);
  p.box([1.56, 0.14, 1.56], [0, 0.23, 0], STONE_LIGHT);
  p.box([1.36, 1.1, 1.36], [0, 0.85, 0], STONE);
  p.box([1.42, 0.1, 1.42], [0, 0.35, 0], STONE_DARK);
  p.box([1.52, 0.1, 1.52], [0, 1.45, 0], STONE_LIGHT);
  p.box([1.42, 0.06, 1.42], [0, 1.53, 0], STONE);
  p.box([1.46, 0.04, 1.46], [0, 1.58, 0], STONE_LIGHT);
  // a recessed panel on the front, a lighter one on each side
  p.box([0.9, 0.78, 0.03], [0, 0.88, 0.69], STONE_LIGHT);
  for (const s of [-1, 1]) p.box([0.03, 0.78, 0.9], [s * 0.69, 0.88, 0], STONE_LIGHT);
  p.done();

  // the gold: the figures, the stud ring and the medal, glowing together in the festival
  const gp = kit.part('gold', root);
  // the ring of studs round the plinth, on the foot
  const C = 0.88;
  const N = 7;
  for (let i = 0; i < N; i++) {
    const v = -C + (i * 2 * C) / N;
    for (const [sx, sz] of [[v, -C], [C, v], [-v, C], [-C, -v]] as const) octagon(gp, 0.13, 0.06, 0.16, i % 2 ? GD : G, sx, sz);
  }
  // the medal on the front panel: a gold disc, a deep ring, a gold middle
  const md = (s: number, d: number, z: number, paint: Paint): void => {
    const t = s * 0.4142;
    for (const rz of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) gp.box([s, t, d], [0, 0.95, z], paint, [0, 0, rz]);
  };
  md(0.46, 0.04, 0.715, G);
  md(0.34, 0.04, 0.735, GD);
  md(0.22, 0.04, 0.755, G);
  for (const s of [-1, 1]) gp.box([0.5, 0.06, 0.04], [0, 0.95 + s * 0.33, 0.715], GD);

  // Давид on the left, his toy sword raised in his right hand
  const d = figure(gp, -0.5, -0.2);
  child(d, -1, 0.22);
  d.box([0.53, 0.07, 0.49], [0, 1.47, -0.01], GD).box([0.53, 0.16, 0.06], [0, 1.37, -0.235], GD);
  for (const s of [-1, 1]) d.box([0.05, 0.1, 0.4], [s * 0.26, 1.4, -0.03], GD);
  d.box([0.24, 0.06, 0.08], [-0.315, 1.47, 0], GD).box([0.07, 0.07, 0.07], [-0.315, 1.43, 0], GD);
  d.box([0.09, 0.56, 0.05], [-0.315, 1.78, 0], G).box([0.06, 0.06, 0.05], [-0.315, 2.09, 0], G, [0, 0, Math.PI / 4]);

  // Соломія in the middle, her star wand raised in her left hand, long hair down her back
  const so = figure(gp, 0, -0.34);
  child(so, 1, 0.18);
  so.box([0.55, 0.1, 0.51], [0, 1.47, -0.005], GD).box([0.56, 0.78, 0.07], [0, 1.08, -0.25], GD);
  // long hair down the sides of her face and over her shoulders
  for (const s of [-1, 1]) so.box([0.09, 0.62, 0.42], [s * 0.285, 1.14, -0.02], GD).box([0.12, 0.34, 0.08], [s * 0.19, 0.84, 0.15], GD);
  so.box([0.3, 0.15, 0.06], [-0.11, 1.38, 0.25], GD).box([0.27, 0.09, 0.06], [0.135, 1.41, 0.25], GD);
  so.box([0.58, 0.2, 0.34], [0, 0.56, 0], GD);
  so.box([0.05, 0.42, 0.05], [0.315, 1.62, 0], GD);
  for (let i = 0; i < 5; i++) so.box([0.08, 0.2, 0.06], [0.315, 1.9, 0], G, [0, 0, (i * Math.PI * 2) / 5]);
  so.box([0.14, 0.14, 0.08], [0.315, 1.9, 0], G, [0, 0, Math.PI / 4]);

  // Льоша on the right, bowl cut, his bow in his left hand
  const l = figure(gp, 0.5, -0.2);
  child(l, 0, 0.2);
  l.box([0.55, 0.1, 0.51], [0, 1.47, -0.005], GD).box([0.55, 0.36, 0.06], [0, 1.3, -0.245], GD);
  for (const s of [-1, 1]) l.box([0.06, 0.2, 0.47], [s * 0.27, 1.34, -0.01], GD);
  l.box([0.56, 0.12, 0.06], [0, 1.39, 0.25], GD);
  l.beam([0.43, 0.16, 0.02], [0.43, 0.36, 0.17], 0.1, G)
    .beam([0.43, 0.36, 0.17], [0.43, 0.62, 0.21], 0.11, G)
    .beam([0.43, 0.62, 0.21], [0.43, 0.88, 0.17], 0.1, G)
    .beam([0.43, 0.88, 0.17], [0.43, 1.08, 0.02], 0.09, G)
    .beam([0.43, 0.16, 0.02], [0.43, 1.08, 0.02], 0.035, GD);

  // Пупся sitting in front of them
  cat(figure(gp, 0, 0.36));

  const gold = ownGlow(skin, GOLD);
  const goldDeep = ownGlow(skin, GOLD_DEEP);
  for (const m of gp.done()) {
    if (m.name.endsWith(paintKey(G))) m.material = gold;
    else if (m.name.endsWith(paintKey(GD))) m.material = goldDeep;
  }

  // the festival's sparkles: little bright diamonds twinkling round the figures, one draw
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const sparks = new THREE.InstancedMesh(cube, skin.partMaterial(SPARK, { emissive: true }), SPARKS);
  sparks.name = 'sparks';
  sparks.frustumCulled = false;
  sparks.visible = false;
  root.add(sparks);
  const spots: V3[] = [];
  for (let i = 0; i < SPARKS; i++) {
    const a = i * 2.39996;
    spots.push([Math.cos(a) * (0.55 + 0.25 * (i % 3)), TOP + 0.25 + ((i * 0.37) % 1.2), Math.sin(a) * 0.5 + 0.1]);
  }

  markShadows(root);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.6, 0.785, 0.4));
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  let t = 0;
  let shown: boolean | null = null;
  return {
    root,
    update(dt, k) {
      const feast = !!townOf(k).feast;
      t += dt;
      if (feast !== shown) {
        shown = feast;
        sparks.visible = feast;
        if (!feast) {
          setGlow(gold, C_GOLD, 0);
          setGlow(goldDeep, C_GOLD_DEEP, 0);
        }
      }
      if (!feast) return;
      const glow = 0.4 + 0.12 * Math.sin(t * 2.4);
      setGlow(gold, C_GOLD, glow);
      setGlow(goldDeep, C_GOLD_DEEP, glow * 0.8);
      for (let i = 0; i < SPARKS; i++) {
        const w = Math.max(0, Math.sin(t * 2.2 + i * 1.7));
        const s = 0.11 * w * w;
        const [x, y, z] = spots[i];
        pos.set(x, y + 0.08 * Math.sin(t * 0.9 + i), z);
        scl.set(s, s, s);
        sparks.setMatrixAt(i, m4.compose(pos, q, scl));
      }
      sparks.instanceMatrix.needsUpdate = true;
    },
  };
}

// ─── the bench ──────────────────────────────────────────────────────────────

/** A park bench, 2×1: wooden slats on two teal iron sides with curled armrests, facing the front. */
export function createCityBench(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_bench';
  const kit = new Kit('city_bench', skin);
  const p = kit.part('bench', root);
  const SEAT = 0.42;
  // the back leans as the iron does: 0.17 back over the 0.5 from the seat to its top
  const LEAN = 0.34;
  // the seat: three slats front to back, light and dark in turn
  [0.17, 0.03, -0.11].forEach((z, i) => p.box([1.76, 0.06, 0.12], [0, SEAT, z], i % 2 ? WOOD : WOOD_LIGHT));
  // the back: two slats in front of the iron, leaning back with it
  [0.6, 0.8].forEach((y, i) => p.box([1.76, 0.13, 0.05], [0, y, -0.17 - (y - SEAT) * LEAN + 0.06], i % 2 ? WOOD_LIGHT : WOOD, [-Math.atan(LEAN), 0, 0]));
  // the iron: two sides and a middle support
  for (const x of [-0.8, 0, 0.8]) {
    const side = x !== 0;
    p.box([0.08, SEAT - 0.03, 0.08], [x, (SEAT - 0.03) / 2, 0.17], TEAL);
    p.beam([x, 0, -0.14], [x, SEAT, -0.17], 0.08, TEAL);
    p.beam([x, SEAT, -0.17], [x, 0.85, -0.316], 0.07, TEAL);
    p.box([0.09, 0.06, 0.42], [x, SEAT - 0.06, 0.02], TEAL_DARK);
    if (!side) continue;
    // the armrest with a curl at the front, a foot under each leg
    p.box([0.09, 0.06, 0.46], [x, 0.66, 0.02], TEAL);
    p.box([0.07, 0.22, 0.07], [x, 0.55, 0.2], TEAL);
    p.box([0.11, 0.1, 0.1], [x, 0.66, 0.25], TEAL_DARK);
    for (const z of [0.17, -0.14]) p.box([0.14, 0.04, 0.14], [x, 0.02, z], TEAL_DARK);
  }
  // a mustard bolt head on each side, where the slats meet the iron
  for (const x of [-0.85, 0.85]) p.box([0.03, 0.05, 0.05], [x, SEAT - 0.06, 0.17], MUSTARD);
  p.done();
  markShadows(root);
  return { root, update() {} };
}

// ─── the flag ───────────────────────────────────────────────────────────────

const POLE_TOP = 3.02;
const FLAG_H = 0.62;
const FLAG_Y = POLE_TOP - 0.06 - FLAG_H / 2;
const SEG = 0.31;

/**
 * The town's flag, 1×1: a tall steel pole on a stepped stone foot and a big flag in the town's colour
 * (`town.flag`) with a cream house on it, waving in three pieces. One set of pieces per colour, all in
 * the kit's shared plastic (no material of its own), shown by `visible` as the hall's pennant is.
 */
export function createCityFlag(skin: Skin): BuildingModel {
  const root = new THREE.Group();
  root.name = 'city_flag';
  const kit = new Kit('city_flag', skin);
  const PX = -0.12;
  kit
    .part('pole', root)
    .box([0.78, 0.14, 0.78], [0, 0.07, 0], STONE)
    .box([0.6, 0.16, 0.6], [0, 0.22, 0], STONE_LIGHT)
    .box([0.42, 0.14, 0.42], [0, 0.37, 0], STONE)
    .box([0.82, 0.03, 0.82], [0, 0.15, 0], STONE_DARK)
    .box([0.2, 0.08, 0.2], [PX, 0.48, 0], STEEL_DARK)
    .box([0.08, POLE_TOP - 0.5, 0.08], [PX, (POLE_TOP + 0.5) / 2, 0], STEEL)
    .box([0.14, 0.04, 0.14], [PX, 1.1, 0], STEEL_DARK)
    .box([0.16, 0.16, 0.16], [PX, POLE_TOP + 0.05, 0], WARM)
    .box([0.1, 0.06, 0.1], [PX, POLE_TOP - 0.05, 0], MUSTARD)
    .done();
  // four mustard studs on the foot's middle step
  const st = kit.part('studs', root);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) octagon(st, 0.08, 0.05, 0.3, MUSTARD, sx * 0.255, sz * 0.255);
  st.done();

  // three pieces, each hung from the last one's free edge
  const segs: THREE.Group[] = [];
  let parent: THREE.Object3D = root;
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    g.position.set(i === 0 ? PX + 0.04 : SEG, i === 0 ? FLAG_Y : 0, 0);
    parent.add(g);
    segs.push(g);
    parent = g;
  }
  const sets: THREE.Mesh[][] = FLAG_COLOURS.map(([c, dark], n) => {
    const out: THREE.Mesh[] = [];
    segs.forEach((g, i) => {
      const h = FLAG_H - i * 0.04;
      const b = kit.part(`flag${n}_${i}`, g);
      b.box([SEG + 0.01, h, 0.04], [SEG / 2, (FLAG_H - h) / 2, 0], c);
      b.box([SEG + 0.01, 0.05, 0.045], [SEG / 2, (FLAG_H - h) / 2 - h / 2 + 0.025, 0], dark);
      if (i === 0) b.box([0.05, FLAG_H + 0.02, 0.05], [0.025, 0, 0], dark);
      if (i === 1) {
        // the cream house: walls, a stepped roof, a door in the flag's own dark colour
        b.box([0.18, 0.14, 0.05], [SEG / 2, -0.05, 0], CREAM);
        b.box([0.26, 0.05, 0.05], [SEG / 2, 0.045, 0], CREAM);
        b.box([0.16, 0.05, 0.05], [SEG / 2, 0.095, 0], CREAM);
        b.box([0.06, 0.05, 0.05], [SEG / 2, 0.14, 0], CREAM);
        b.box([0.06, 0.08, 0.055], [SEG / 2, -0.08, 0], dark);
      }
      out.push(...b.done());
    });
    return out;
  });
  let shownFlag = -1;
  const showFlag = (n: number): void => sets.forEach((set, i) => set.forEach((m) => (m.visible = i === n)));

  markShadows(root);
  let t = 0;
  return {
    root,
    update(dt, k) {
      const n = clamp(Math.round(k.town?.flag ?? 0), 0, FLAG_COLOURS.length - 1);
      if (n !== shownFlag) showFlag((shownFlag = n));
      t += dt;
      segs[0].rotation.y = 0.16 * Math.sin(t * 2.4);
      segs[1].rotation.y = 0.3 * Math.sin(t * 2.4 - 1.0);
      segs[2].rotation.y = 0.42 * Math.sin(t * 2.4 - 2.0);
    },
  };
}
