/**
 * The seams between modules. Each module implements its side of this file;
 * the game layer only talks to modules through these shapes.
 *
 *   world data ──► ChunkGeometry (style-neutral) ──► Skin (how it looks)
 *   cards ──► ModelRef ──► Models (parts | glb | drawing) ──► Rig ──► animator ──► CharacterModel
 *
 * Units: 1 block = 1 world unit. +Y is up. The camera looks from +Z towards
 * -Z from above, so "screen up" is world -Z.
 */
import type * as THREE from 'three';
import type { ItemId as ContentItemId } from './content/items';
import type { BridgeSite, LighthouseSite } from './world/landmarks';
import type { VillageSite } from './world/villages';
import type { CastleSite } from './world/castles';
import type { ChessSite } from './world/chess';
import type { MonsterKind as ContentMonsterKind } from './content/monsters';

// ─── ids ────────────────────────────────────────────────────────────────────

export type HeroId = 'lyosha' | 'solomiia' | 'pupsia' | 'david';
/** Defined by the cards, so adding a monster or an item touches one file. */
export type MonsterKind = ContentMonsterKind;
export type ItemId = ContentItemId;

// ─── world ──────────────────────────────────────────────────────────────────

export type Biome = 'meadow' | 'forest' | 'beach' | 'hills' | 'snow';

export const CHUNK_SIZE = 16;
export const WORLD_HEIGHT = 48;
export const SEA_LEVEL = 10;
/**
 * Bump when terrain generation changes in a way that moves the ground.
 * Saves remember the version they were made with (see systems/save.ts).
 */
export const TERRAIN_VERSION = 5;

export interface RayHit {
  /** The block that was hit. */
  x: number;
  y: number;
  z: number;
  /** Normal of the face that was hit, one of the six axis directions. */
  nx: number;
  ny: number;
  nz: number;
  distance: number;
}

/** One block of a hand-made structure, relative to the structure origin. */
export interface StructureBlock {
  dx: number;
  dy: number;
  dz: number;
  id: number;
}

/** Handed to `onChunkGenerated` so the game can scatter pickups deterministically. */
export interface ChunkInfo {
  cx: number;
  cz: number;
  /** World x/z of the chunk's min corner. */
  x0: number;
  z0: number;
  /** Deterministic per-chunk random in [0,1), seeded from world seed + cx,cz. */
  rand: () => number;
  biomeAt(x: number, z: number): Biome;
  /** y where feet stand on dry land at this column, or null for water/no ground. */
  dryGroundAt(x: number, z: number): number | null;
}

export interface WorldOptions {
  seed: number;
  /** Radius in chunks around the focus that is kept meshed. */
  renderDistance: number;
}

/** Face directions, the low 3 bits of `FaceBuffers.face`. */
export const DIR = { PX: 0, NX: 1, PY: 2, NY: 3, PZ: 4, NZ: 5 } as const;

/**
 * Style-neutral geometry of one render pass of a chunk. The skin's material
 * reads these attributes; it never needs to know how the mesher works.
 */
export interface FaceBuffers {
  /** World-space positions (the mesh sits at the origin). */
  position: Float32Array;
  normal: Float32Array;
  /**
   * Face-local coordinates measured in BLOCKS (0..w, 0..h of a merged quad),
   * so `fract(uv)` is the position inside one block face — a pixel texture
   * tiles with it, a toy brick draws its bevel and stud with it.
   */
  uv: Float32Array;
  /** Ambient occlusion per vertex, 0 (dark corner) .. 1 (open). */
  ao: Float32Array;
  /** blockId * 8 + dir, per vertex (constant across a face). */
  face: Float32Array;
  index: Uint32Array;
}

export interface ChunkGeometry {
  cx: number;
  cz: number;
  opaque: FaceBuffers;
  /** Water and glass. */
  transparent: FaceBuffers;
  /** Solid blocks with air above: x, y, z, blockId per entry (world coords). For studs and grass tufts. */
  tops: Int32Array;
}

/**
 * Implemented by `src/world/World.ts` as `export class World implements IWorld`.
 * Constructor: `new World(scene: THREE.Scene, opts: WorldOptions, skin: Skin)`.
 */
export interface IWorld {
  readonly seed: number;
  /** Stream chunks around the focus. Call every frame; work is budgeted per call. */
  update(focus: THREE.Vector3): void;
  /** Swap the look: new materials, re-decorate; geometry is kept. */
  setSkin(skin: Skin): void;
  /** Block id at integer world coords. Generates terrain data on demand if the chunk is not loaded. y<0 → STONE, y>=WORLD_HEIGHT → AIR. */
  getBlock(x: number, y: number, z: number): number;
  /** Changes a block, records it as an edit, remeshes the affected chunk(s). */
  setBlock(x: number, y: number, z: number, id: number): void;
  isSolid(x: number, y: number, z: number): boolean;
  isWater(x: number, y: number, z: number): boolean;
  /** y where feet stand: one above the highest solid block in the column at or below `fromY` (default: top of world). */
  groundHeight(x: number, z: number, fromY?: number): number;
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): RayHit | null;
  /** A dry, flat-ish grass spot near (x, z); returns feet position. */
  findSpawn(nearX: number, nearZ: number): THREE.Vector3;
  biomeAt(x: number, z: number): Biome;
  /** Writes blocks as edits (persisted). Used for the house. */
  placeStructure(x: number, y: number, z: number, blocks: StructureBlock[]): void;
  /** Inclusive rectangle; afterwards groundHeight == y everywhere in it (fills below, clears clearHeight above). */
  flattenArea(x0: number, z0: number, x1: number, z1: number, y: number, clearHeight: number): void;
  exportEdits(): Record<string, number>;
  importEdits(edits: Record<string, number>): void;
  /** Forgets the edit at this block: the generated block comes back (land growing back). */
  revertBlock?(x: number, y: number, z: number): void;
  /**
   * An invisible solid cell (a building's body): bodies collide with it, nothing is drawn or saved.
   * Counted, so two buildings may share a cell; `on` false takes one away.
   */
  /** Landmarks the world grows from its seed (world/landmarks.ts) near a point. */
  lighthousesNear?(x: number, z: number, radius: number): LighthouseSite[];
  bridgesNear?(x: number, z: number, radius: number): BridgeSite[];
  /** The four villages (world/villages.ts). */
  villages?(): VillageSite[];
  /** The four castles, far beyond the villages (world/castles.ts). */
  castles?(): CastleSite[];
  /** The chess kingdom's square, if the world found a place for it (world/chess.ts). */
  chess?(): ChessSite | null;
  setBarrier?(x: number, y: number, z: number, on: boolean): void;
  /** Everything within the render distance is meshed (after a long jump: the place is ready to show). */
  isIdle?(): boolean;
  /** Called once per chunk per session, the first time it is meshed. */
  onChunkGenerated: ((info: ChunkInfo) => void) | null;
  /** Called when a chunk leaves the render distance. */
  onChunkUnloaded: ((cx: number, cz: number) => void) | null;
  /** 0 = night, 1 = full day. */
  setDaylight(k: number): void;
  /** Changes the radius kept meshed (quality levels); far chunks unload on the next update. */
  setRenderDistance?(chunks: number): void;
}

// ─── look ───────────────────────────────────────────────────────────────────

export type SkinId = 'pixel' | 'toy' | 'hybrid';
/** 0 = light (weak tablets), 1 = full. */
export type QualityTier = 0 | 1;

/** How a skin dresses the world and the characters. Lives in src/render/skins/. */
export interface Skin {
  readonly id: SkinId;
  /** Material for chunk meshes; reads attributes uv, ao, face (see FaceBuffers). */
  chunkMaterial(pass: 'opaque' | 'transparent'): THREE.Material;
  /** Extra per-chunk objects (e.g. studs), only near the camera. Null when nothing to add. */
  decorate?(g: ChunkGeometry, distChunks: number): THREE.Object3D | null;
  /** Temporarily scatter loose decorative plants; null only advances restoration. World blocks stay intact. */
  disturbDecor?(at:THREE.Vector3|null,seconds:number,onBreak:(at:THREE.Vector3,color:number)=>void):void;
  /** Loose plants on these blocks stay hidden while ground cover (a town's road) lies there; called again when it changes. */
  coverDecor?(covered:(x:number,z:number)=>boolean):void;
  /** Material for a part of a character or item. Same colour, different look per skin. */
  /** `vertexColors`: the mesh carries its colours per vertex (merged parts); `color` is then white. */
  partMaterial(color: string | number, opts?: { emissive?: boolean; map?: THREE.Texture; transparent?: boolean; vertexColors?: boolean }): THREE.Material;
  /** Adds the skin's lights / sky / fog to the scene once. */
  setupScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void;
  /** Called every frame: daylight 0..1, the point the camera follows. */
  updateScene(daylight: number, focus: THREE.Vector3): void;
  /** Renders the frame (lets a skin add post effects). */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void;
  setTier(tier: QualityTier): void;
  /** Studs on the ground bricks, on or off apart from the tier (they stay on tier 0; only the last quality rung drops them). */
  setStuds?(on: boolean): void;
  /** Tier 1 only: 'cheap' = a lighter post pass for weak GPUs (same look, fewer samples). */
  setPostQuality?(q: 'full' | 'cheap'): void;
  /** Builds in the background the shaders the other tier and post pass draw the scene with, so a later switch does not stall. */
  prepareTiers?(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void>;
  dispose(): void;
}

// ─── models ─────────────────────────────────────────────────────────────────

/**
 * Rig convention shared by every model source. No bones, no skinning:
 * each part is an Object3D whose origin is its joint, named exactly as below
 * (also the node names inside a .glb). Feet at the root origin, facing +Z.
 *   biped:     head, body, armL, armR, legL, legR (+ optional hair, tool)
 *   quadruped: head, body, legFL, legFR, legBL, legBR, tail, tail2
 *   spider:    body, head, leg0 … leg7
 *   static:    no animated parts (houses, props, drawn objects)
 * "L" is the character's own left (+X when facing +Z).
 */
export type RigType = 'biped' | 'quadruped' | 'spider' | 'static';

export interface Rig {
  type: RigType;
  root: THREE.Group;
  parts: Record<string, THREE.Object3D>;
  /** Approximate height in blocks. */
  height: number;
  /** Optional blink/sleep eyes: the game swaps materials on this mesh. */
  eyes?: { mesh: THREE.Mesh; open: THREE.Material; closed: THREE.Material };
}

/** Where a model comes from. Cards point at models with this. */
export type ModelRef =
  | { kind: 'parts'; id: string } // built in code from boxes: src/assets/parts/<id>.ts
  | { kind: 'glb'; url: string; rig: RigType } // made in Blender: public/models/<name>.glb
  | { kind: 'drawing'; id: string }; // the child's drawing, from IndexedDB (stage 2)

/**
 * One-shot actions return to idle/walk by themselves; 'sleep' and 'dance' hold until another action.
 * 'wake' gets up, stretches and yawns (eyes shut during the yawn); 'cheer' hops twice with arms up;
 * 'dance' bounces to the music's beat (120 a minute).
 * 'sit' sits down with the hips at the model's origin (a seat, a blanket); 'eat' sits and takes bites,
 * hands (paws, a head bob) to the mouth. Both are held until another action.
 */
export type ModelAction = 'idle' | 'attack' | 'cast' | 'hurt' | 'happy' | 'sleep' | 'wake' | 'cheer' | 'dance' | 'sit' | 'eat' | 'stir';

/** A rig with the shared procedural animator attached. */
export interface CharacterModel {
  root: THREE.Group;
  height: number;
  /** Advance animation. `moveSpeed` is horizontal speed in blocks/s (0 = standing). dt = 0 snaps to the pose. */
  update(dt: number, moveSpeed: number): void;
  play(action: ModelAction): void;
  dispose(): void;
}

/** Implemented by src/assets/models.ts. */
export interface IModels {
  /** Loads glb files / drawings so that `character` can be synchronous later. */
  preload(refs: ModelRef[]): Promise<void>;
  character(ref: ModelRef): CharacterModel;
  item(id: ItemId): THREE.Object3D;
  /** An artifact's model (content/artifacts.ts), built like an item. */
  artifact(id: string): THREE.Object3D;
  setSkin(skin: Skin): void;
}

/** A hand-built structure plus the special spots the game needs. */
export interface HouseBlueprint {
  /** Footprint size in blocks (x and z). Origin = min corner; dy=0 is the floor layer, feet stand at dy=1. */
  sizeX: number;
  sizeZ: number;
  blocks: StructureBlock[];
  /** The roof is a separate model, faded out while a hero is inside so the camera can see in. */
  createRoof(skin: Skin): THREE.Group;
  /** Feet positions relative to the origin, at block centres (x + 0.5). */
  wakeSpot: { dx: number; dy: number; dz: number };
  chestSpot: { dx: number; dy: number; dz: number };
  campfireSpot: { dx: number; dy: number; dz: number };
  /**
   * Where each hero sleeps before the game starts: the model's feet origin on
   * the bed / cushion top (dy may be fractional) and its yaw. A bed is centred
   * on its sleeper's x/z, head end towards -Z.
   */
  sleepSpots: Record<HeroId, { dx: number; dy: number; dz: number; yaw: number }>;
  /** The door prop's hinge (bottom of the hinged edge) and its closed yaw; the leaf runs towards +X. */
  doorSpot: { dx: number; dy: number; dz: number; yaw: number };
  /** Interior rectangle (relative, min inclusive / max exclusive) for "hero is inside". */
  interior: { x0: number; z0: number; x1: number; z1: number };
}

// ─── voice & sound ──────────────────────────────────────────────────────────

export type Speaker =
  | 'narrator' | 'lyosha' | 'solomiia' | 'pupsia' | 'david' | 'monster'
  | 'elf' | 'elf_kid' | 'gnome' | 'robot' | 'alien' | 'alien_kid'
  | 'elf_queen' | 'gnome_king' | 'robot_chief' | 'alien_captain' | 'sirko'
  /** The news anchor on the grandmothers' TV (heard through the set's little speaker, voice/voice.ts). */
  | 'anchor';

/** Entry of src/content/lines.json — the single source for voice generation. */
export interface Line {
  speaker: Speaker;
  text: string;
}

export type SfxName =
  | 'arrow'
  | 'jump'
  | 'hit'
  | 'lightning'
  | 'coin'
  | 'pickup'
  | 'sticker'
  | 'poof'
  | 'hurt'
  | 'place'
  | 'break'
  | 'wake'
  | 'switch'
  | 'step'
  | 'click'
  | 'door'
  /** «Дзинь»: an arrow or a bolt bouncing off stone. */
  | 'clink'
  /** A deep rumble: the boss's stomp and roar. */
  | 'rumble'
  /** One putt of a toy engine (the generator, a few times a second). */
  | 'chug'
  /** A soft gust: the weather turning at the kit's weather pad. */
  | 'whoosh'
  /** Бабуся's house lifts off: a soft rising sweep with a breath of air. */
  | 'lift'
  /** A gust of wind that swells and fades (the flying house), not a loop. */
  | 'wind'
  /** Water poured from a watering can: a soft shower with a few plips (the garden bed). */
  | 'splash'
  /** Сірко (systems/pets.ts): a happy bark, a soft whine, munching, quick sniffs. */
  | 'bark'
  | 'whine'
  | 'chomp'
  | 'sniff'
  /** A little plop into water with a bubble (fish food into the aquarium). */
  | 'plop'
  /** The news jingle: the grandmothers' TV switching on to the monster news (systems/tvNews.ts). */
  | 'news'
  /** «Ві-і-і»: a hero whizzing down the playroom's slide (systems/playroom.ts). */
  | 'whee'
  /** «Ту-ту»: the toy train's whistle as it leaves the station (systems/city.ts). */
  | 'toot'
  /** «Ні-ні»: a living chess piece shaking its head at a cell it cannot go to (systems/boardPlay.ts). */
  | 'nope'
  /** «Хі-хі»: a black pawn giggling as it is taken and hops off the board. */
  | 'giggle'
  /** Monsters' own voices (MonsterCard.cry), made in code. */
  | 'cry_siren'
  | 'cry_growl'
  | 'cry_hiss'
  | 'cry_beep';

export interface IVoice {
  /** Must be called from a user gesture once (mobile audio unlock). */
  unlock(): void;
  /** Speak a line by id from lines.json. Lower priority lines are dropped while a higher one plays. Missing mp3 → silently ignored. */
  say(lineId: string, opts?: { priority?: number; interrupt?: boolean }): void;
  isSpeaking(): boolean;
  setVolume(v: number): void;
}

export interface ISfx {
  unlock(): void;
  play(name: SfxName, opts?: { volume?: number; pitch?: number }): void;
  setVolume(v: number): void;
  /** Soft ambient loop for day / night; null stops it. */
  ambient(kind: 'day' | 'night' | null): void;
}
