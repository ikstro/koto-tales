/**
 * The townsfolk: grown-up toy people who move into the town the child builds, a head taller than
 * the heroes (1.64–1.76 against 1.48), with the heroes' big friendly heads and round dot eyes.
 * One builder dressed by a `TownLook`: a man (broad shoulders, trousers) or a woman (a little
 * narrower, a skirt or trousers, lashes and rosy cheeks); short, curly, bob, bun or ponytail hair
 * in their own colour; a plain tee or a long-sleeved top in one of the palette's colours, now and
 * then with stripes, glasses, a moustache, an apron, a peaked cap or a wide straw hat. The working
 * people (`JOB_LOOKS`) read as their job: the cook in a tall puffy white hat and a white apron over
 * a blue jacket; the baker in a white kerchief with coral dots and a cream apron, rosy-cheeked; the farmer in a wide
 * straw hat, a green shirt with rolled sleeves, brown dungarees and boots; the shopkeeper in a teal
 * visor and a mustard apron, her ponytail swinging; the guard in a round mustard toy helmet with a
 * coral crest, a teal tunic with a cream sash, a belt and a moustache. Every
 * figure is six meshes: the head (face, hair and hat all on its face atlas), the body, two arms
 * and two legs, so eight can walk about at once.
 */
import * as THREE from 'three';
import type { Rig, Skin } from '../../contracts';
import { faceAtlas, type FaceSpec } from '../faces';
import { bipedFrame } from './frames';
import { Kit, type PartBuilder } from './kit';

export interface TownLook {
  figure: 'man' | 'woman';
  hair: string;
  hairStyle: 'short' | 'curly' | 'bob' | 'bun' | 'pony' | 'cap';
  skin: string;
  top: string;
  bottom: string;
  /** A skirt in `bottom` instead of trousers. */
  skirt?: boolean;
  /** Long sleeves (a jumper, a jacket); otherwise a tee with bare forearms. */
  long?: boolean;
  /** Two bands across the top in this colour. */
  stripes?: string;
  apron?: string;
  /** Straps over the shoulders from the apron's bib: dungarees. */
  straps?: boolean;
  /**
   * `cook` a tall puffy cook's hat; `straw` a wide straw hat; `kerchief` a low white cloth cap knotted
   * at the back; `visor` a band round the head with a peak; `helmet` a round toy helmet with a crest.
   */
  hat?: 'cook' | 'straw' | 'kerchief' | 'visor' | 'helmet' | 'none';
  /** The peaked cap's colour (`hairStyle: 'cap'`), the straw hat's band, the visor, or the helmet's crest. */
  accent?: string;
  shoes?: string;
  /** Tall boots up the shin, in this colour. */
  boots?: string;
  glasses?: boolean;
  moustache?: boolean;
  /** Big round rosy cheeks. */
  rosy?: boolean;
  /** Short sleeves rolled up to the elbow (a cuff band); tee sleeves otherwise. */
  rolled?: boolean;
  /** The top goes on over the hips as a tunic, with a belt in this colour. */
  tunic?: string;
  /** A band across the chest from one shoulder to the other hip. */
  sash?: string;
  /** Scales the legs and the body (1 = the usual grown-up). */
  tall?: number;
}

const SKIN_LIGHT = '#f6cdaa';
const SKIN_WARM = '#f0bf98';
const SKIN_TAN = '#d9a074';
const SKIN_BROWN = '#b47a50';
const SKIN_DEEP = '#8d5a3a';

const HAIR_BLACK = '#2e2420';
const HAIR_DARK = '#5a3420';
const HAIR_CHESTNUT = '#7d4526';
const HAIR_GINGER = '#c8642a';
const HAIR_BLOND = '#e6c260';
const HAIR_LIGHT_BROWN = '#a77a4e';
const HAIR_GREY = '#c4c2bc';

const CORAL = '#e0583f';
const TEAL = '#2f918b';
const MUSTARD = '#eab02b';
const BLUE = '#2f7fd6';
const GREEN = '#3fa142';
const PINK = '#ee6a82';
const CREAM = '#ffe3a3';

const JEANS = '#3f70b8';
const KHAKI = '#c9b07a';
const NAVY = '#2f3c5c';
const CHARCOAL = '#4a4a54';
const BROWN = '#7a5230';

const SHOES_DARK = '#3a302c';
const SHOES_BROWN = '#6e4520';
const SOLES = '#d5d0c4';
const STRAW = '#e8c46a';
const WHITE = '#fbf8f0';
const FRAME = '#2a2220';
const CLOTH_SHADE = '#e6e0d2';
const DUNGAREES = '#8a5a2b';
const BOOTS = '#4a3426';
const BUCKLE = '#eab02b';

/** Twelve townsfolk: even indices men, odd women, each clearly their own at the game's distance. */
export const TOWN_LOOKS: TownLook[] = [
  // 0 an ordinary man: short dark-brown hair, a blue tee, khaki trousers
  { figure: 'man', hair: HAIR_DARK, hairStyle: 'short', skin: SKIN_WARM, top: BLUE, bottom: KHAKI, shoes: SHOES_BROWN },
  // 1 an ordinary woman: a chestnut bob, a coral top, a denim skirt
  { figure: 'woman', hair: HAIR_CHESTNUT, hairStyle: 'bob', skin: SKIN_LIGHT, top: CORAL, bottom: JEANS, skirt: true },
  // 2 black curls, a mustard tee, charcoal trousers
  { figure: 'man', hair: HAIR_BLACK, hairStyle: 'curly', skin: SKIN_BROWN, top: MUSTARD, bottom: CHARCOAL, tall: 1.04 },
  // 3 a blond bun, a teal jumper, a cream skirt
  { figure: 'woman', hair: HAIR_BLOND, hairStyle: 'bun', skin: SKIN_LIGHT, top: TEAL, bottom: CREAM, skirt: true, long: true, accent: CORAL },
  // 4 ginger hair under a green cap, a moustache, a cream tee with blue stripes, brown trousers
  { figure: 'man', hair: HAIR_GINGER, hairStyle: 'cap', skin: SKIN_LIGHT, top: CREAM, stripes: BLUE, bottom: BROWN, accent: GREEN, moustache: true },
  // 5 a black ponytail, a pink tee, jeans
  { figure: 'woman', hair: HAIR_BLACK, hairStyle: 'pony', skin: SKIN_TAN, top: PINK, bottom: JEANS, accent: MUSTARD, tall: 1.03 },
  // 6 short grey hair, glasses, a green cardigan, navy trousers
  { figure: 'man', hair: HAIR_GREY, hairStyle: 'short', skin: SKIN_WARM, top: GREEN, bottom: NAVY, long: true, glasses: true },
  // 7 ginger curls, a mustard top, a green skirt
  { figure: 'woman', hair: HAIR_GINGER, hairStyle: 'curly', skin: SKIN_LIGHT, top: MUSTARD, bottom: GREEN, skirt: true },
  // 8 a wide straw hat with a coral band, light-brown hair, a teal tee, jeans, a green apron
  { figure: 'man', hair: HAIR_LIGHT_BROWN, hairStyle: 'short', hat: 'straw', accent: CORAL, skin: SKIN_TAN, top: TEAL, bottom: JEANS, apron: GREEN, tall: 1.03 },
  // 9 a black bob, a blue top, a coral skirt
  { figure: 'woman', hair: HAIR_BLACK, hairStyle: 'bob', skin: SKIN_DEEP, top: BLUE, bottom: CORAL, skirt: true },
  // 10 dark curls, a coral tee with cream stripes, khaki trousers
  { figure: 'man', hair: HAIR_DARK, hairStyle: 'curly', skin: SKIN_DEEP, top: CORAL, stripes: CREAM, bottom: KHAKI, shoes: SHOES_BROWN },
  // 11 a grey bun, glasses, a cream cardigan, a pink skirt
  { figure: 'woman', hair: HAIR_GREY, hairStyle: 'bun', skin: SKIN_WARM, top: CREAM, bottom: PINK, skirt: true, long: true, glasses: true, accent: PINK },
];

/** The town's cook: a tall white cook's hat, a white apron over a blue jacket, a moustache. */
export const COOK_LOOK: TownLook = {
  figure: 'man',
  hair: HAIR_DARK,
  hairStyle: 'short',
  hat: 'cook',
  skin: SKIN_WARM,
  top: BLUE,
  bottom: CHARCOAL,
  apron: WHITE,
  long: true,
  moustache: true,
  tall: 1.02,
};

/** The town's working people: each reads as their job at the game's distance. */
export const JOB_LOOKS: Record<'cook' | 'baker' | 'farmer' | 'keeper' | 'guard', TownLook> = {
  cook: COOK_LOOK,
  // the baker: a white kerchief with a coral hem and dots over a light-brown bob, a cream apron over a coral top, rosy cheeks
  baker: { figure: 'woman', hair: HAIR_LIGHT_BROWN, hairStyle: 'bob', hat: 'kerchief', skin: SKIN_LIGHT, top: CORAL, bottom: BROWN, skirt: true, apron: CREAM, rosy: true },
  // the farmer: a wide straw hat, a green shirt with rolled sleeves, brown dungarees, tall boots
  farmer: {
    figure: 'man',
    hair: HAIR_BLOND,
    hairStyle: 'short',
    hat: 'straw',
    accent: BROWN,
    skin: SKIN_TAN,
    top: GREEN,
    rolled: true,
    bottom: BROWN,
    apron: DUNGAREES,
    straps: true,
    boots: BOOTS,
    tall: 1.03,
  },
  // the shopkeeper: a teal visor, a dark ponytail, a mustard apron over a blue top
  keeper: { figure: 'woman', hair: HAIR_DARK, hairStyle: 'pony', hat: 'visor', accent: TEAL, skin: SKIN_WARM, top: BLUE, bottom: NAVY, apron: MUSTARD, tall: 1.02 },
  // the guard: a round mustard toy helmet with a coral crest, a teal tunic with a cream sash, a moustache
  guard: {
    figure: 'man',
    hair: HAIR_BLACK,
    hairStyle: 'short',
    hat: 'helmet',
    accent: CORAL,
    skin: SKIN_BROWN,
    top: TEAL,
    long: true,
    tunic: SHOES_BROWN,
    sash: CREAM,
    bottom: NAVY,
    boots: SHOES_DARK,
    moustache: true,
    tall: 1.05,
  },
};

const shade = (hex: string, k: number): string => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/** The 8×8 face of a look: dot eyes with a glint, a smile; lashes and rosy cheeks for women. */
export function townFace(look: TownLook): FaceSpec {
  const woman = look.figure === 'woman';
  // skin, hair, hair shade, ear, hat, hat trim, glasses, hair light
  const [hatC, trimC] = hatColours(look);
  const swatches = [look.skin, look.hair, shade(look.hair, 0.78), shade(look.skin, 0.9), hatC, trimC, FRAME, shade(look.hair, 1.2)];
  const pal: Record<string, string> = {
    H: look.hair,
    K: '#2a1c16',
    W: '#ffffff',
    P: woman ? '#f2917f' : `#${new THREE.Color(look.skin).lerp(new THREE.Color('#f2917f'), 0.4).getHexString()}`,
    M: woman ? '#c4524a' : '#9e4a40',
  };
  const fringe = look.hairStyle === 'bun' || look.hairStyle === 'pony' ? 'HHH..HHH' : 'HHHHHHHH';
  const open = woman
    ? [fringe, '........', 'KKW..WKK', '.KK..KK.', look.rosy ? 'PP....PP' : 'P......P', look.rosy ? 'P.M..M.P' : '..M..M..', '...MM...', '........']
    : [fringe, '........', '.KW..KW.', '.KK..KK.', '........', look.moustache ? '.HHHHHH.' : '..M..M..', look.moustache ? '..MMMM..' : '...MM...', '........'];
  return { swatches, pal, open, closed: { 2: '........', 3: '.KK..KK.' } };
}

/** The hat's colour and its trim (swatches 4 and 5); also the bun's and the ponytail's tie. */
function hatColours(look: TownLook): [string, string] {
  switch (look.hat) {
    case 'cook':
      return [WHITE, CLOTH_SHADE];
    case 'straw':
      return [STRAW, look.accent ?? CORAL];
    case 'kerchief':
      return [WHITE, look.accent ?? CORAL];
    case 'visor': {
      const c = look.accent ?? TEAL;
      return [c, shade(c, 0.75)];
    }
    case 'helmet':
      return [MUSTARD, look.accent ?? CORAL];
    default: {
      const c = look.accent ?? CORAL;
      return [c, shade(c, 0.8)];
    }
  }
}

/** Look 0's face, for code that wants one face per part file. */
export const face: FaceSpec = townFace(TOWN_LOOKS[0]);

/** A short stable id per look: kits and face atlases are cached by it. */
function lookId(look: TownLook): string {
  const i = TOWN_LOOKS.indexOf(look);
  if (i >= 0) return `town_${i}`;
  for (const [job, l] of Object.entries(JOB_LOOKS)) if (look === l) return `town_${job}`;
  let h = 0;
  for (const ch of JSON.stringify(look)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return `town_x${(h >>> 0).toString(36)}`;
}

export function buildTownsfolk(skin: Skin, look: TownLook): Rig {
  const id = lookId(look);
  const kit = new Kit(id, skin, faceAtlas(id, townFace(look)));
  const man = look.figure === 'man';
  const k = look.tall ?? 1;
  const legH = (man ? 0.6 : 0.58) * k;
  const bodyH = (man ? 0.55 : 0.52) * k;
  const torsoW = man ? 0.5 : 0.46;
  const torsoD = man ? 0.28 : 0.27;
  const legW = man ? 0.21 : 0.19;
  const armW = man ? 0.15 : 0.135;
  const shoulderY = bodyH - 0.1;
  const { root, parts } = bipedFrame({ legH, hipX: man ? 0.12 : 0.11, bodyH, armX: man ? 0.325 : 0.3, shoulderY });

  const shoes = look.shoes ?? SHOES_DARK;
  const skirtD = torsoD + 0.08;
  for (const leg of [parts.legL, parts.legR]) {
    const p = kit.part(leg.name, leg);
    if (look.skirt) {
      // the top of the leg hides inside the skirt; bare legs below it
      p.box([legW - 0.02, 0.26, legW], [0, -0.13, 0], look.bottom).box([legW - 0.05, legH - 0.3, legW - 0.04], [0, -0.26 - (legH - 0.3) / 2 + 0.02, 0], look.skin);
    } else {
      p.box([legW, legH - 0.07, legW + 0.02], [0, -(legH - 0.07) / 2, 0], look.bottom).box([legW + 0.006, 0.04, legW + 0.026], [0, -legH + 0.11, 0], shade(look.bottom, 0.85));
    }
    if (look.boots) {
      // tall boots up the shin, a turned-down top
      p.box([legW + 0.025, 0.22, legW + 0.045], [0, -legH + 0.17, 0], look.boots).box([legW + 0.04, 0.045, legW + 0.06], [0, -legH + 0.28, 0], shade(look.boots, 1.25));
    }
    p.box([legW + 0.01, 0.08, 0.28], [0, -legH + 0.06, 0.03], look.boots ?? shoes).box([legW + 0.015, 0.035, 0.285], [0, -legH + 0.0175, 0.03], SOLES).done();
  }

  const body = kit
    .part('body', parts.body)
    .box([torsoW, bodyH, torsoD], [0, bodyH / 2, 0], look.top)
    .box([torsoW + 0.02, 0.06, torsoD + 0.02], [0, 0.03, 0], man ? shade(look.bottom, 0.8) : shade(look.top, 0.85))
    // a crew neck for men, a wider scoop of bare neck for women
    .box(man ? [0.18, 0.035, 0.02] : [0.22, 0.06, 0.02], [0, bodyH - (man ? 0.03 : 0.035), torsoD / 2], man ? shade(look.top, 0.82) : look.skin);
  if (look.stripes) {
    for (const y of [0.42, 0.66]) body.box([torsoW + 0.006, 0.055, torsoD + 0.006], [0, bodyH * y, 0], look.stripes);
  }
  if (look.tunic) {
    // the tunic's skirt over the hips, a belt with a mustard buckle
    body
      .box([torsoW + 0.06, 0.2, torsoD + 0.06], [0, -0.06, 0], look.top)
      .box([torsoW + 0.07, 0.035, torsoD + 0.07], [0, -0.155, 0], shade(look.top, 0.82))
      .box([torsoW + 0.075, 0.07, torsoD + 0.075], [0, 0.06, 0], look.tunic)
      .box([0.1, 0.08, 0.03], [0, 0.06, (torsoD + 0.075) / 2 + 0.01], BUCKLE);
  }
  if (look.sash) {
    // from the left shoulder down to the right hip, round the front and the back
    const sx = torsoW * 0.78;
    const sy = bodyH * 0.86;
    body.box([0.085, Math.hypot(sx, sy), torsoD + 0.016], [0, bodyH * 0.53, 0], look.sash, [0, 0, -Math.atan2(sx, sy)]);
  }
  if (look.skirt) {
    body
      .box([torsoW + 0.1, 0.3, skirtD], [0, -0.1, 0], look.bottom)
      .box([torsoW + 0.11, 0.04, skirtD + 0.01], [0, -0.23, 0], shade(look.bottom, 0.82));
  }
  if (look.apron) addApron(body, look, bodyH, torsoW, look.skirt ? skirtD : torsoD, torsoD);
  body.done();

  addHead(kit, parts.head, look);

  const armLen = shoulderY;
  for (const arm of [parts.armL, parts.armR]) {
    const a = kit.part(arm.name, arm);
    if (look.long) {
      const low = -(armLen - 0.11);
      a.box([armW, 0.06 - low, armW + 0.02], [0, (0.06 + low) / 2, 0], look.top).box([armW + 0.006, 0.04, armW + 0.026], [0, low + 0.02, 0], shade(look.top, 0.82));
    } else if (look.rolled) {
      // a sleeve down to the elbow, rolled up into a lighter cuff
      a.box([armW + 0.01, 0.28, armW + 0.03], [0, -0.08, 0], look.top)
        .box([armW + 0.03, 0.06, armW + 0.05], [0, -0.22, 0], shade(look.top, 1.2))
        .box([armW - 0.025, armLen - 0.28, armW - 0.01], [0, -0.2 - (armLen - 0.28) / 2, 0], look.skin);
    } else {
      a.box([armW + 0.01, 0.22, armW + 0.03], [0, -0.05, 0], look.top).box([armW - 0.025, armLen - 0.24, armW - 0.01], [0, -0.14 - (armLen - 0.24) / 2, 0], look.skin);
    }
    a.box([armW - 0.015, 0.12, armW + 0.005], [0, -armLen + 0.06, 0], look.skin).done();
  }

  const top = hairTop(look);
  return { type: 'biped', root, parts, height: Math.round((legH + bodyH + top) * 100) / 100, eyes: kit.eyes };
}

/** How far the hair or hat rises over the head pivot. */
function hairTop(look: TownLook): number {
  if (look.hat === 'cook') return 0.84;
  if (look.hat === 'helmet') return 0.81;
  if (look.hat === 'straw') return 0.64;
  if (look.hat === 'kerchief') return 0.65;
  if (look.hairStyle === 'bun') return 0.66;
  if (look.hairStyle === 'cap') return 0.61;
  if (look.hairStyle === 'pony') return 0.7;
  if (look.hairStyle === 'curly') return 0.57;
  return 0.54;
}

/** A bib on the chest, a skirt of cloth down over the thighs, a tie round the waist. */
function addApron(b: PartBuilder, look: TownLook, bodyH: number, torsoW: number, lowD: number, torsoD: number): void {
  const c = look.apron!;
  const waist = bodyH * 0.36;
  const bottom = -0.3;
  b.box([torsoW * 0.62, bodyH - 0.06 - waist, 0.025], [0, (bodyH - 0.06 + waist) / 2, torsoD / 2 + 0.0125], c)
    .box([torsoW * 0.86, waist - bottom, 0.025], [0, (waist + bottom) / 2, lowD / 2 + 0.0125], c)
    .box([torsoW + 0.014, 0.035, torsoD + 0.014], [0, waist, 0], c)
    .box([torsoW * 0.3, 0.05, 0.03], [0, waist - 0.1, lowD / 2 + 0.03], shade(c, 0.9));
  if (look.straps) {
    // dungarees: two straps from the bib's corners over the shoulders and down the back, mustard buttons
    for (const sx of [-1, 1]) {
      const x = sx * torsoW * 0.24;
      b.box([0.065, 0.1, 0.03], [x, bodyH - 0.05, torsoD / 2 + 0.015], c)
        .box([0.065, 0.03, torsoD + 0.03], [x, bodyH + 0.005, 0], c)
        .box([0.065, bodyH * 0.6, 0.03], [x, bodyH * 0.69, -torsoD / 2 - 0.015], c)
        .box([0.045, 0.045, 0.02], [x, bodyH - 0.11, torsoD / 2 + 0.03], BUCKLE);
    }
  }
}

/** The head: one face-atlas mesh carrying the face box, the ears, the hair and the hat. */
function addHead(kit: Kit, head: THREE.Object3D, look: TownLook): void {
  const hair = { s: 1 };
  const hShade = { s: 2 };
  const hLight = { s: 7 };
  const hat = { s: 4 };
  const trim = { s: 5 };
  const frame = { s: 6 };
  const b = kit
    .part('head', head)
    .box([0.5, 0.46, 0.44], [0, 0.23, 0], { s: 0, face: true })
    .box([0.05, 0.1, 0.09], [0.265, 0.24, 0.02], { s: 3 })
    .box([0.05, 0.1, 0.09], [-0.265, 0.24, 0.02], { s: 3 });

  // the back and the short sides every style has
  b.box([0.54, 0.07, 0.49], [0, 0.465, -0.005], hair)
    .box([0.54, 0.3, 0.06], [0, 0.31, -0.245], hair)
    .box([0.05, 0.14, 0.42], [0.265, 0.4, -0.02], hair)
    .box([0.05, 0.14, 0.42], [-0.265, 0.4, -0.02], hair);

  switch (look.hairStyle) {
    case 'short':
      b.box([0.44, 0.04, 0.38], [0, 0.515, -0.01], hair)
        .box([0.52, 0.05, 0.05], [0, 0.445, 0.235], hair)
        .box([0.1, 0.025, 0.04], [0.1, 0.42, 0.245], hShade);
      break;
    case 'curly': {
      // round curls all over the top and down the back, turned so the crown reads as bumps from above
      const bumps: [number, number, number, number][] = [
        [-0.17, 0.52, 0.15, 1],
        [0, 0.535, 0.16, 7],
        [0.17, 0.52, 0.15, 1],
        [-0.18, 0.53, -0.02, 7],
        [0, 0.55, -0.01, 1],
        [0.18, 0.53, -0.02, 2],
        [-0.16, 0.51, -0.18, 1],
        [0.02, 0.52, -0.19, 2],
        [0.17, 0.51, -0.18, 1],
      ];
      for (const [x, y, z, s] of bumps) b.box([0.16, 0.1, 0.16], [x, y, z], { s }, [0, Math.PI / 4, 0]);
      for (const x of [-0.18, 0, 0.18]) b.box([0.15, 0.14, 0.1], [x, 0.24, -0.25], x === 0 ? hShade : hair, [0, 0, Math.PI / 4]);
      for (const x of [-0.17, 0, 0.17]) b.box([0.14, 0.07, 0.06], [x, 0.44, 0.235], x === 0 ? hLight : hair);
      break;
    }
    case 'bob':
      // a straight fringe, and the hair falling to the jaw all round
      b.box([0.46, 0.05, 0.4], [0, 0.515, -0.01], hair)
        .box([0.54, 0.08, 0.06], [0, 0.43, 0.235], hair)
        .box([0.07, 0.36, 0.44], [0.275, 0.28, -0.01], hair)
        .box([0.07, 0.36, 0.44], [-0.275, 0.28, -0.01], hair)
        .box([0.58, 0.42, 0.07], [0, 0.27, -0.25], hair)
        // the ends curl out a little at the jaw, beside and behind the face, never across it
        .box([0.09, 0.045, 0.44], [0.285, 0.085, -0.02], hShade)
        .box([0.09, 0.045, 0.44], [-0.285, 0.085, -0.02], hShade)
        .box([0.62, 0.045, 0.09], [0, 0.085, -0.25], hShade);
      break;
    case 'bun':
    case 'pony': {
      // combed back from a middle parting
      b.box([0.42, 0.035, 0.36], [0, 0.51, -0.02], hair)
        .box([0.22, 0.06, 0.05], [0.14, 0.44, 0.235], hair)
        .box([0.22, 0.06, 0.05], [-0.14, 0.44, 0.235], hair)
        .box([0.02, 0.008, 0.3], [0, 0.531, 0.04], hShade);
      if (look.hairStyle === 'bun') {
        // a round bun high on the crown, a little tie round its foot
        b.box([0.24, 0.13, 0.24], [0, 0.585, -0.08], hair, [0, Math.PI / 4, 0])
          .box([0.18, 0.06, 0.18], [0, 0.65, -0.08], hLight, [0, Math.PI / 4, 0])
          .box([0.25, 0.03, 0.25], [0, 0.53, -0.08], hat, [0, Math.PI / 4, 0]);
      } else {
        // a high tie on the crown, the tail rising out of it and falling down the back: seen over the head from the front
        b.box([0.15, 0.06, 0.15], [0, 0.56, -0.17], hat, [0, Math.PI / 4, 0])
          .beam([0, 0.56, -0.17], [0, 0.66, -0.3], 0.15, hair, 0.13)
          .beam([0, 0.66, -0.3], [0, 0.42, -0.38], 0.14, hair, 0.12)
          .beam([0, 0.43, -0.38], [0, 0.2, -0.36], 0.11, hShade, 0.1);
      }
      break;
    }
    case 'cap':
      // a peaked cap over a short fringe: a rounded crown, a button, the peak in front
      b.box([0.54, 0.05, 0.05], [0, 0.44, 0.235], hair)
        .box([0.56, 0.1, 0.51], [0, 0.5, -0.005], hat)
        .box([0.46, 0.06, 0.42], [0, 0.575, -0.01], hat)
        .box([0.08, 0.035, 0.08], [0, 0.615, -0.01], trim)
        .box([0.44, 0.03, 0.16], [0, 0.46, 0.3], trim);
      break;
  }

  if (look.hat === 'straw') {
    // a wide flat brim, a low crown with its band
    b.box([0.76, 0.03, 0.62], [0, 0.5, 0], hat)
      .box([0.5, 0.13, 0.46], [0, 0.575, -0.005], hat)
      .box([0.51, 0.04, 0.47], [0, 0.535, -0.005], trim)
      .box([0.42, 0.03, 0.38], [0, 0.65, -0.005], hat);
  } else if (look.hat === 'cook') {
    // the cook's hat: a straight band, then a tall puff that swells wider than the band
    b.box([0.5, 0.13, 0.45], [0, 0.53, -0.005], hat)
      .box([0.51, 0.025, 0.46], [0, 0.585, -0.005], trim)
      .box([0.58, 0.18, 0.52], [0, 0.68, -0.01], hat)
      .box([0.5, 0.06, 0.44], [0, 0.79, -0.01], hat)
      .box([0.3, 0.04, 0.26], [0, 0.825, -0.01], hat);
  } else if (look.hat === 'kerchief') {
    // a low cloth cap over the crown, a hem across the forehead, a knot at the back with two short tails
    b.box([0.57, 0.1, 0.52], [0, 0.5, -0.01], hat)
      .box([0.5, 0.07, 0.46], [0, 0.58, -0.015], hat)
      .box([0.36, 0.04, 0.32], [0, 0.63, -0.02], hat)
      .box([0.58, 0.04, 0.53], [0, 0.455, -0.01], trim)
      // coral dots on top, so from above it is never the cook's hat
      .box([0.07, 0.02, 0.07], [-0.12, 0.655, 0.06], trim)
      .box([0.07, 0.02, 0.07], [0.11, 0.655, -0.07], trim)
      .box([0.07, 0.02, 0.07], [0.12, 0.62, 0.17], trim)
      .box([0.07, 0.02, 0.07], [-0.21, 0.62, -0.1], trim)
      .box([0.15, 0.11, 0.09], [0, 0.47, -0.29], hat)
      .beam([0.03, 0.44, -0.3], [0.09, 0.3, -0.33], 0.075, hat, 0.04)
      .beam([-0.03, 0.44, -0.3], [-0.09, 0.3, -0.33], 0.075, hat, 0.04);
  } else if (look.hat === 'visor') {
    // a band round the head and a peak tipped a little down over the eyes
    // (a short peak tipped up: from the steep camera a longer one would hide the eyes)
    b.box([0.565, 0.075, 0.515], [0, 0.47, -0.005], hat).box([0.46, 0.03, 0.11], [0, 0.49, 0.29], trim, [-0.3, 0, 0]);
  } else if (look.hat === 'helmet') {
    // a round toy helmet in steps, a coral crest from front to back, a little coral badge in front
    b.box([0.58, 0.07, 0.53], [0, 0.46, -0.005], hat)
      .box([0.56, 0.12, 0.51], [0, 0.55, -0.005], hat)
      .box([0.46, 0.08, 0.42], [0, 0.645, -0.005], hat)
      .box([0.3, 0.05, 0.28], [0, 0.705, -0.005], hat)
      .box([0.08, 0.1, 0.44], [0, 0.765, -0.03], trim)
      .box([0.08, 0.06, 0.08], [0, 0.73, 0.2], trim)
      .box([0.1, 0.1, 0.03], [0, 0.55, 0.26], trim, [0, 0, Math.PI / 4]);
  }

  if (look.glasses) {
    // round-ish frames round the eyes, a bridge and the arms back to the ears
    for (const side of [1, -1]) {
      b.box([0.19, 0.03, 0.03], [side * 0.125, 0.352, 0.235], frame)
        .box([0.19, 0.024, 0.03], [side * 0.125, 0.222, 0.235], frame)
        .box([0.026, 0.13, 0.03], [side * 0.03, 0.287, 0.235], frame)
        .box([0.026, 0.13, 0.03], [side * 0.22, 0.287, 0.235], frame)
        .box([0.02, 0.026, 0.22], [side * 0.255, 0.33, 0.12], frame);
    }
    b.box([0.06, 0.024, 0.03], [0, 0.31, 0.235], frame);
  }
  if (look.moustache) {
    // a round toy moustache standing just off the face, so it shows from above
    b.box([0.22, 0.05, 0.04], [0, 0.155, 0.235], hair).box([0.07, 0.04, 0.04], [0.12, 0.14, 0.232], hair).box([0.07, 0.04, 0.04], [-0.12, 0.14, 0.232], hair);
  }
  b.done();
}
