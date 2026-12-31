/**
 * «Веріті» — the third giant, Льоша's own (2026-12-31). By day a round yellow
 * toy ball with two black eyes and a wide toothy grin rolls about its glade;
 * at night the ball opens up into a very tall, thin yellow figure: long legs,
 * arms hanging down to the knees, ribs and bones printed on in a darker yellow
 * and cream, and a big round head tilted to one side with the same grin. Warm
 * yellow plastic, never scary: a toy, not a skeleton. ~8.5 blocks tall.
 *
 * Rig: biped (head, body, armL, armR, legL, legR). Extra named nodes the boss
 * system drives itself (not rig parts, so the animator leaves them alone):
 *   `jaw`        the lower row of teeth, hinged at the back (rotation.x > 0 drops it; ~0.55 is wide open);
 *   `bossEyes`   the black eyes with their pale glints (scaled to flare);
 *   `ember`      the warm glow inside the open grin;
 *   `bossMouth`  where a shot counts as into the grin (it follows the tilted head);
 *   `crack1..3`  glowing cracks, shown one by one as lanterns break its armour;
 *   `verityBall` the daytime ball (its child `verityRoll` turns as it rolls).
 * Boss system shows the ball or the tall figure (`systems/boss.ts`).
 *
 * Shadows: the torso and the ball cast (only one of them is shown at a time);
 * every other mesh is marked `userData.toyNoShadow` with castShadow off.
 */
import * as THREE from 'three';
import type { Rig, Skin } from '../../contracts';
import { bipedFrame, type BipedDims } from './frames';
import { Kit, type Paint, type PartBuilder, type V3 } from './kit';

const YELLOW = '#f2c230';
const YELLOW_DEEP = '#d9a11c';
const YELLOW_LIGHT = '#ffd85a';
const BONE = '#fff1c9';
const INK = '#1d1712';
const TOOTH = '#fffaf0';
const GLINT: Paint = { c: '#fff6c8', glow: true };
const CRACK: Paint = { c: '#ffffff', glow: true };
const EMBER: Paint = { c: '#ffb12e', glow: true };

/** Hips at 3.6, neck at 6.1, shoulders at 5.8: a very tall, thin toy. */
const DIMS: BipedDims = { legH: 3.6, hipX: 0.42, bodyH: 2.5, armX: 0.98, shoulderY: 2.2 };
/** The daytime ball's radius. */
export const VERITY_BALL_R = 1.7;

/** The grin: an upper row of teeth with dark seams, the corners turned up. `y` is the row's middle. */
function teeth(p: PartBuilder, y: number, z: number, w: number, h: number, n: number): void {
  p.box([w, h, 0.06], [0, y, z], TOOTH);
  for (let i = 1; i < n; i++) p.box([0.035, h, 0.02], [-w / 2 + (w / n) * i, y, z + 0.035], INK);
  p.box([w + 0.1, 0.05, 0.02], [0, y, z + 0.035], INK);
}

export function build(skin: Skin): Rig {
  const kit = new Kit('verity', skin);
  const { root, parts } = bipedFrame(DIMS);

  // ── legs: thigh, knee, shin, a rounded foot; a cream bone printed down the front ──
  for (const leg of [parts.legL, parts.legR]) {
    kit
      .part(leg.name, leg)
      .box([0.5, 0.3, 0.5], [0, -0.05, 0], YELLOW)
      .box([0.42, 1.6, 0.42], [0, -0.95, 0], YELLOW)
      .box([0.5, 0.3, 0.5], [0, -1.85, 0.02], YELLOW_DEEP)
      .box([0.38, 1.4, 0.38], [0, -2.7, 0], YELLOW)
      .box([0.62, 0.32, 0.9], [0, -3.44, 0.16], YELLOW_DEEP)
      .box([0.5, 0.12, 0.7], [0, -3.22, 0.12], YELLOW)
      .box([0.07, 1.0, 0.02], [0, -1.0, 0.22], BONE)
      .box([0.16, 0.1, 0.02], [0, -0.48, 0.22], BONE)
      .box([0.16, 0.1, 0.02], [0, -1.52, 0.22], BONE)
      .box([0.07, 0.95, 0.02], [0, -2.7, 0.2], BONE)
      .box([0.15, 0.1, 0.02], [0, -2.2, 0.2], BONE)
      .done();
  }

  // ── torso: hips, a thin waist, the ribcage with its ribs, wide shoulders ──
  const torso = kit
    .part('body', parts.body)
    .box([1.0, 0.5, 0.62], [0, 0.2, 0], YELLOW)
    .box([0.62, 0.7, 0.46], [0, 0.78, 0], YELLOW)
    .box([1.32, 1.25, 0.76], [0, 1.65, 0], YELLOW)
    .box([1.12, 0.3, 0.66], [0, 1.02, 0], YELLOW_DEEP)
    .box([1.75, 0.36, 0.64], [0, 2.3, 0], YELLOW)
    .box([0.36, 0.5, 0.36], [0, 2.55, 0], YELLOW_DEEP);
  // the ribs: four deep-yellow grooves either side of a cream breastbone, front and back
  for (const z of [0.39, -0.39]) {
    torso.box([0.12, 1.05, 0.02], [0, 1.7, z], BONE);
    for (let i = 0; i < 4; i++) {
      const y = 1.25 + i * 0.25;
      const w = 0.46 - Math.abs(i - 1.5) * 0.04;
      for (const s of [-1, 1]) torso.box([w, 0.08, 0.02], [s * (0.1 + w / 2), y, z], YELLOW_DEEP, [0, 0, s * 0.12]);
    }
  }
  // a little belly button stud
  torso.box([0.12, 0.12, 0.03], [0, 0.72, 0.24], YELLOW_DEEP);
  const torsoMeshes = torso.done();

  // ── arms: very long, hanging to the knees; long soft fingers ──
  for (const arm of [parts.armL, parts.armR]) {
    const s = arm === parts.armL ? 1 : -1;
    const p = kit
      .part(arm.name, arm)
      .box([0.46, 0.4, 0.46], [0, -0.02, 0], YELLOW)
      .box([0.34, 1.5, 0.34], [0, -0.85, 0], YELLOW)
      .box([0.4, 0.26, 0.4], [0, -1.65, 0], YELLOW_DEEP)
      .box([0.3, 1.4, 0.3], [0, -2.42, 0], YELLOW)
      .box([0.48, 0.5, 0.24], [0, -3.3, 0.02], YELLOW_LIGHT)
      .box([0.06, 0.9, 0.02], [0, -0.85, 0.18], BONE)
      .box([0.06, 0.85, 0.02], [0, -2.42, 0.16], BONE);
    for (const dx of [-0.16, 0, 0.16]) p.box([0.11, 0.48, 0.12], [dx, -3.75, 0.03], YELLOW_LIGHT);
    p.box([0.11, 0.34, 0.12], [s * 0.27, -3.35, 0.1], YELLOW_LIGHT, [0, 0, s * 0.5]);
    p.done();
  }

  // ── the head: a big round yellow head on a thin neck, tilted to one side, looking a little down ──
  const neck = kit.part('neck', parts.head);
  neck.box([0.3, 0.6, 0.3], [0, 0.2, 0], YELLOW_DEEP).done();
  const skull = new THREE.Group();
  skull.name = 'verityHead';
  skull.position.set(0.12, 0.42, 0.06);
  skull.rotation.set(0.12, 0, -0.32);
  parts.head.add(skull);
  const hp = kit.part('verityHead', skull);
  // a rounded block head: the core and slimmer slabs on every side
  hp.box([1.7, 1.2, 1.5], [0, 1.1, 0], YELLOW)
    .box([1.45, 0.24, 1.3], [0, 1.8, 0], YELLOW)
    .box([1.1, 0.12, 1.0], [0, 1.96, 0], YELLOW)
    .box([0.14, 1.0, 1.25], [0.9, 1.1, 0], YELLOW)
    .box([0.14, 1.0, 1.25], [-0.9, 1.1, 0], YELLOW)
    .box([1.5, 0.95, 0.12], [0, 1.15, -0.8], YELLOW)
    // the inside of the mouth behind the teeth, dark
    .box([1.4, 0.5, 0.9], [0, 0.6, 0.25], INK);
  // the upper teeth, a wide grin; the corners turn up into the cheeks
  teeth(hp, 0.66, 0.76, 1.36, 0.26, 9);
  for (const s of [-1, 1]) hp.box([0.24, 0.07, 0.04], [s * 0.76, 0.86, 0.78], INK, [0, 0, s * 0.7]);
  hp.done();

  // the black eyes and their glints: one node so they widen together
  const eyes = new THREE.Group();
  eyes.name = 'bossEyes';
  eyes.position.set(0, 1.28, 0.76);
  skull.add(eyes);
  const ep = kit.part('bossEyes', eyes);
  for (const s of [-1, 1]) {
    ep.box([0.46, 0.52, 0.05], [s * 0.4, 0, 0], INK);
    ep.box([0.34, 0.62, 0.05], [s * 0.4, 0, 0], INK);
    ep.box([0.12, 0.12, 0.03], [s * 0.4 - 0.1, 0.13, 0.03], GLINT);
  }
  ep.done();

  // the warm glow inside the grin, shown while it is open
  const ember = new THREE.Group();
  ember.name = 'ember';
  ember.visible = false;
  skull.add(ember);
  kit.part('ember', ember).box([1.1, 0.34, 0.05], [0, 0.55, 0.72], EMBER).done();

  // the lower jaw: hinged at the back of the head; the lower teeth in front
  const jaw = new THREE.Group();
  jaw.name = 'jaw';
  jaw.position.set(0, 0.5, -0.6);
  skull.add(jaw);
  const jp = kit.part('jaw', jaw);
  jp.box([1.6, 0.42, 1.38], [0, -0.16, 0.66], YELLOW).box([1.2, 0.12, 1.1], [0, -0.42, 0.6], YELLOW);
  teeth(jp, -0.03, 1.36, 1.24, 0.2, 8);
  jp.done();

  // where a shot counts as into the grin
  const mouth = new THREE.Group();
  mouth.name = 'bossMouth';
  mouth.position.set(0, 0.55, 0.85);
  skull.add(mouth);

  // ── armour cracks: three sets that glow one by one ──
  const crackSet = (i: number, parent: THREE.Object3D, lines: V3[][]) => {
    const g = new THREE.Group();
    g.name = `crack${i}`;
    g.visible = false;
    parent.add(g);
    const p = kit.part(`crack${i}`, g);
    for (const line of lines) for (let k = 0; k < line.length - 1; k++) p.beam(line[k], line[k + 1], 0.09, CRACK);
    p.done();
  };
  crackSet(1, parts.body, [
    [[0.5, 2.15, 0.41], [0.3, 1.9, 0.41], [0.52, 1.6, 0.41], [0.36, 1.3, 0.41]],
    [[0.3, 1.9, 0.41], [0.12, 1.98, 0.41]],
  ]);
  crackSet(2, parts.body, [
    [[-0.55, 2.0, 0.41], [-0.34, 1.7, 0.41], [-0.56, 1.4, 0.41], [-0.32, 1.12, 0.41]],
    [[-0.2, 0.9, 0.25], [-0.05, 0.65, 0.25]],
  ]);
  crackSet(3, skull, [
    [[-0.5, 1.95, 0.4], [-0.2, 1.75, 0.66], [-0.38, 1.6, 0.76]],
    [[0.55, 1.9, -0.3], [0.7, 1.7, 0.2], [0.82, 1.5, 0.45]],
  ]);

  // ── the daytime ball: a round yellow toy, the same eyes and grin ──
  const ball = new THREE.Group();
  ball.name = 'verityBall';
  ball.position.y = VERITY_BALL_R;
  ball.visible = false;
  root.add(ball);
  const roll = new THREE.Group();
  roll.name = 'verityRoll';
  ball.add(roll);
  const bp = kit.part('verityRoll', roll);
  const R = VERITY_BALL_R;
  for (let y = -R + 0.2; y < R; y += 0.4) {
    const r = Math.sqrt(Math.max(0.05, R * R - y * y));
    bp.box([2 * r, 0.42, 1.45 * r], [0, y, 0], YELLOW).box([1.45 * r, 0.42, 2 * r], [0, y, 0], YELLOW);
  }
  // eyes and grin on the front
  for (const s of [-1, 1]) {
    bp.box([0.5, 0.6, 0.06], [s * 0.5, 0.5, 1.62], INK);
    bp.box([0.38, 0.72, 0.06], [s * 0.5, 0.5, 1.61], INK);
    bp.box([0.12, 0.12, 0.03], [s * 0.5 - 0.1, 0.65, 1.66], GLINT);
  }
  teeth(bp, -0.3, 1.66, 1.8, 0.36, 10);
  teeth(bp, -0.64, 1.5, 1.4, 0.3, 8);
  for (const s of [-1, 1]) bp.box([0.3, 0.08, 0.05], [s * 0.98, -0.06, 1.5], INK, [0, 0, s * 0.7]);
  const ballMeshes = bp.done();

  // Shadows: the torso and the ball; everything else only receives.
  const casters = new Set<THREE.Object3D>([...torsoMeshes, ...ballMeshes].filter((m) => m.name.endsWith('_vc')));
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (casters.has(m)) {
      m.castShadow = true;
      return;
    }
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.toyNoShadow = true;
  });

  return { type: 'biped', root, parts, height: 8.5 };
}
