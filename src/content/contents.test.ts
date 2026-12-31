import { describe, expect, it, vi } from 'vitest';
import * as updates from './whatsNew';
import { freshSave } from '../systems/save';
import { contentsOf, plural, wayFrom, type Places, type Row, type Section } from './contents';
import { BUILDINGS, KIT_ORDER } from './buildings';
import { freshTown } from './city';
import { TALES } from './tales';

const PLACES: Places = {
  home: [0, 0],
  villages: [
    { race: 'elves', x: 100, z: -100 },
    { race: 'gnomes', x: -150, z: 120 },
  ],
  castles: [{ race: 'elves', x: 260, z: -250 }],
  boss: null,
};

const row = (s: Section[], key: string): Row => {
  for (const sec of s) for (const r of sec.rows) if (r.key === key) return r;
  throw new Error(`no row ${key}`);
};

describe('contents: everything in the game, for the parents', () => {
  it('explains the fire-wind prerequisite and constant presence, ignoring the obsolete walking countdown',()=> {
    // Exercise the wind release explicitly even after it leaves the two latest updates.
    const releases = vi.spyOn(updates, 'latestReleases').mockReturnValue([updates.RELEASES.find((r) => r.id === 7)!]);
    const save=freshSave();
    try {
    expect(row(contentsOf(save,PLACES),'new-tornado_roam').status).toContain('спочатку заверши казку про рибку');
    save.tales.done.push('fish');save.wind.fireIn=12.5;
    expect(row(contentsOf(save,PLACES),'new-tornado_roam').status).toContain('постійно гуляє');
    expect(row(contentsOf(save,PLACES),'new-tornado_roam').status).not.toContain('13 с');
    } finally { releases.mockRestore(); }
  });
  it('Ukrainian plurals after a number', () => {
    const w = ['рибку', 'рибки', 'рибок'] as const;
    expect([1, 2, 5, 11, 21, 24, 112].map((n) => plural(n, w))).toEqual(['рибку', 'рибки', 'рибок', 'рибок', 'рибку', 'рибки', 'рибок']);
  });

  it('the way from home: the side of the world and the distance', () => {
    expect(wayFrom([0, 0], 100, -100)).toBe('на північному сході, ~140 блоків від дому');
    expect(wayFrom([10, 10], 10, 200)).toBe('на півдні, ~190 блоків від дому');
  });

  it('a fresh story: the tent is there, the portal is next, the villages are still to find', () => {
    const s = contentsOf(freshSave(), PLACES);
    expect(s.map((x) => x.id).slice(0, 2)).toEqual(['new', 'next']);
    expect(row(s, 'b-tent').state).toBe('have');
    expect(row(s, 'b-lantern').state).toBe('have');
    expect(row(s, 'reward-portal').state).toBe('now');
    expect(row(s, 'reward-portal').status).toMatch(/^Наступна нагорода: переможи 5 монстрів \(0 з 5\)/);
    expect(row(s, 'b-windmill').state).toBe('later');
    expect(row(s, 'b-garland').status).toMatch(/приз ельфів/);
    expect(row(s, 'b-treehouse').status).toMatch(/Замок на дереві/);
    const elves = row(s, 'v-elves');
    expect(elves.state).toBe('later');
    expect(elves.status).toBe('Як знайти: на північному сході, ~140 блоків від дому');
    expect(elves.about).toMatch(/Дарують: «Гірлянда»/);
    expect(row(s, 'c-elves').status).toMatch(/ще далі за селом ельфів/);
    expect(row(s, 'm-zombie').state).toBe('later');
    // what she brings from a trip says so
    expect(row(s, 'b-bikegen').status).toBe('Як отримати: бабуся привезе з подорожі');
    // what is waiting: the box's next reward first, each row jumping to its own part
    expect(s[1].rows[0].jump).toBe('kit');
    expect(s[1].rows.map((r) => r.jump)).toContain('villages');
  });

  it('the box moves on: the windmill had, the lamps next', () => {
    const save = freshSave();
    save.progress = { level: 2, kind: 'places', start: 0, got: ['portal', 'doghouse', 'windmill'] };
    save.kit.windmill = 1;
    save.kit.pole = 4;
    save.explored = save.explored.slice(0, 0).concat(['1,1', '2,2', '3,3']);
    const s = contentsOf(save, PLACES);
    expect(row(s, 'b-windmill').status).toBe('Є ×1');
    expect(row(s, 'reward-portal').state).toBe('have');
    expect(row(s, 'reward-lamps').state).toBe('now');
    expect(row(s, 'reward-lamps').status).toMatch(/відкрий на карті 8 нових місць \(3 з 8\)/);
  });

  it('a tale under way, one done (its retelling), one waiting for a building', () => {
    const save = freshSave();
    save.tales = { ...save.tales, cur: 'treasure', step: 1, got: 0, done: ['fish'], after: 0 };
    const s = contentsOf(save, PLACES);
    expect(row(s, 't-fish').state).toBe('have');
    expect(row(s, 't-treasure').status).toBe('Зараз: крок 2 з 2 — знайди скриню');
    expect(row(s, 't-light').status).toMatch(/^Чекає: потрібна будівля «Вітряк» або/);
    expect(row(s, 't-treasure').line).toBe('tale_treasure_open');
  });

  it('shows replay progress while the original story waits, keeping the completed page', () => {
    const save = freshSave();
    save.tales = { ...save.tales, cur: 'fish', step: 2, done: ['fish'], replay: { cur: 'treasure', step: 1, got: 0, after: 3 } };
    const s = contentsOf(save, PLACES);
    expect(row(s, 't-fish').state).toBe('now');
    expect(row(s, 't-fish').status).toMatch(/^Повтор: крок 3 з 4/);
    expect(row(s, 't-fish').line).toBe('tale_fish_retell');
    expect(row(s, 't-treasure').status).toBe('Чекає завершення повтору: крок 2 з 2');
  });

  it('every giant is always listed, each with its own wins', () => {
    const fresh = contentsOf(freshSave(), { ...PLACES, boss: [100, 100] });
    expect(row(fresh, 'boss-eater').state).toBe('now');
    expect(row(fresh, 'boss-eater').status).toBe('Де: на південному сході, ~140 блоків від дому');
    expect(row(fresh, 'boss-nessie').state).toBe('later');
    expect(row(fresh, 'boss-nessie').status).toBe('Як: приходить після Веріті');
    expect(row(fresh, 'boss-verity').state).toBe('later');
    expect(row(fresh, 'boss-verity').status).toBe('Як: приходить після Пожирача або Шелохмаського чудовиська');
    expect(row(fresh, 'next-boss-eater').jump).toBe('world');

    // the land-eater beaten once, then the lake monster came
    const save = freshSave();
    save.boss = { ...save.boss, kind: 'nessie', levels: { eater: 1, nessie: 2, verity: 1 }, defeatedDay: null };
    const s = contentsOf(save, PLACES);
    expect(row(s, 'boss-eater').state).toBe('have');
    expect(row(s, 'boss-eater').status).toBe('Переможено: 1. Як: приходить після Веріті');
    expect(row(s, 'boss-nessie').state).toBe('now');
    expect(row(s, 'boss-nessie').line).toBe('guide_nessie');
  });

  it('every building, tale and thing has its parents’ line', () => {
    for (const id of KIT_ORDER) expect(BUILDINGS[id].about.length).toBeGreaterThan(10);
    for (const t of TALES) expect(t.name.length).toBeGreaterThan(3);
    for (const sec of contentsOf(freshSave(), PLACES)) for (const r of sec.rows) expect(r.about, r.key).not.toMatch(/undefined|TODO/);
  });

  it('names who made the voices, last, in every save (the studio recordings require it)', () => {
    const s = contentsOf(freshSave(), PLACES);
    const voices = s[s.length - 1];
    expect(voices.id).toBe('voices');
    expect(voices.rows.map((r) => r.about).join(' ')).toMatch(/opentts-tetiana/);
  });
});

describe('contents: what is new', () => {
  it('lists the latest updates newest first; a new game has seen them all', () => {
    const s = contentsOf(freshSave(), PLACES)[0];
    expect(s.id).toBe('new');
    expect(s.rows[0].key).toBe('new-verity');
    expect(s.rows.at(-1)!.key).toBe('new-city5');
    expect(s.rows.every((r) => r.state === 'have' && r.line && r.status.startsWith('Оновлення'))).toBe(true);
  });
  it('an old save: what it has not seen yet is under way', () => {
    const s = contentsOf({ ...freshSave(), whatsNew: 3 }, PLACES)[0];
    expect(row([s], 'new-city5').state).toBe('now');
    expect(row([s], 'new-city5').status).toMatch(/^Оновлення 13 · ще не дивилися/);
    expect(row([s], 'new-verity').state).toBe('now');
  });
});

describe('contents: the book of recipes', () => {
  it('lists every dish once, and never among the things', () => {
    const list = contentsOf(freshSave(), PLACES);
    const recipes = list.find((s) => s.id === 'recipes')!;
    expect(recipes.rows.length).toBe(17);
    expect(recipes.rows.every((r) => r.state === 'later' && r.line)).toBe(true);
    expect(list.find((s) => s.id === 'items')!.rows.some((r) => r.key === 'i-borscht')).toBe(false);
  });
  it('a dish cooked is had, with what is left in the box', () => {
    const save = { ...freshSave(), recipes: ['borscht'], inv: { borscht: 3 } };
    const dish = row(contentsOf(save, PLACES), 'r-borscht');
    expect(dish.state).toBe('have');
    expect(dish.status).toContain('3');
  });

  it('the towns: one row a hall, from the first set to a town at the top level', () => {
    const save = freshSave();
    expect(row(contentsOf(save, PLACES), 'town-0').state).toBe('later');
    expect(row(contentsOf(save, PLACES), 'town-1').status).toBe('Як отримати: друга ратуша приходить, коли одне з міст стає рівня 2');
    // the first hall is in the box, not put up yet
    save.city.unlocked = true;
    save.city.halls = 1;
    expect(row(contentsOf(save, PLACES), 'town-0')).toMatchObject({ state: 'now', status: 'Ратуша вже у скриньці: постав її, де хочеш' });
    // put up and grown to the top: the second hall waits in the box, the third town is ahead
    save.city.towns = [{ ...freshTown(1), hall: 'city-1', level: 4, joy: 3, residents: [] }];
    save.city.halls = 2;
    const s = contentsOf(save, PLACES);
    expect(row(s, 'town-0')).toMatchObject({ state: 'have', status: 'Рівень 4 з 4 · мешканців 0 з 20 · радість 3 з 8 · повне кільце — свято міста' });
    expect(row(s, 'town-0').about).toContain('їжа, вода, світло і розваги');
    expect(row(s, 'town-1').state).toBe('now');
    expect(row(s, 'town-2').state).toBe('later');
    // the hall packed away: the town sleeps
    save.city.packed = ['city-1'];
    expect(row(contentsOf(save, PLACES), 'town-0').status).toContain('місто спить');
  });
});
