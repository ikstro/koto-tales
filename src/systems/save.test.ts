import { describe, expect, it } from 'vitest';
import { TERRAIN_VERSION } from '../contracts';
import { freshBabusia } from '../content/babusia';
import { freshHome } from '../content/home';
import { freshKitchen } from '../content/recipes';
import { freshNews } from '../content/news';
import { LATEST_RELEASE } from '../content/whatsNew';
import { freshChess } from '../content/chess';
import { SAVE_VERSION, freshSave, migrate, reconcileTerrain, restartSave } from './save';

describe('save', () => {
  it('adds replay to v29 while preserving an active tale, town and possessions', () => {
    const old = { ...freshSave(), v: 29, coins: 71, inv: { apple: 4 }, tales: { cur: 'yarn', step: 0, got: 3, done: ['fish', 'dog'], after: 4 } };
    const s = migrate(JSON.parse(JSON.stringify(old)));
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.tales).toEqual({ ...old.tales, replay: null });
    expect(s.city).toEqual(old.city);
    expect(s.coins).toBe(71);
    expect(s.inv).toEqual(old.inv);
    s.tales.replay = { cur: 'yarn', step: 0, got: 3, after: 4 };
    s.tales.cur = 'fish';
    s.tales.step = 1;
    expect(migrate(JSON.parse(JSON.stringify(s))).tales).toEqual(s.tales);
  });
  it('adds the daily wind-gift guard to v23 without losing inventory or progress', () => {
    const s=migrate({ ...freshSave(), v:23, wind:undefined, coins:42, inv:{apple:3}, tales:{...freshSave().tales,done:['fish','dog']} });
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.wind).toMatchObject({giftDay:-1,fuel:300});
    expect(s.wind.fireIn).toBeNull(); // Legacy walking delay; the live wind no longer waits for it.
    expect(s.coins).toBe(42);
    expect(s.inv.apple).toBe(3);
    expect(s.tales.done).toEqual(['fish','dog']);
    expect(migrate({...s,wind:{giftDay:7}}).wind.giftDay).toBe(7);
    expect(migrate({...s,wind:{giftDay:'bad'}}).wind.giftDay).toBe(-1);
  });
  it('adds fuel to v24 without resetting the gift, and preserves spent fuel across reloads',()=> {
    expect(migrate({...freshSave(),v:24,wind:{giftDay:4}}).wind).toMatchObject({giftDay:4,fuel:300});
    const save={...freshSave(),wind:{giftDay:4,fuel:82.75,fireIn:29.25}};
    expect(migrate(JSON.parse(JSON.stringify(save))).wind).toEqual(save.wind);
    for(const [fuel,want] of [[-1,0],[999,300],[NaN,300],[Infinity,300]] as const)
      expect(migrate({...save,wind:{giftDay:4,fuel}}).wind.fuel).toBe(want);
  });
  it('migrates v25 without changing progress, fuel or gifts, then keeps the encounter countdown',()=> {
    const old={...freshSave(),v:25,wind:{giftDay:4,fuel:82.75},coins:19};
    old.tales.done=['fish','dog'];
    const current=migrate(old);expect(current.v).toBe(SAVE_VERSION);
    expect(current.wind).toMatchObject({giftDay:4,fuel:82.75});
    expect(current.coins).toBe(19);expect(current.tales.done).toEqual(['fish','dog']);
    current.wind.fireIn=12.5;
    expect(migrate(JSON.parse(JSON.stringify(current))).wind.fireIn).toBe(12.5);
    expect(migrate({...current,wind:{...current.wind,fireIn:NaN}}).wind.fireIn).toBeNull();
    expect(migrate({...current,wind:{...current.wind,fireIn:999}}).wind.fireIn).toBe(160);
  });
  it('removes the obsolete meeting place from v27 while keeping actual game progress',()=> {
    const old={...freshSave(),v:27,wind:{giftDay:4,fuel:82.75,fireIn:12.5,meeting:[52.5,-18.25]},coins:19};
    old.tales.done=['fish','dog'];const migrated=migrate(old);
    expect(migrated.wind).toEqual({giftDay:4,fuel:82.75,fireIn:12.5});
    expect(migrated.coins).toBe(19);expect(migrated.tales.done).toEqual(['fish','dog']);
  });
  it('migrates a v1 save without losing progress', () => {
    const v1 = { v: 1, seed: 1, hero: 'pupsia', coins: 42, inv: { apple: 3 }, found: ['apple'], picked: ['0,0,1'], coinMilestones: [10], said: ['tip_move'], edits: { '1,2,3': 14 } };
    const s = migrate(v1);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.coins).toBe(42);
    expect(s.hero).toBe('pupsia');
    expect(s.inv.apple).toBe(3);
    expect(s.edits['1,2,3']).toBe(14);
    expect(s.said).toContain('coins_10');
    expect(s.picked).toEqual([]);
  });

  it('migrates v2 → v3: normal difficulty, album monsters counted once, sound on', () => {
    const v2 = { ...freshSave(), v: 2, found: ['apple', 'm:zombie', 'm:spider'] } as Record<string, unknown>;
    delete v2.difficulty;
    delete v2.defeated;
    delete v2.soundOn;
    const s = migrate(v2);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.difficulty).toBe('normal');
    expect(s.defeated).toEqual({ zombie: 1, spider: 1 });
    expect(s.soundOn).toBe(true);
  });

  it('migrates v3 → v4: the 5×5 chunks around the house are explored', () => {
    const v3 = { ...freshSave(), v: 3, house: [40, 12, -20] } as Record<string, unknown>;
    delete v3.explored;
    const s = migrate(v3);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.explored).toHaveLength(25);
    // house corner + 4 → block (44, -16) → chunk (2, -1)
    expect(s.explored).toContain('2,-1');
    expect(s.explored).toContain('0,-3');
    expect(s.explored).toContain('4,1');
    expect(s.explored).not.toContain('5,1');
  });

  it('migrates v4 → v5: day 0 and a level-1 boss not placed yet, nothing else lost', () => {
    const v4 = { ...freshSave(), v: 4, coins: 77, explored: ['0,0'], edits: { '1,2,3': 24 } } as Record<string, unknown>;
    delete v4.day;
    delete v4.boss;
    const s = migrate(v4);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.day).toBe(0);
    expect(s.boss).toEqual(freshSave().boss);
    expect(s.coins).toBe(77);
    expect(s.explored).toEqual(['0,0']);
    expect(s.edits['1,2,3']).toBe(24);
  });

  it('migrates v5 → v6: a full kit, the first task counted from now, the bricks kept in the world', () => {
    const v5 = { ...freshSave(), v: 5, coins: 120, buildBlock: 18, edits: { '1,2,3': 18 } } as Record<string, unknown>;
    for (const k of ['kit', 'placed', 'progress', 'portal', 'stats']) delete v5[k];
    const s = migrate(v5);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.kit).toMatchObject({ tent: 1, boombox: 1 });
    expect(s.placed).toEqual([]);
    expect(s.progress).toEqual({ level: 0, kind: 'monsters', start: null, got: [] });
    expect(s.portal).toBeNull();
    expect(s.stats).toEqual({ coins: 120, slept: 0, danced: 0 });
    expect('buildBlock' in s).toBe(false);
    expect(s.edits['1,2,3']).toBe(18);
  });

  it('migrates v6 → v7: no lighthouse lit yet, everything else kept', () => {
    const v6 = { ...freshSave(), v: 6, coins: 9, placed: [{ id: 'tent', x: 1, y: 12, z: 2, rot: 0 }] } as Record<string, unknown>;
    delete v6.lit;
    const s = migrate(v6);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.lit).toEqual([]);
    expect(s.placed).toEqual([{ id: 'tent', x: 1, y: 12, z: 2, rot: 0 }]);
    expect(s.coins).toBe(9);
  });

  it('migrates v7 → v8: dancing counted from now, the first song', () => {
    const v7 = { ...freshSave(), v: 7, stats: { coins: 40, slept: 2 } } as Record<string, unknown>;
    delete v7.song;
    const s = migrate(v7);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.stats).toEqual({ coins: 40, slept: 2, danced: 0 });
    expect(s.song).toBe(0);
  });

  it('migrates v8 → v9: no village met yet', () => {
    const v8 = { ...freshSave(), v: 8 } as Record<string, unknown>;
    delete v8.villages;
    const s = migrate(v8);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.villages).toEqual({});
  });

  it('migrates v9 → v10: no castle met yet', () => {
    const v9 = { ...freshSave(), v: 9 } as Record<string, unknown>;
    delete v9.castles;
    const s = migrate(v9);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.castles).toEqual({});
  });

  it('migrates v10 → v11: nothing upgraded yet', () => {
    const v10 = { ...freshSave(), v: 10 } as Record<string, unknown>;
    delete v10.upgrades;
    const s = migrate(v10);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.upgrades).toEqual({});
  });

  it('migrates v11 → v12: a story under way skips the prologue, no tale yet', () => {
    const v11 = { ...freshSave(), v: 11 } as Record<string, unknown>;
    delete v11.tales;
    const s = migrate(v11);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.tales).toEqual({ cur: null, step: 0, got: 0, done: ['fish'], after: 0, replay: null });
    expect(freshSave().tales.done).toEqual([]);
  });

  it('migrates v12 → v13: no artifact found, no companion met, everything else kept', () => {
    const v12 = { ...freshSave(), v: 12, coins: 42, found: ['apple', 't:fish'], inv: { apple: 3 } } as Record<string, unknown>;
    delete v12.artifacts;
    delete v12.companions;
    const s = migrate(v12);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.artifacts).toEqual([]);
    expect(s.companions).toEqual([]);
    expect(s.coins).toBe(42);
    expect(s.found).toEqual(['apple', 't:fish']);
    expect(s.inv).toEqual({ apple: 3 });
  });

  it('migrates v13 → v14: a house already built is the first one (rebuilt on load), no house stays unbuilt', () => {
    const built = { ...freshSave(), v: 13, house: [-4, 30, -3], placed: [{ id: 'tent', x: 2, y: 31, z: 2, rot: 0 }] } as Record<string, unknown>;
    delete built.houseV;
    const s = migrate(built);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.houseV).toBe(1);
    expect(s.house).toEqual([-4, 30, -3]);
    expect(s.placed).toHaveLength(1);
    const none = { ...freshSave(), v: 13 } as Record<string, unknown>;
    delete none.houseV;
    expect(migrate(none).houseV).toBe(0);
  });

  it('migrates v14 → v15: the Eater stays up, each giant its own level, its lanterns become baits', () => {
    const boss = { level: 3, site: [150, -20] as [number, number], hp: 12, lanterns: ['1,2,3', '4,5,6'], defeatedDay: 5, eatenAt: [150, -20] as [number, number], bites: 7 };
    const s = migrate({ ...freshSave(), v: 14, day: 7, boss } as unknown as Record<string, unknown>);
    expect(s.day).toBe(7);
    expect(s.boss).toEqual({
      kind: 'eater',
      levels: { eater: 3, nessie: 1, verity: 1 },
      site: [150, -20],
      hp: 12,
      baits: ['1,2,3', '4,5,6'],
      defeatedDay: 5,
      eatenAt: [150, -20],
      bites: 7,
    });
    expect('level' in s.boss).toBe(false);
    expect('lanterns' in s.boss).toBe(false);
  });

  it('migrates v15 → v16: Бабуся has not come yet, everything else kept', () => {
    const v15 = { ...freshSave(), v: 15, coins: 42, day: 9 } as Record<string, unknown>;
    delete v15.babusia;
    const s = migrate(v15);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.babusia).toEqual(freshBabusia());
    expect(s.babusia.at).toBeNull();
    expect(s.coins).toBe(42);
    expect(s.day).toBe(9);
  });

  it('migrates v18 → v19: a move under way lands on the save day with nobody aboard', () => {
    const at: [number, number, number] = [10, 12, 20];
    const v18 = { ...freshSave(), v: 18, day: 7, babusia: { ...freshBabusia(), at, moving: { from: at, to: [200, 9, 40], host: 'olia' } } } as unknown as Record<string, unknown>;
    const s = migrate(v18);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.babusia.moving).toEqual({ from: at, to: [200, 9, 40], host: 'olia', day: 7, aboard: false });
    expect(s.babusia.at).toEqual(at);
    const still = migrate({ ...freshSave(), v: 18, day: 7, babusia: { ...freshBabusia(), moving: null } } as unknown as Record<string, unknown>);
    expect(still.v).toBe(SAVE_VERSION);
    expect(still.babusia.moving).toBeNull();
  });

  it('migrates v19 → v20: home life starts fresh and every kit gets a garden bed', () => {
    const v19 = { ...freshSave(), v: 19, coins: 30, kit: { tent: 2 } } as unknown as Record<string, unknown>;
    delete v19.home;
    const s = migrate(v19);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.home).toEqual(freshHome());
    expect(s.kit.garden).toBe(1);
    expect(s.kit.tent).toBe(2);
    expect(s.coins).toBe(30);
  });

  it('migrates v20 → v21: the pantry kitchen and the TV news start fresh, pages kept', () => {
    const v20 = { ...freshSave(), v: 20, recipes: ['borscht'], coins: 12 } as unknown as Record<string, unknown>;
    delete v20.kitchen;
    delete v20.news;
    const s = migrate(v20);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.kitchen).toEqual(freshKitchen());
    expect(s.news).toEqual(freshNews());
    expect(s.recipes).toEqual(['borscht']);
    expect(s.coins).toBe(12);
  });

  it('migrates v21 → v22: an older save has seen no «Що нового» yet; a new game has seen them all', () => {
    const s = migrate({ ...freshSave(), v: 21 } as unknown as Record<string, unknown>);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.whatsNew).toBe(0);
    expect(freshSave().whatsNew).toBe(LATEST_RELEASE);
  });

  it('migrates v22 → v23: the chess kingdom starts unmet', () => {
    const s = migrate({ ...freshSave(), v: 22, chess: undefined } as unknown as Record<string, unknown>);
    expect(s.v).toBe(SAVE_VERSION);
    expect(s.chess).toEqual(freshChess());
    expect(migrate({ ...freshSave(), chess: { met: true } } as unknown as Record<string, unknown>).chess).toEqual({ ...freshChess(), met: true });
  });

  it('fills in kitchen and news fields a save of the same version lacks', () => {
    const s = migrate({ ...freshSave(), kitchen: { own: ['x'] }, news: {} } as unknown as Record<string, unknown>);
    expect(s.kitchen).toEqual({ ...freshKitchen(), own: ['x'] });
    expect(s.news).toEqual(freshNews());
  });

  it('fills in home fields an older save of the same version lacks', () => {
    const s = migrate({ ...freshSave(), home: { pets: { fedDay: 4 } } } as unknown as Record<string, unknown>);
    expect(s.home.pets.fedDay).toBe(4);
    expect(s.home.pets.fishDay).toBe(freshHome().pets.fishDay);
    expect(s.home.garden).toEqual(freshHome().garden);
    expect(s.home.post).toEqual(freshHome().post);
  });

  it('keeps the boss as it was left (health, baits, beaten day)', () => {
    const boss = { kind: 'nessie', levels: { eater: 2, nessie: 3 }, site: [150, -20] as [number, number], hp: 12, baits: ['1,2,3'], defeatedDay: null, eatenAt: null, bites: 0 };
    const s = migrate({ ...freshSave(), day: 7, boss } as unknown as Record<string, unknown>);
    expect(s.day).toBe(7);
    expect(s.boss).toEqual(boss);
  });

  it('migrates v32 → v33: the giant that is up stays up, Веріті has not come yet', () => {
    const boss = { kind: 'nessie', levels: { eater: 2, nessie: 3 }, site: [150, -20] as [number, number], hp: 12, baits: ['1,2,3'], defeatedDay: null, eatenAt: null, bites: 0 };
    const s = migrate({ ...freshSave(), v: 32, boss } as unknown as Record<string, unknown>);
    expect(s.boss).toEqual({ ...boss, levels: { eater: 2, nessie: 3, verity: 1 } });
  });

  it('starting over keeps only sound and difficulty', () => {
    const old = { ...freshSave(), coins: 120, difficulty: 'hard' as const, soundOn: false, found: ['c:elves'], kit: { ...freshSave().kit, tent: 3 } };
    old.progress.level = 9;
    const s = restartSave(old);
    expect(s).toEqual({ ...freshSave(), difficulty: 'hard', soundOn: false });
    expect(s.seed).toBe(old.seed);
  });

  it('a fresh save is already current', () => {
    expect(migrate(freshSave() as unknown as Record<string, unknown>)).toEqual(freshSave());
  });

  it('keeps built blocks and drops dug holes when terrain changes', () => {
    const s = { ...freshSave(), terrainV: TERRAIN_VERSION - 1, edits: { a: 14, b: 0, c: 3 } };
    const r = reconcileTerrain(s, (id) => id >= 9);
    expect(r.edits).toEqual({ a: 14 });
    expect(r.terrainV).toBe(TERRAIN_VERSION);
  });
});
