import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ModelRef } from '../contracts';
import { ARTIFACT_BUILDERS } from '../assets/artifacts';
import { BUILDING_MODELS } from '../assets/buildings';
import { ITEM_IDS } from '../assets/items';
import { SPRITES } from '../ui/hudSprites';
import { CITY_KINDS, CITY_LINES } from './city';
import { ARTIFACTS } from './artifacts';
import { BUILDINGS, KIT_ORDER } from './buildings';
import { CASTLE_CARDS } from './castles';
import { CHESS_PRIZE, FIGURES, LESSONS, PRAISE, THANKS, lessonAsk, lessonPicture, pieceLine } from './chess';
import { COMPANIONS } from './companions';
import { EFFECTS, type Effect } from './effects';
import { HEROES } from './heroes';
import { ITEMS, ITEM_ORDER } from './items';
import { LINES } from './lines';
import { MONSTERS } from './monsters';
import { PRESENTS } from './babusia';
import { ENDLESS, REWARDS } from './progress';
import { REPLAY_LINES, TALES } from './tales';
import { RACE_CARDS } from './villages';

/**
 * The registry check (CONTENT.md): every card of every kind has all its pieces. A card that is
 * missing something fails with a checklist of exactly what is missing, e.g.
 *   monster siren: face ✗, defeat_siren ✗, mp3 defeat_siren ✗
 * so after `npm run new` this test is the to-do list. Missing mp3s fail only with STRICT_VOICE=1
 * (the deploy); locally they are listed as a warning until the lines are approved and voiced.
 */
const root = fileURLToPath(new URL('../..', import.meta.url));
const strictVoice = process.env.STRICT_VOICE === '1';
const PART_FILES = import.meta.glob<Record<string, unknown>>('../assets/parts/*.ts', { eager: true });
const partFile = (id: string) => PART_FILES[`../assets/parts/${id}.ts`];
/** Model sources: a stub from `npm run new` leaves a `TODO(<id>)` marker until the model is made. */
const ASSET_SOURCES = Object.values(import.meta.glob<string>('../assets/**/*.ts', { query: '?raw', import: 'default', eager: true }));
const modelTodo = (id: string) => ASSET_SOURCES.some((src) => src.includes(`TODO(${id})`));
const hasMp3 = (id: string) => fs.existsSync(path.join(root, 'public/voice', `${id}.mp3`));
const hasPng = (sprite: string) => fs.existsSync(path.join(root, 'public/hud', `${sprite}.png`));

interface Entry {
  name: string;
  missing: string[];
  unvoiced: string[];
}

class Card {
  readonly e: Entry;
  constructor(name: string) {
    this.e = { name, missing: [], unvoiced: [] };
  }
  need(label: string, ok: boolean): this {
    if (!ok) this.e.missing.push(`${label} ✗`);
    return this;
  }
  /** A voice line: in lines.json, not a TODO, and voiced. */
  line(id: string | undefined): this {
    if (!id) return this;
    const l = (LINES as Record<string, { text: string } | undefined>)[id];
    this.need(id, !!l);
    if (l) this.need(`${id} text (TODO)`, !/TODO/.test(l.text));
    if (l && !hasMp3(id)) this.e.unvoiced.push(`mp3 ${id} ✗`);
    return this;
  }
  /** No field of the card still says TODO, and its model is no longer a stub (`npm run new`). */
  done(card: object, id: string): this {
    this.need('TODO in the card', !/TODO/.test(JSON.stringify(card)));
    return this.need(`model still a stub: TODO(${id}) in src/assets`, !modelTodo(id));
  }
  /** A parts model: its file exists and exports `build` (and `face` when the kind has one). */
  parts(ref: ModelRef | undefined, face: boolean): this {
    if (!ref) return this.need('model', false);
    if (ref.kind === 'glb') return this.need(`model ${ref.url}`, fs.existsSync(path.join(root, 'public', ref.url)));
    if (ref.kind !== 'parts') return this;
    const mod = partFile(ref.id);
    this.need(`part file src/assets/parts/${ref.id}.ts`, !!mod);
    if (mod) this.need('build', typeof mod.build === 'function');
    if (mod && face) this.need('face', typeof mod.face === 'object');
    return this;
  }
  sprite(name: string | undefined): this {
    if (!name) return this;
    return this.need(`sprite ${name} (npm run hud -- --only ${name})`, name in SPRITES && hasPng(name));
  }
}

const entries: Entry[] = [];
const card = (name: string) => {
  const c = new Card(name);
  entries.push(c.e);
  return c;
};

for (const id of CITY_LINES) card(`town line ${id}`).line(id);
for (const id of REPLAY_LINES) card(`tale replay line ${id}`).line(id);

// ─── heroes (three, hard-coded for now) ───
for (const h of Object.values(HEROES)) card(`hero ${h.id}`).parts(h.model, false).line(h.lines.go).line(h.lines.hi).line(h.lines.bolt).line(h.lines.yay);

// ─── monsters: card + part file (build, face) + 2 lines ───
// the folk and rulers are in race files; only monsters keep the one-file rule with a face
for (const [key, m] of Object.entries(MONSTERS)) {
  card(`monster ${key}`)
    .need('kind = key', m.kind === key)
    .done(m, key)
    .parts(m.model, true)
    .line(m.spotLine)
    .line(m.defeatLine);
}

// ─── items: card + builder + line + album place ───
const builders = new Set<string>(ITEM_IDS);
for (const [key, it] of Object.entries(ITEMS)) {
  card(`item ${key}`)
    .need('id = key', it.id === key)
    .done(it, key)
    .need('model in ITEM_BUILDERS (src/assets/items.ts)', builders.has(key))
    .need('place in ITEM_ORDER', (it as { album?: false }).album === false || (ITEM_ORDER as string[]).includes(key))
    .need('use: a known effect', validUse((it as { use?: Effect | 'auto' }).use))
    .line(it.line);
}

// ─── artifacts: card + builder + line + a lasting effect + a tale or castle that gives it ───
const givesArtifact = new Set<string>([...TALES.flatMap((t) => (t.artifact ? [t.artifact] : [])), ...Object.values(CASTLE_CARDS).flatMap((c) => (c.artifact ? [c.artifact] : []))]);
for (const [key, a] of Object.entries(ARTIFACTS)) {
  card(`artifact ${key}`)
    .need('id = key', a.id === key)
    .done(a, key)
    .need('model in ARTIFACT_BUILDERS (src/assets/artifacts.ts)', typeof ARTIFACT_BUILDERS[key] === 'function')
    .need('always: an effect that can last (not home)', a.always?.kind in EFFECTS && EFFECTS[a.always.kind].always)
    .need('found at the end of a tale or a castle (TaleCard.artifact / CastleCard.artifact)', givesArtifact.has(key))
    .line(a.line);
}

// ─── companions: card + part file (build, face) + 2 lines + a way to meet it ───
const givesCompanion = new Set<string>([
  ...TALES.flatMap((t) => (t.companion ? [t.companion] : [])),
  ...Object.values(CASTLE_CARDS).flatMap((c) => (c.companion ? [c.companion] : [])),
  ...REWARDS.flatMap((r) => (r.companion ? [r.companion] : [])),
]);
for (const [key, c] of Object.entries(COMPANIONS)) {
  card(`companion ${key}`)
    .need('id = key', c.id === key)
    .done(c, key)
    .parts(c.model, true)
    .need('given by a reward, a tale or a castle', givesCompanion.has(key))
    .line(c.lines.hi)
    .line(c.lines.yay);
}

// ─── references: every artifact / companion a card names exists ───
for (const id of givesArtifact) card(`artifact ref ${id}`).need(`artifact card "${id}" (content/artifacts.ts)`, id in ARTIFACTS);
for (const id of givesCompanion) card(`companion ref ${id}`).need(`companion card "${id}" (content/companions.ts)`, id in COMPANIONS);

// ─── buildings: card + model + sprite + lines + a way to get it ───
const given = new Set<string>([
  ...CITY_KINDS,
  ...REWARDS.flatMap((r) => (r.items ?? []).map(([b]) => b)),
  ...ENDLESS.map((e) => e.building),
  ...Object.values(RACE_CARDS).map((r) => r.prize),
  ...Object.values(CASTLE_CARDS).map((c) => c.prize),
  CHESS_PRIZE,
  ...TALES.flatMap((t) => (t.gifts ?? []).flatMap((g) => ('building' in g ? [g.building] : []))),
  ...PRESENTS.flatMap((g) => ('building' in g ? [g.building] : [])),
]);
for (const [key, b] of Object.entries(BUILDINGS)) {
  card(`building ${key}`)
    .need('id = key', b.id === key)
    .done(b, key)
    .need('model in BUILDING_MODELS (src/assets/buildings.ts)', typeof (BUILDING_MODELS as Record<string, unknown>)[key] === 'function')
    .sprite(b.sprite)
    .need('a way to get it (REWARDS, ENDLESS, a prize, a tale gift, or count > 0 at the start)', b.count !== 0 || given.has(key))
    .line(b.firstLine)
    .line(b.rewardLine);
}

// ─── tales: card + lines + pictures (the steps' rules are in tales.test.ts) ───
for (const t of TALES) {
  const c = card(`tale ${t.id}`).need('TODO in the card', !/TODO/.test(JSON.stringify(t))).sprite(t.sticker);
  for (const l of [t.open, ...t.steps.map((s) => s.ask), t.thanks, t.retell]) c.line(l);
  for (const s of t.steps) c.sprite(s.picture);
}

// ─── rewards, villages and castles: their lines ───
for (const r of REWARDS) card(`reward ${r.id}`).line(r.line);
for (const e of ENDLESS) card(`endless ${e.building}`).line(e.line);
for (const [race, r] of Object.entries(RACE_CARDS)) {
  const c = card(`village ${race}`).sprite(r.sticker);
  for (const l of [r.hello, r.prizeLine, ...Object.values(r.ask ?? {})]) c.line(l);
}
for (const [race, k] of Object.entries(CASTLE_CARDS)) {
  const c = card(`castle ${race}`).sprite(k.sticker).sprite(k.item).sprite(k.mark);
  for (const l of [k.hello, k.thanks, k.open, k.prizeLine, k.seen, k.pointer, ...Object.values(k.ask)]) c.line(l);
}

// ─── the chess kingdom: its sprites and the king's lines ───
{
  const c = card('chess kingdom').sprite('castle-chess').sprite('cmap-chess').sprite('face-chess-king');
  for (const l of LESSONS) c.sprite(lessonPicture(l)).line(lessonAsk(l));
  for (const k of FIGURES) c.sprite(`piece-${k}`).line(pieceLine(k));
  for (const l of ['chess_seen', 'chess_hello', 'chess_alone', 'chess_no', 'chess_hint', 'chess_pawn_take', 'chess_queen', 'chess_open', 'chess_prize', 'chess_daily', 'chess_big_done', 'chess_rumour', 'castle_chest', ...PRAISE, ...THANKS]) c.line(l);
}

function validUse(u: Effect | 'auto' | undefined): boolean {
  return u === undefined || u === 'auto' || (typeof u === 'object' && u.kind in EFFECTS);
}

describe('registry: every card has all its pieces', () => {
  it('the kit order is the cards order', () => {
    expect(KIT_ORDER).toEqual(Object.keys(BUILDINGS));
  });

  for (const e of entries) {
    it(e.name, () => {
      const list = strictVoice ? [...e.missing, ...e.unvoiced] : e.missing;
      expect(list, `${e.name}: ${list.join(', ')}`).toEqual([]);
    });
  }

  it('missing voice (warns; STRICT_VOICE=1 fails above)', () => {
    const unvoiced = entries.filter((e) => e.unvoiced.length);
    // straight to stderr: vitest keeps console output of passing tests quiet
    if (unvoiced.length && !strictVoice) process.stderr.write(`[registry] not voiced yet — npm run voice:\n${unvoiced.map((e) => `  ${e.name}: ${e.unvoiced.join(', ')}`).join('\n')}\n`);
  });
});
