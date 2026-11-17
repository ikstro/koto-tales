/**
 * The town's roads as they are seen (DESIGN.md «Town»): toy cobbles laid over the ground, which
 * itself never changes. Four instanced draws for a whole town, rebuilt only when a tile is laid or
 * lifted or the water moves: a warm stone bed and cream cobbles under every block of a tile, and
 * along the road little coral hydrants, each with a blue drop while water runs under it.
 * No lights, no shaders of its own: the skin's plastic, prepared under the title by the shader gate.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { IWorld, Skin } from '../contracts';
import { TILE, tileOf } from '../content/townRoads';

const BED = '#b98d5a';
const COBBLES = ['#f6e3b4', '#f0d9a2', '#fbeccb', '#ecd09a'];
const CORAL = '#e0583f';
const DROP = '#3d9be9';
/** The bed's top and the cobbles' top above the ground: low, so feet do not sink into the road. */
const BED_H = 0.05;
const COBBLE_H = 0.045;

function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  return n;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map(plain))!;
  for (const p of parts) p.dispose();
  return g;
}

/** Four cobbles of one block, a little apart so the bed shows between them like a seam. */
function cobbleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.25, 0.25]) {
    for (const z of [-0.25, 0.25]) {
      const g = new THREE.BoxGeometry(0.44, COBBLE_H, 0.44);
      g.translate(x, BED_H + COBBLE_H / 2, z);
      parts.push(g);
    }
  }
  return merged(parts);
}

/** A toy hydrant: a foot, a post, two side caps and a round head. */
function hydrantGeometry(): THREE.BufferGeometry {
  const foot = new THREE.CylinderGeometry(0.17, 0.19, 0.08, 10);
  foot.translate(0, 0.04, 0);
  const post = new THREE.CylinderGeometry(0.11, 0.12, 0.42, 10);
  post.translate(0, 0.29, 0);
  const head = new THREE.SphereGeometry(0.135, 10, 8);
  head.translate(0, 0.53, 0);
  const arms = new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8);
  arms.rotateZ(Math.PI / 2);
  arms.translate(0, 0.34, 0);
  return merged([foot, post, head, arms]);
}

/** A drop of water: a ball with a point on top. */
function dropGeometry(): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(0.1, 10, 8);
  const tip = new THREE.ConeGeometry(0.075, 0.15, 10);
  tip.translate(0, 0.13, 0);
  const g = merged([ball, tip]);
  g.translate(0, 0.86, 0);
  return g;
}

/** Every `EVERY`-th tile along a road carries a hydrant, at its corner. */
const hasHydrant = (key: number): boolean => {
  const [tx, tz] = tileOf(key);
  return (((tx * 3 + tz * 5) % 6) + 6) % 6 === 0;
};

export class RoadView {
  private beds: THREE.InstancedMesh;
  private cobbles: THREE.InstancedMesh;
  private hydrants: THREE.InstancedMesh;
  private drops: THREE.InstancedMesh;
  private t = 0;
  private dropAt: [number, number, number][] = [];

  constructor(scene: THREE.Scene, skin: Skin, maxTiles: number) {
    const cells = maxTiles * TILE * TILE;
    const make = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.name = name;
      mesh.count = 0;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    const bed = new THREE.BoxGeometry(1, BED_H, 1);
    bed.translate(0, BED_H / 2, 0);
    this.beds = make('townRoadBed', plain(bed), skin.partMaterial(BED), cells);
    this.cobbles = make('townRoadCobbles', cobbleGeometry(), skin.partMaterial(0xffffff), cells);
    this.hydrants = make('townHydrants', hydrantGeometry(), skin.partMaterial(CORAL), maxTiles);
    this.hydrants.castShadow = true;
    this.drops = make('townDrops', dropGeometry(), skin.partMaterial(DROP, { emissive: true }), maxTiles);
    this.drops.receiveShadow = false;
    // one cobble's colour set at once, so the instanced colour buffer exists before the first frame
    this.cobbles.setColorAt(0, new THREE.Color(COBBLES[0]));
  }

  get visible(): boolean {
    return this.beds.visible;
  }

  set visible(on: boolean) {
    this.beds.visible = this.cobbles.visible = this.hydrants.visible = this.drops.visible = on;
  }

  /** Lays the meshes out again for these tiles; `wet` are the tiles water runs under; blocks `under` a building are left out. */
  rebuild(world: Pick<IWorld, 'groundHeight'>, tiles: Iterable<number>, wet: ReadonlySet<number>, under: (x: number, z: number) => boolean = () => false): void {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let cells = 0;
    let posts = 0;
    let drops = 0;
    this.dropAt.length = 0;
    const maxCells = this.beds.instanceMatrix.count;
    const maxPosts = this.hydrants.instanceMatrix.count;
    for (const key of tiles) {
      const [tx, tz] = tileOf(key);
      for (let dx = 0; dx < TILE; dx++) {
        for (let dz = 0; dz < TILE; dz++) {
          if (cells >= maxCells) break;
          const x = tx * TILE + dx;
          const z = tz * TILE + dz;
          if (under(x, z)) continue;
          m.makeTranslation(x + 0.5, world.groundHeight(x, z), z + 0.5);
          this.beds.setMatrixAt(cells, m);
          this.cobbles.setMatrixAt(cells, m);
          this.cobbles.setColorAt(cells, c.set(COBBLES[(((x * 7 + z * 13) % COBBLES.length) + COBBLES.length) % COBBLES.length]));
          cells++;
        }
      }
      if (hasHydrant(key) && posts < maxPosts && !under(tx * TILE, tz * TILE)) {
        const x = tx * TILE + 0.24;
        const z = tz * TILE + 0.24;
        const y = world.groundHeight(tx * TILE, tz * TILE) + BED_H;
        m.makeTranslation(x, y, z);
        this.hydrants.setMatrixAt(posts++, m);
        if (wet.has(key)) {
          this.dropAt.push([x, y, z]);
          this.drops.setMatrixAt(drops++, m);
        }
      }
    }
    this.beds.count = this.cobbles.count = cells;
    this.hydrants.count = posts;
    this.drops.count = drops;
    for (const mesh of [this.beds, this.cobbles, this.hydrants, this.drops]) mesh.instanceMatrix.needsUpdate = true;
    if (this.cobbles.instanceColor) this.cobbles.instanceColor.needsUpdate = true;
  }

  /** The drops bob over their hydrants. */
  update(dt: number): void {
    if (!this.drops.visible || !this.drops.count) return;
    this.t += dt;
    const m = new THREE.Matrix4();
    this.dropAt.forEach(([x, y, z], i) => {
      m.makeTranslation(x, y + Math.sin(this.t * 2.4 + x * 0.7 + z * 0.4) * 0.05, z);
      this.drops.setMatrixAt(i, m);
    });
    this.drops.instanceMatrix.needsUpdate = true;
  }
}
