/**
 * The town, played by a script (DESIGN.md «Town»): a hall, a house, a restaurant and a well go up;
 * the road is laid by walking; a townsperson comes by themselves; the basket feeds the cook; a meal
 * leaves coins in the jar; the hall's book sells a house and a carrot; all of it survives a reload;
 * a keeper comes to the shop, a wish is granted and lights a stud of the hall, a full ring raises the
 * town, a deed opens the water tower, the bakery and the farm give their morning gifts, a guard stands
 * on his tower; a town of level 2 brings a second hall, which begins a second town far from the first,
 * and a tap on a town's mark carries the party there; and a town saved by the old rules (v30) comes
 * back as a town by the new ones.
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
/** The town's time runs on by so many seconds, with no monster about (one in the street would send everyone indoors). */
const step = (seconds) =>
  city((seconds) => {
    window.__koto.city.calm();
    window.__koto.city.step(seconds);
  }, seconds);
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
    // the portal is the box's first reward, long before a town: a tap on a town's mark jumps through it
    s.progress.got.push('portal');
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
  for (const id of ['city_hall', 'city_house', 'city_restaurant', 'city_well', 'city_shop']) if (kit[id] !== 1) fail(`the first set has no ${id}`);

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
  await step(12);
  if ((await city(() => window.__koto.city.town.residents.length)) < 1) fail(`nobody came to the house (alarm: ${await city(() => window.__koto.city.alarm)})`);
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
  await step(150);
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

  // ── step 2 ──
  // the shop goes up by the road; someone comes to work in it; a tap buys a product
  // a level spot near the hall that nothing stands on, nearest first; the building goes up there and a road joins it
  const used = [[0, 0], [-9, 2], [9, 2], [0, 9]];
  const raise = async (id) => {
    const at = await city(([hx, hz, used]) => {
      const c = window.__koto.city;
      const h0 = c.ground(hx, hz + 3);
      const all = [];
      for (let dx = -34; dx <= 34; dx += 2) for (let dz = -30; dz <= 34; dz += 2) all.push([dx, dz]);
      all.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
      for (const [dx, dz] of all) {
        if (Math.hypot(dx, dz) > 40 || used.some(([ux, uz]) => Math.abs(dx - ux) < 8 && Math.abs(dz - uz) < 8)) continue;
        const h = c.ground(hx + dx, hz + dz);
        let flat = Math.abs(h - h0) <= 2;
        for (let ax = -2; ax <= 2 && flat; ax += 2) for (let az = -2; az <= 4 && flat; az += 2) flat = c.ground(hx + dx + ax, hz + dz + az) === h;
        if (flat) return [dx, dz];
      }
      return null;
    }, [hall.pos[0], hall.pos[2], used]);
    if (!at) fail(`no level spot left for ${id}`);
    used.push(at);
    await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0] + at[0], hall.pos[2] + at[1]]);
    await wait(700);
    await put(id);
    await city((id) => {
      const all = window.__koto.city.buildings.filter((b) => b.id === id);
      const b = all[all.length - 1];
      window.__koto.city.goto(b.pos[0], b.pos[2] + 2.6);
    }, id);
    await wait(300);
    return city(([x, z]) => window.__koto.city.layTo(x, z), [hall.pos[0], hall.pos[2] + 2.6]);
  };
  const laid = await raise('city_shop');
  await wait(1500);
  await step(70);
  await wait(1300);
  const shop = await building('city_shop');
  if (!shop.town.joined) fail(`the shop is not joined to the road: laid ${JSON.stringify(laid)}, shop ${JSON.stringify(shop)}, hall ${hall.pos}`);
  const workers = await city(() => window.__koto.city.town.residents.filter((r) => r.job).length);
  if (workers < 2 || !shop.town.staffed) fail(`the cook and the keeper should be at work, ${workers} are`);
  const c0 = await city(() => window.__koto.state.coins);
  await city((uid) => window.__koto.city.tap(uid), shop.uid);
  await wait(500);
  if (!(await city(() => window.__koto.city.plate))) fail('the shop did not open');
  await shot('7-shop');
  await tapTile(1);
  await wait(200);
  if ((await city(() => window.__koto.state.coins)) >= c0) fail('a product cost nothing');
  await tapTile('close');
  await wait(300);

  // a wish: a picture over a head or a door; granted, it pays and lights a stud of the hall
  // (by now the townsfolk have wished by themselves; if not, one is asked for)
  const wished = await city(() => {
    if (!window.__koto.city.wishes.length) window.__koto.city.wish();
    return window.__koto.city.wishes.map((w) => `${w.kind} ${w.what} ×${w.goal}`);
  });
  if (!wished.length) fail('nobody wished for anything');
  await wait(1300);
  await city(([x, z]) => window.__koto.city.goto(x, z), [house.pos[0] + 2, house.pos[2] + 4.5]);
  await wait(900);
  await shot('7-wish');
  const c1 = await city(() => window.__koto.state.coins);
  await city(() => window.__koto.city.grantAll());
  await wait(400);
  const joy = await city(() => ({ joy: window.__koto.city.town.joy, coins: window.__koto.state.coins, open: window.__koto.city.town.wishes.length }));
  if (joy.joy !== wished.length || joy.coins < c1 + 5 * wished.length || joy.open) fail(`granted wishes (${wished}): ${JSON.stringify(joy)}`);

  // a full ring raises the town
  await city(() => {
    window.__koto.city.town.joy = 7;
    window.__koto.city.wish();
    window.__koto.city.grantAll();
  });
  await wait(600);
  if ((await city(() => window.__koto.city.town.level)) !== 2) fail('a full ring did not raise the town');
  if ((await city(() => window.__kotoKit.state.kit.city_hall ?? 0)) !== 1) fail('a town of level 2 brought no second hall');
  await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0], hall.pos[2] + 5]);
  await wait(1500);
  await shot('7-level2');

  // the hall's book shows what is not opened yet as silhouettes with their deeds
  await city((uid) => window.__koto.city.tap(uid), hall.uid);
  await wait(600);
  await shot('7-book-deeds');
  if (process.env.CITY_UNTIL === 'deeds') process.exit(0);
  await tapTile('close');
  await wait(300);

  // a deed: the garden bed watered three times opens the water tower and puts one into the box
  if (!(await city(() => window.__koto.city.deeds.find((d) => d.kind === 'city_tower')))) fail('no deed for the water tower');
  await city(() => (window.__koto.city.save.counts.watered += 3));
  await wait(1600);
  const deed = await city(() => ({ open: window.__koto.city.save.open.includes('city_tower'), kit: window.__kotoKit.state.kit.city_tower ?? 0 }));
  if (!deed.open || deed.kit !== 1) fail(`the deed did not open the tower: ${JSON.stringify(deed)}`);

  // the bakery, the farm, the fountain and a guard tower: up, joined, staffed; the morning gifts are taken on a tap
  await city(() => {
    const c = window.__koto.city.save;
    for (const k of ['city_bakery', 'city_farm', 'city_fountain', 'city_guard']) if (!c.open.includes(k)) c.open.push(k);
    for (const k of ['city_bakery', 'city_farm', 'city_fountain', 'city_guard', 'city_house']) window.__kotoKit.add(k);
  });
  for (const id of ['city_house', 'city_bakery', 'city_farm', 'city_fountain', 'city_guard']) await raise(id);
  await wait(1500);
  await step(140);
  await wait(1300);
  const work = await city(() => window.__koto.city.buildings.filter((b) => ['city_bakery', 'city_farm', 'city_guard'].includes(b.id)).map((b) => `${b.id}:${b.town.joined ? 'road' : 'no road'}:${b.town.staffed ? 'staffed' : 'empty'}`));
  if (work.some((w) => !w.endsWith('road:staffed'))) fail(`work places: ${work}`);
  for (const id of ['city_bakery', 'city_farm', 'city_fountain', 'city_guard']) {
    const b = await building(id);
    await city(([x, z]) => window.__koto.city.goto(x, z), [b.pos[0] - 1, b.pos[2] + 4.5]);
    await wait(900);
    await shot(`8-${id.slice(5)}`);
  }
  const pies = await city(() => window.__koto.city.inv.babusia_pie ?? 0);
  const eggs = await city(() => window.__koto.city.inv.egg ?? 0);
  await city((uid) => window.__koto.city.tap(uid), (await building('city_bakery')).uid);
  await city((uid) => window.__koto.city.tap(uid), (await building('city_farm')).uid);
  await wait(300);
  const gifts = await city(() => ({ pies: window.__koto.city.inv.babusia_pie ?? 0, eggs: window.__koto.city.inv.egg ?? 0 }));
  if (gifts.pies !== pies + 1 || gifts.eggs !== eggs + 1) fail(`the morning gifts: pies ${pies} → ${gifts.pies}, eggs ${eggs} → ${gifts.eggs}`);
  const draws2 = await city(() => window.__koto.perf);
  console.log(`step 2: wishes ${wished.join('; ')}`);
  console.log(`step 2: draws ${draws2.calls}, shaders ${draws2.programs}, worst frame ${draws2.worst} ms, freezes ${draws2.freezes}`);

  // ── step 3 ──
  // a second hall: not next to the first town; far away it begins a town of its own
  await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0] + 30, hall.pos[2] + 6]);
  await wait(600);
  await city(() => window.__kotoKit.pick('city_hall'));
  await wait(400);
  if (await city(() => window.__kotoKit.state.spot)) fail('a second hall found a spot next to the first town');
  await city(() => window.__kotoKit.pick(null));
  let second = null;
  for (const [dx, dz] of [[112, 0], [-112, 0], [0, 112], [0, -112], [90, 90]]) {
    await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0] + dx, hall.pos[2] + dz]);
    await wait(3000);
    await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0] + dx, hall.pos[2] + dz]);
    await wait(400);
    await city(() => window.__kotoKit.pick('city_hall'));
    await wait(400);
    if (await city(() => window.__kotoKit.state.spot)) {
      await city(() => window.__kotoKit.place());
      await wait(1800);
      second = [dx, dz];
      break;
    }
    await city(() => window.__kotoKit.pick(null));
  }
  if (!second) fail('no ground for a second hall');
  const towns = await city(() => ({ list: window.__koto.city.towns, here: window.__koto.city.town?.id, awake: window.__koto.city.awake }));
  if (towns.list.length !== 2 || towns.here !== 2 || !towns.awake) fail(`a second town: ${JSON.stringify(towns)}`);
  if (Math.hypot(towns.list[0].x - towns.list[1].x, towns.list[0].z - towns.list[1].z) < 96) fail('the two halls stand too close');
  if (towns.list[0].people < 1 || towns.list[1].people !== 0) fail(`each town keeps its own people: ${JSON.stringify(towns.list)}`);
  await shot('9-second-town');
  // both towns are marks on the big map
  await city(() => window.__kotoMap.open());
  await wait(2500);
  await shot('9-towns-on-map');
  await city(() => window.__kotoMap.close());
  await wait(500);
  // its mark on the map carries the party back to the first town
  await city(() => window.__koto.city.jump(1));
  await wait(4500);
  const backHome = await city(() => ({ here: window.__koto.city.town?.id, pos: window.__koto.state.pos }));
  if (backHome.here !== 1 || Math.hypot(backHome.pos[0] - hall.pos[0], backHome.pos[2] - hall.pos[2]) > 8) fail(`the jump to town 1: ${JSON.stringify(backHome)}`);
  await wait(1500);

  // the hall's book: a house for coins by the tick; the second tab shows the townsfolk
  await city((uid) => window.__koto.city.tap(uid), hall.uid);
  await wait(500);
  await shot('5-book');
  const had = await city(() => ({ coins: window.__koto.state.coins, kit: window.__kotoKit.state.kit.city_house ?? 0 }));
  await tapTile(4);
  await wait(200);
  await tapTile('ok');
  await wait(200);
  const got = await city(() => ({ coins: window.__koto.state.coins, kit: window.__kotoKit.state.kit.city_house ?? 0 }));
  if (got.kit !== had.kit + 1 || got.coins !== had.coins - 48) fail(`buying a house: ${JSON.stringify(had)} → ${JSON.stringify(got)}`);
  await tapTile(2);
  await wait(300);
  await shot('5-book-services');
  await tapTile(3);
  await wait(300);
  await shot('5-book-people');
  await tapTile('close');
  await wait(300);

  // ── step 4 ──
  // the big town: every service opened and up by the road, a windmill by the substation
  const BIG = ['city_power', 'city_barracks', 'city_post', 'city_hospital', 'city_station', 'city_school', 'city_fire', 'city_theatre'];
  await city((kinds) => {
    const c = window.__koto.city.save;
    for (const k of [...kinds, 'city_monument']) {
      if (!c.open.includes(k)) c.open.push(k);
      window.__kotoKit.add(k);
    }
    for (const k of ['city_bench', 'city_flag', 'city_house', 'windmill']) window.__kotoKit.add(k);
    window.__koto.city.town.level = 4;
    window.__koto.city.town.joy = 0;
  }, BIG);
  // the water tower from the deed carries the water to the far houses and the fountain: a town of level 4 wants water, light and fun
  for (const id of ['city_tower', 'city_house', 'city_house', ...BIG]) await raise(id);
  // the tower made better twice: the water runs under every road of this sprawling town
  await city(() => {
    for (const o of Object.values(window.__koto.city.save.objects)) if (o.kind === 'city_tower') o.level = 2;
  });
  const sub = await building('city_power');
  // beside it: what stands within 7 blocks joins by itself
  let mill = null;
  for (const [dx, dz] of [[3, 0], [-3, 0], [0, -3], [2.5, 2.5], [-2.5, 2.5], [3, 4], [-3, 4]]) {
    await city(([x, z]) => window.__koto.city.goto(x, z), [sub.pos[0] + dx, sub.pos[2] + dz]);
    await wait(700);
    await city(() => window.__kotoKit.pick('windmill'));
    await wait(400);
    const spot = await city(() => window.__kotoKit.state.spot);
    if (spot && Math.hypot(spot.x + 0.5 - sub.pos[0], spot.z + 0.5 - sub.pos[2]) < 5) {
      await city(() => window.__kotoKit.place());
      await wait(1500);
      mill = spot;
      break;
    }
    await city(() => window.__kotoKit.pick(null));
  }
  if (!mill) fail('no spot for a windmill beside the substation');
  // pride needs no road: the monument, a bench and a flag stand before the hall
  for (const [id, dx] of [['city_monument', -5], ['city_bench', 5], ['city_flag', 8]]) {
    await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0] + dx, hall.pos[2] + 6]);
    await wait(600);
    await put(id);
  }
  await wait(1500);
  const up = await city((kinds) => window.__koto.city.buildings.filter((b) => kinds.includes(b.id)).map((b) => `${b.id}:${b.town.joined ? 'road' : 'no road'}`), [...BIG, 'city_monument', 'city_bench', 'city_flag']);
  if (up.length !== BIG.length + 3 || up.some((w) => !w.endsWith(':road'))) fail(`the big town's buildings: ${up}`);
  if (!(await city(() => window.__koto.city.big.lightOn))) fail(`a substation with a windmill beside it (${JSON.stringify(mill)}, the substation at ${sub.pos}) did not light the town: ${JSON.stringify(await city(() => window.__kotoPower.state))}`);
  const soldiers = await city(() => window.__koto.city.big.soldiers);
  if (soldiers.shown !== 3) fail(`three soldiers at the barracks, got ${JSON.stringify(soldiers)}`);

  // people come while their houses have water, light and something for fun; the services find their workers
  for (let i = 0; i < 6; i++) {
    await step(100);
    await wait(700);
  }
  const big = await city((kinds) => ({ people: window.__koto.city.town.residents.length, fun: window.__koto.city.big.funOn, school: window.__koto.city.big.schoolOn, needs: window.__koto.city.needs, work: window.__koto.city.buildings.filter((b) => kinds.includes(b.id)).map((b) => `${b.id.slice(5)}:${b.town.staffed ? 'staffed' : 'empty'}`) }), ['city_post', 'city_hospital', 'city_school', 'city_fire', 'city_theatre']);
  console.log(`step 4: ${big.people} townsfolk; ${big.work.join(', ')}; needs ${big.needs.join()}`);
  if (big.work.some((w) => !w.endsWith(':staffed'))) fail(`the services have no workers: ${big.work}`);
  if (!big.fun || !big.school) fail(`fun ${big.fun}, school ${big.school}`);
  for (const id of [...BIG, 'city_monument']) {
    const b = await building(id);
    await city(([x, z]) => window.__koto.city.goto(x, z), [b.pos[0] - 1, b.pos[2] + 4.5]);
    await wait(900);
    await shot(`10-${id.slice(5)}`);
  }

  // the post office opens what waits in the postbox at home
  const post = await building('city_post');
  const waiting = await city(() => window.__koto.city.mailbox());
  await city(() => window.__koto.city.mail(7));
  await wait(1300);
  const c4 = await city(() => window.__koto.state.coins);
  await city((uid) => window.__koto.city.tap(uid), post.uid);
  await wait(1200);
  const mail = await city(() => ({ coins: window.__koto.state.coins, left: window.__koto.city.mailbox() }));
  if (mail.left !== waiting || mail.coins !== c4 + 7) fail(`the post office: ${c4} → ${JSON.stringify(mail)} (${waiting} waited before)`);

  // a monster in the street: the soldiers run at it; their win is coins in a box, not the party's
  const barracks = await building('city_barracks');
  // the party keeps away, so that the win is nobody's but the town's
  const off = Math.hypot(hall.pos[0] - barracks.pos[0], hall.pos[2] - barracks.pos[2]) || 1;
  await city(([x, z]) => window.__koto.city.goto(x, z), [barracks.pos[0] + ((hall.pos[0] - barracks.pos[0]) / off) * 24, barracks.pos[2] + ((hall.pos[2] - barracks.pos[2]) / off) * 24]);
  await wait(600);
  const boxes = () => city(() => Object.values(window.__koto.city.save.objects).filter((o) => o.kind === 'city_barracks' || o.kind === 'city_guard').reduce((n, o) => n + (o.jar ?? 0), 0));
  const box0 = await boxes();
  await city(([x, z]) => window.__koto.city.monster('zombie', x, z), [barracks.pos[0] + 2, barracks.pos[2] + 4]);
  await wait(900);
  await shot('10-soldiers-fight');
  await page.waitForFunction(() => !window.__koto.city.monsterLeft(), {}, { timeout: 30000 }).catch(() => fail('the soldiers did not beat a monster in the street'));
  await wait(500);
  if ((await boxes()) !== box0 + 2) fail(`a win in the street should put 2 coins into a box: ${box0} → ${await boxes()}`);

  // a soldier comes along with the party, and goes back on a second tap
  await city(([x, z]) => window.__koto.city.goto(x, z), [barracks.pos[0], barracks.pos[2] + 5]);
  await wait(800);
  await city(() => window.__koto.city.soldier());
  await city(([x, z]) => window.__koto.city.goto(x, z), [barracks.pos[0] + 7, barracks.pos[2] + 11]);
  await wait(4500);
  const along = await city(() => ({ s: window.__koto.city.big.soldiers, pos: window.__koto.state.pos }));
  if (!along.s.escort || Math.hypot(along.s.escort[0] - along.pos[0], along.s.escort[2] - along.pos[2]) > 5) fail(`a soldier walking with the party: ${JSON.stringify(along)}`);
  await shot('10-soldier-along');
  await city(() => window.__koto.city.soldier());
  await wait(600);
  if ((await city(() => window.__koto.city.big.soldiers)).escort) fail('the soldier did not go back to his post');

  // evening: the lamps along the road glow, the theatre plays and lights a stud of the joy ring
  const day = await city(() => window.__koto.state.time);
  const stage = await building('city_theatre');
  await city(([x, z]) => window.__koto.city.goto(x, z), [stage.pos[0] - 1, stage.pos[2] + 5.5]);
  await city(() => window.__koto.city.time(0.69));
  await wait(2500);
  const joy0 = await city(() => window.__koto.city.town.joy);
  if (!((await city(() => window.__koto.city.big.show)) > 0)) fail('the theatre did not begin its evening show');
  await wait(2500);
  await shot('10-show');
  await step(14);
  await wait(500);
  const played = await city(() => ({ show: window.__koto.city.big.show, joy: window.__koto.city.town.joy }));
  if (played.show > 0 || played.joy !== joy0 + 1) fail(`after the show: ${JSON.stringify(played)} (joy was ${joy0})`);
  await city(() => window.__koto.city.time(0.8));
  await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0], hall.pos[2] + 6]);
  await wait(2500);
  await shot('10-lamps-night');

  // a full ring at the top level is the town's festival
  const c5 = await city(() => window.__koto.state.coins);
  await city(() => {
    window.__koto.city.town.joy = 7;
    window.__koto.city.wish();
    window.__koto.city.grantAll();
  });
  await wait(2500);
  const feast = await city(() => ({ left: window.__koto.city.big.festival, level: window.__koto.city.town.level, joy: window.__koto.city.town.joy, coins: window.__koto.state.coins }));
  if (!(feast.left > 0) || feast.level !== 4 || feast.joy > 2 || feast.coins < c5 + 20) fail(`the festival: ${JSON.stringify(feast)} (coins were ${c5})`);
  await shot('10-festival');
  await step(26);
  await wait(400);
  if ((await city(() => window.__koto.city.big.festival)) > 0) fail('the festival did not end');
  await city((t) => window.__koto.city.time(t), day);
  await wait(1500);

  // the train: a tap on the station carries the party to the other town
  await city((uid) => window.__koto.city.tap(uid), (await building('city_station')).uid);
  await wait(1200);
  await shot('10-train');
  await page.waitForFunction(() => window.__koto.city.town?.id === 2, {}, { timeout: 15000 }).catch(() => fail('the train did not reach the second town'));
  await wait(2500);
  await shot('10-train-there');
  await city(() => window.__koto.city.jump(1));
  await wait(4500);
  if ((await city(() => window.__koto.city.town?.id)) !== 1) fail('no way back to the first town');
  const draws4 = await city(() => window.__koto.perf);
  console.log(`step 4: draws ${draws4.calls}, shaders ${draws4.programs}, worst frame ${draws4.worst} ms, freezes ${draws4.freezes}`);

  // all of it is still there after a reload
  const kept = await city(() => ({ tiles: window.__koto.city.tiles, people: window.__koto.city.town.residents.length, earned: window.__koto.city.save.earned }));
  const keptJoined = await city(() => window.__koto.city.joined.length);
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await page.reload();
  await playing();
  await city(([x, z]) => window.__koto.city.goto(x, z), [hall.pos[0], hall.pos[2] + 4]);
  await wait(2500);
  const back = await city(() => ({ tiles: window.__koto.city.tiles, people: window.__koto.city.town.residents.length, earned: window.__koto.city.save.earned }));
  if (JSON.stringify(back) !== JSON.stringify(kept)) fail(`after a reload ${JSON.stringify(kept)} became ${JSON.stringify(back)}`);
  if ((await city(() => window.__koto.city.joined.length)) !== keptJoined) fail('the town is not joined after a reload');

  // the same town as an old save would hold it (v30): pieces of road, a dining area, a kitchen, a pipe
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  const old = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('koto-tales-save'));
    const town = s.city.towns[0];
    const objects = {};
    const OLD = ['city_hall', 'city_house', 'city_restaurant', 'city_well'];
    const firstHouse = s.placed.find((p) => p.id === 'city_house').uid;
    s.placed = s.placed.filter((p) => !p.id.startsWith('city_') || (OLD.includes(p.id) && (p.id !== 'city_house' || p.uid === firstHouse) && (p.id !== 'city_hall' || p.uid === town.hall)));
    for (const uid of Object.keys(s.city.objects)) if (!s.placed.some((p) => p.uid === uid)) delete s.city.objects[uid];
    town.residents = town.residents.filter((r) => r.home === firstHouse);
    for (const k of Object.keys(s.kit)) if (k.startsWith('city_')) delete s.kit[k];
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
  if (now.kit.city_shop !== 1) fail('an old town got no shop');
  await shot('6-old-save');

  if (errors.length) fail(`page errors:\n${errors.join('\n')}`);
  console.log(`town ok: ${kept.tiles} tiles, ${kept.people} townsfolk, jar ${jar}, home at ${home ? home.map((n) => Math.round(n)).join() : '?'}`);
} finally {
  await browser.close();
  await server.close();
}
