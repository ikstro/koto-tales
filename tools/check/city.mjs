/**
 * The town, played by a script (DESIGN.md «Town»): a hall, a house, a restaurant and a well go up;
 * the road is laid by walking; a townsperson comes by themselves; the basket feeds the cook; a meal
 * leaves coins in the jar; the hall's book sells a house and a carrot; all of it survives a reload;
 * and a town saved by the old rules (v30) comes back as a town by the new ones.
 * Pictures of each stage go to design-lab/city/.   node tools/check/city.mjs
 */
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { findShell } from '../lib/shell.mjs';
import fs from 'node:fs/promises';

await fs.mkdir('design-lab/city', { recursive: true });
await fs.writeFile('design-lab/city/blank.html', '<!doctype html><title>City fixture</title>');
const server = await createServer({ server: { host: '127.0.0.1', port: 5297, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: findShell(), headless: true, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'swiftshader'}`, '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const fail = (m) => {
  throw Error(m);
};
const city = (f, arg) => page.evaluate(f, arg);
const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `design-lab/city/${name}.png` });
/** With CITY_SHADERS=1: how many shader programs are alive at this stage (a rise is a shader built mid-play). */
const mark = async (stage) => {
  if (process.env.CITY_SHADERS) console.log(`shaders at ${stage}: ${await page.evaluate(() => window.__koto.perf.programs)}`);
};
const playing = () => page.waitForFunction(() => window.__koto?.state.playing, {}, { timeout: 120000 });
const building = (id) => city((id) => window.__koto.city.buildings.find((b) => b.id === id), id);
const put = async (id) => {
  await city((id) => window.__kotoKit.pick(id), id);
  await wait(300);
  await city(() => window.__kotoKit.place());
  await wait(900);
  if (!(await building(id))) fail(`${id} did not go up`);
};
/** Taps the n-th tile of the open plate (0 = the first after the head's own pieces). */
const tapTile = (key) =>
  city((key) => {
    const hits = [...document.querySelectorAll('.town-plate .pc .hit')];
    const b = key === 'close' ? hits[0] : key === 'ok' || key === 'last' ? hits[hits.length - 1] : hits[key];
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  }, key);

try {
  await page.goto(base + 'design-lab/city/blank.html');
  await page.evaluate(async () => {
    const { freshSave } = await import('/src/systems/save.ts');
    const s = freshSave();
    s.tales.done = ['fish'];
    s.kit.windmill = 1;
    s.coins = 200;
    s.inv = { carrot: 6, potato: 6, cherry: 4 };
    localStorage.setItem('koto-tales-save', JSON.stringify(s));
  });
  await page.goto(base + '?autostart=1&mute=1&tier=0');
  await playing();
  await page.waitForFunction(() => window.__koto.city.save.unlocked);
  const programs = await city(() => window.__koto.perf.programs);
  const shaders0 = await city(() => window.__koto.shaders());
  const kit = await city(() => window.__kotoKit.state.kit);
  for (const id of ['city_hall', 'city_house', 'city_restaurant', 'city_well']) if (kit[id] !== 1) fail(`the first set has no ${id}`);

  // a house has nowhere to go before the hall stands
  await city(() => window.__kotoKit.pick('city_house'));
  await wait(300);
  if (await city(() => window.__kotoKit.state.spot)) fail('a house found a spot with no hall');
  await city(() => window.__kotoKit.pick(null));

  // out into the yard, then the hall begins the town
  const home = await city(() => window.__koto.state.pos ?? null);
  await city(() => window.__koto.city.goto(window.__koto.state.pos[0] + 14, window.__koto.state.pos[2] + 16));
  await wait(1200);
  await mark('start');
  await put('city_hall');
  await mark('hall');
  await wait(1200);
  if (!(await city(() => window.__koto.city.awake))) fail('the town did not wake with its hall');
  const hall = await building('city_hall');

  for (const [id, dx, dz] of [['city_house', -9, 2], ['city_restaurant', 9, 2], ['city_well', 0, 9]]) {
    await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0] + dx, hall.pos[2] + dz]);
    await wait(700);
    await put(id);
  }
  await wait(1200);
  const before = await city(() => window.__koto.city.needs);
  if (before.filter((n) => n === 'b-city_road.png').length !== 3) fail(`three buildings should ask for a road, got ${before}`);
  await shot('1-no-roads');
  await mark('buildings');

  // the brush: the road lies down where the hero walks; the cross takes the last tile back
  await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0], hall.pos[2] + 2.6]);
  await wait(500);
  await city(() => window.__kotoKit.pick('city_road'));
  for (let i = 0; i < 4; i++) {
    await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0], hall.pos[2] + 2.6 + i * 2]);
    await wait(350);
  }
  const brushed = await city(() => window.__koto.city.tiles);
  if (brushed < 3) fail(`the brush laid ${brushed} tiles`);
  await city(() => window.__koto.city.cancel());
  await wait(300);
  await city(() => window.__kotoKit.place());
  await wait(300);
  if (await city(() => window.__kotoKit.state.selected)) fail('the tick did not put the brush away');
  await mark('brush');

  // the rest of the road: from each door to the hall's door
  for (const id of ['city_house', 'city_restaurant', 'city_well']) {
    await city((id) => window.__kotoKit.to(id), id);
    await wait(300);
    await city(([x, z]) => window.__koto.city.layTo(x, z), [hall.pos[0], hall.pos[2] + 2.6]);
  }
  await wait(1500);
  const j = await city(() => window.__koto.city.joined.length);
  if (j !== 4) fail(`four buildings should be joined, got ${j}`);
  if (!(await city(() => window.__koto.city.wet))) fail('the well waters no road');
  if ((await city(() => window.__koto.city.needs)).includes('b-city_road.png')) fail('a joined building still asks for a road');
  await mark('joined');

  // somebody comes by themselves
  await city(() => window.__koto.city.step(12));
  if ((await city(() => window.__koto.city.town.residents.length)) < 1) fail('nobody came to the house');
  await wait(400);
  await shot('2-town');
  await mark('townsfolk');

  // the basket: four taps, four products to the cook
  const restaurant = await building('city_restaurant');
  await city((uid) => window.__koto.city.tap(uid), restaurant.uid);
  await wait(500);
  if (!(await city(() => window.__koto.city.plate))) fail('the basket did not open');
  await shot('3-basket');
  for (let i = 0; i < 4; i++) {
    await tapTile('last');
    await wait(120);
  }
  await shot('3-basket-given');
  await mark('basket');
  await tapTile('close');
  await wait(300);
  const stock = await city((uid) => Object.values(window.__koto.city.save.objects[uid].stock).reduce((a, b) => a + b, 0), restaurant.uid);
  if (stock !== 4) fail(`the cook got ${stock} products of 4`);

  // the cook cooks, the townsfolk eat, the jar fills
  await city(() => window.__koto.city.step(150));
  const jar = await city((uid) => window.__koto.city.save.objects[uid].jar, restaurant.uid);
  if (jar < 1) fail('no meal was paid into the jar');
  await wait(300);
  await shot('4-jar');
  await mark('meals');
  // close-ups for the eye: the cook, the counter and the jar; the arrow-up piece by a house
  await city(([x, z]) => window.__koto.city.goto(x, z), [restaurant.pos[0] - 1, restaurant.pos[2] + 4.5]);
  await wait(900);
  await shot('4-restaurant');
  // what the town costs to draw: this frame's draw calls, and shaders built since the start (should be none)
  const perf = await city(async () => ({ ...window.__koto.perf, by: await window.__koto.probe() }));
  if (process.env.CITY_SHADERS) {
    const now = await city(() => window.__koto.shaders());
    const seen = new Set(shaders0);
    console.log(JSON.stringify(perf.by));
    for (const k of now) if (!seen.has(k)) console.log('NEW ' + k.slice(0, 400));
  }
  const townCalls = Object.entries(perf.by).filter(([k]) => /town|city/i.test(k));
  console.log(`draws ${perf.calls} (town: ${townCalls.map(([k, n]) => `${k} ${n}`).join(', ')}), shaders ${programs} → ${perf.programs}, worst frame ${perf.worst} ms, freezes ${perf.freezes}`);
  const house = await building('city_house');
  await city(([x, z]) => window.__koto.city.goto(x, z), [house.pos[0], house.pos[2] + 3.2]);
  await wait(900);
  await shot('4-house');
  const coins = await city(() => window.__koto.state.coins);
  const at = await city((uid) => window.__koto.city.jarAt(uid), restaurant.uid);
  await city(([x, z]) => window.__koto.city.goto(x, z + 0.9), [at[0], at[2]]);
  await wait(600);
  const paid = (await city(() => window.__koto.state.coins)) - coins;
  if (paid < jar) fail(`the jar held ${jar} coins and paid out ${paid}`);

  // the hall's book: a house for coins by the tick, a carrot by one tap
  await city((uid) => window.__koto.city.tap(uid), hall.uid);
  await wait(500);
  await shot('5-book');
  const had = await city(() => ({ coins: window.__koto.state.coins, kit: window.__kotoKit.state.kit.city_house ?? 0 }));
  await tapTile(3);
  await wait(200);
  await tapTile('ok');
  await wait(200);
  const got = await city(() => ({ coins: window.__koto.state.coins, kit: window.__kotoKit.state.kit.city_house ?? 0 }));
  if (got.kit !== had.kit + 1 || got.coins !== had.coins - 48) fail(`buying a house: ${JSON.stringify(had)} → ${JSON.stringify(got)}`);
  await tapTile(2);
  await wait(300);
  await shot('5-book-products');
  await tapTile(3);
  await wait(200);
  if ((await city(() => window.__koto.state.coins)) >= got.coins) fail('a product cost nothing');
  await tapTile('close');
  await wait(300);

  // all of it is still there after a reload
  const kept = await city(() => ({ tiles: window.__koto.city.tiles, people: window.__koto.city.town.residents.length, earned: window.__koto.city.save.earned }));
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await page.reload();
  await playing();
  await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0], hall.pos[2] + 4]);
  await wait(2500);
  const back = await city(() => ({ tiles: window.__koto.city.tiles, people: window.__koto.city.town.residents.length, earned: window.__koto.city.save.earned }));
  if (JSON.stringify(back) !== JSON.stringify(kept)) fail(`after a reload ${JSON.stringify(kept)} became ${JSON.stringify(back)}`);
  if ((await city(() => window.__koto.city.joined.length)) !== 4) fail('the town is not joined after a reload');

  // the same town as an old save would hold it (v30): pieces of road, a dining area, a kitchen, a pipe
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  const old = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('koto-tales-save'));
    const town = s.city.towns[0];
    const objects = {};
    for (const [uid, o] of Object.entries(s.city.objects)) objects[uid] = { uid, kind: o.kind === 'city_restaurant' ? 'city_dining' : o.kind, level: o.level, stock: o.kind === 'city_restaurant' ? o.stock : {}, job: null, water: 0 };
    objects['city-900'] = { uid: 'city-900', kind: 'city_kitchen', level: 1, stock: { carrot: 2 }, job: { recipe: 'none', left: 3 }, water: 0 };
    const y = s.placed.find((p) => p.id === 'city_hall').y;
    const placed = s.placed.map((p) => (p.id === 'city_restaurant' ? { ...p, id: 'city_dining' } : p));
    for (const k of town.roads) placed.push({ id: 'city_road', x: (Math.floor(k / 65536) - 32768) * 2, y, z: ((k % 65536) - 32768) * 2, rot: 0 });
    placed.push({ id: 'city_pipe', x: 0, y, z: 0, rot: 0 });
    const before = { coins: s.coins, carrots: (s.inv.carrot ?? 0) + Object.values(s.city.objects).reduce((n, o) => n + (o.stock.carrot ?? 0), 0), tiles: town.roads.length, people: town.residents.length };
    s.v = 30;
    s.said = s.said.filter((id) => id !== 'city_changed');
    s.placed = placed;
    s.kit = { ...s.kit, city_road: 3, city_pipe: 2 };
    s.city = { unlocked: true, next: s.city.next, objects, packed: ['city-900', ...s.city.packed], residents: town.residents.map((r) => ({ id: r.id, home: r.home, race: 'elf', hunger: r.hunger, meal: null })), earned: s.city.earned, spent: s.city.spent, event: null, eventsDone: 0 };
    s.kit.city_kitchen = 1;
    return { ...before, json: JSON.stringify(s) };
  });
  // leaving the game saves it once more: the old save goes in only after that
  await page.goto(base + 'design-lab/city/blank.html');
  await page.evaluate((json) => localStorage.setItem('koto-tales-save', json), old.json);
  await page.goto(base + '?autostart=1&mute=1&tier=0');
  await playing();
  await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0], hall.pos[2] + 4]);
  await wait(2500);
  const now = await page.evaluate(() => {
    const c = window.__koto.city;
    return {
      coins: window.__koto.state.coins,
      // the cook may have taken them into a dish already
      carrots: (c.inv.carrot ?? 0) + Object.values(c.save.objects).reduce((n, o) => n + (o.stock.carrot ?? 0) + (o.job?.used.filter((id) => id === 'carrot').length ?? 0), 0),
      tiles: c.tiles,
      people: c.town.residents.length,
      joined: c.joined.length,
      kinds: c.buildings.map((b) => b.id).sort().join(),
      kit: window.__kotoKit.state.kit,
    };
  });
  // back as coins: 3 road pieces ×2, pipes 3 ×4, a kitchen 40 + its first level 30
  const refund = 3 * 2 + 3 * 4 + 40 + 30;
  if (now.coins !== old.coins + refund) fail(`the old town's pieces came back as ${now.coins - old.coins} coins, not ${refund}`);
  if (now.carrots !== old.carrots + 2) fail(`the kitchen's carrots were lost: ${old.carrots} + 2 → ${now.carrots}`);
  if (now.tiles !== old.tiles || now.people !== old.people || now.joined !== 4) fail(`the old town came back as ${JSON.stringify(now)}`);
  if (now.kinds !== 'city_hall,city_house,city_restaurant,city_well') fail(`buildings after the change: ${now.kinds}`);
  for (const id of ['city_road', 'city_pipe', 'city_kitchen', 'city_dining']) if (now.kit[id]) fail(`${id} is still in the box`);
  await shot('6-old-save');

  if (errors.length) fail(`page errors:\n${errors.join('\n')}`);
  console.log(`town ok: ${kept.tiles} tiles, ${kept.people} townsfolk, jar ${jar}, home at ${home ? home.map((n) => Math.round(n)).join() : '?'}`);
} finally {
  await browser.close();
  await server.close();
}
