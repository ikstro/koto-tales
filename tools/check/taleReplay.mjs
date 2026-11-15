/** Isolated end-to-end replay checks: npm run dev is not needed. Never opens the player's profile. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { findShell } from '../lib/shell.mjs';

const out = 'design-lab/tale-replay';
await fs.mkdir(out, { recursive: true });
await fs.writeFile(`${out}/blank.html`, '<!doctype html><title>Replay fixture</title>');
const server = await createServer({ server: { host: '127.0.0.1', port: 5298, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: findShell(), headless: true, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'swiftshader'}`, '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const state = () => page.evaluate(() => window.__kotoTales.state);
const save = () => page.evaluate(() => {
  dispatchEvent(new Event('pagehide'));
  return JSON.parse(localStorage.getItem('koto-tales-save'));
});
const finish = () => page.evaluate(() => window.__kotoTales.finishStep());
const replay = (id) => page.evaluate((id) => window.__kotoTales.replay(id), id);
const waitPlaying = () => page.waitForFunction(() => window.__koto?.state.playing, {}, { timeout: 120000 });
const hold = async (button, ms) => {
  const r = await button.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
};
try {
  await page.goto(base + out + '/blank.html');
  const cards = await page.evaluate(async () => {
    const { freshSave } = await import('/src/systems/save.ts');
    const { TALES } = await import('/src/content/tales.ts');
    const s = freshSave();
    s.v = 29;
    s.tales = { cur: 'yarn', step: 0, got: 2, after: 17, done: TALES.filter((t) => t.id !== 'yarn').map((t) => t.id) };
    s.found.push(...s.tales.done.map((id) => 't:' + id));
    s.coins = 71;
    s.inv = { apple: 4 };
    localStorage.setItem('koto-tales-save', JSON.stringify(s));
    return TALES.map((t) => ({ id: t.id, steps: t.steps.length }));
  });
  await page.goto(base + '?autostart=1&mute=1&tier=0');
  await waitPlaying();
  await page.waitForFunction(() => window.__kotoTales.state.run === 'yarn:0');
  const before = await save();
  assert.equal(before.v, 30);
  assert.equal(await replay('yarn'), false, 'Unfinished story must stay locked');

  // Open the completed prologue's page. Short taps and interrupted holds must not restart it.
  await page.evaluate(() => window.__kotoTales.album());
  await page.locator('[data-tale="fish"]').click();
  const button = page.getByRole('button', { name: 'Пройти казку знову', exact: true });
  await button.click();
  assert.equal((await state()).cur, 'yarn');
  await hold(button, 650);
  assert.equal((await state()).cur, 'yarn');
  // Moving off the target cancels even while pointer capture is active.
  const r = await button.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1700);
  await page.mouse.up();
  assert.equal((await state()).cur, 'yarn');
  for (const [width, height] of [[1280, 800], [1024, 600], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${out}/page-${width}.png` });
    const b = await button.boundingBox();
    assert.ok(b.width >= 44 && b.height >= 44 && b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `Replay hit target ${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150); // Resize rebuilds the album and preserves the selected page.
  await hold(button, 2200);
  assert.equal((await state()).cur, 'fish');
  assert.equal(await page.locator('.alb-page').count(), 0);
  assert.deepEqual((await state()).replay, { cur: 'yarn', step: 0, got: 2, after: 17 });

  // Same first step must rebuild its things and clear old speech as well.
  const revision = (await state()).revision;
  assert.equal(await replay('fish'), true);
  assert.ok((await state()).revision > revision);
  assert.equal((await page.evaluate(() => window.__kotoTales.things())).length, 2);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => window.__kotoTales.go());
    await page.waitForTimeout(250);
  }
  await page.waitForFunction(() => window.__kotoTales.state.step === 1);
  await page.evaluate(() => window.__kotoTales.go());
  await page.waitForFunction(() => window.__kotoTales.state.actors === 1);
  // Suspend a real live thief; switching must remove it without a reward.
  const coins = (await save()).coins;
  const monsters = await page.evaluate(() => window.__koto.state.monsters);
  await replay('treasure');
  assert.equal((await save()).coins, coins);
  assert.ok(await page.evaluate(() => window.__koto.state.monsters) < monsters);
  assert.deepEqual((await state()).replay, { cur: 'yarn', step: 0, got: 2, after: 17 });

  // Save in the middle of a replay and recover both cursors on a full page reload.
  await finish();
  await save();
  await page.reload();
  await waitPlaying();
  assert.equal((await state()).cur, 'treasure');
  assert.equal((await state()).step, 1);
  assert.equal((await state()).replay.got, 2);
  await finish();
  assert.equal((await state()).cur, 'yarn');
  assert.equal((await state()).got, 2);

  // Run every completed card through the real completion path, checking reward conservation.
  // Pause simulation so proximity steps cannot race the explicit finishStep calls below.
  await page.evaluate(() => window.__kotoTales.album());
  const possessions = (s) => ({ kit: s.kit, inv: s.inv, artifacts: s.artifacts, companions: s.companions, found: s.found, done: s.tales.done, weather: s.weather });
  const baseline = await save();
  for (const t of cards.filter((t) => t.id !== 'yarn')) {
    assert.equal(await replay(t.id), true, t.id);
    for (let i = 0; i < t.steps; i++) await finish();
    assert.equal((await state()).cur, 'yarn', t.id + ' resume');
    assert.equal((await state()).got, 2, t.id + ' partial progress');
  }
  const after = await save();
  assert.deepEqual(possessions(after), possessions(baseline), 'No repeated unique rewards, pages or unlocks');
  assert.equal(after.coins - baseline.coins, 5 * (cards.length - 1));
  assert.equal(after.tales.after, 17);

  // Complete the last original card, then it too becomes replayable. No active original remains.
  await finish();
  await finish();
  assert.equal((await state()).cur, null);
  await replay('yarn');
  await finish();
  await finish();
  assert.equal((await state()).cur, null);
  assert.equal((await state()).replay, null);
  assert.equal((await state()).done.length, cards.length);

  await page.getByRole('button', { name: 'Закрити альбом', exact: true }).click();
  // An already standing tent must not auto-complete a replay's building lesson.
  await page.evaluate(() => window.__kotoKit.give('tent', true));
  await page.waitForFunction(() => window.__kotoKit.state.placed.some((b) => b.id === 'tent'));
  await page.evaluate(() => {
    window.__kotoTales.replay('fish');
    window.__kotoTales.finishStep();
    window.__kotoTales.finishStep();
  });
  await page.waitForTimeout(800);
  assert.equal((await state()).step, 2, 'Standing buildings must not skip replay placement');
  const placed = await page.evaluate(() => window.__kotoKit.state.placed.length);
  await page.evaluate(() => window.__kotoKit.pick('tent'));
  await page.waitForTimeout(250);
  await page.evaluate(() => window.__kotoKit.place());
  await page.waitForFunction((n) => window.__kotoKit.state.placed.length > n, placed);
  assert.equal((await state()).step, 3, 'A real new placement completes the replay step');
  await finish();

  // A real defence wave must leave when a different replay starts.
  await replay('dog');
  await page.waitForFunction(() => window.__kotoTales.state.actors > 0);
  const withWave = await page.evaluate(() => window.__koto.state.monsters);
  await replay('treasure');
  assert.ok(await page.evaluate(() => window.__koto.state.monsters) < withWave);

  // Exercise the actual power network and lighthouse off→on observer, including a lit tower.
  await replay('light');
  await page.evaluate(() => window.__kotoTales.go());
  await page.waitForFunction(() => window.__kotoLandmarks.shown.length > 0);
  const source = await page.evaluate(async () => {
    const { Vector3 } = await import('/node_modules/three/build/three.module.js');
    const { addSite, offView } = await import('/src/systems/power.ts');
    const l = window.__kotoLandmarks.near().find((l) => window.__kotoLandmarks.shown.some((t) => t.id === l.id));
    const socket = new Vector3(0.9, 0.8, 1.15).applyAxisAngle(new Vector3(0, 1, 0), l.yaw).add(new Vector3(l.x + 1.5, l.y, l.z + 1.5));
    const site = { key: 'replay-check-source', socket, card: { give: 100, reach: 8 }, charge: 0, view: offView() };
    window.replayCheckSource = site;
    addSite(site);
    return l.id;
  });
  await page.waitForFunction(() => window.__kotoTales.state.cur === null);
  assert.ok((await save()).lit.includes(source));
  await replay('light');
  await page.waitForTimeout(800);
  assert.equal((await state()).cur, 'light', 'Old powered tower cannot finish immediately');
  await page.evaluate(async () => (await import('/src/systems/power.ts')).removeSite('replay-check-source'));
  await page.waitForFunction((id) => window.__kotoLandmarks.shown.some((t) => t.id === id && !t.on), source);
  await page.evaluate(async () => (await import('/src/systems/power.ts')).addSite(window.replayCheckSource));
  await page.waitForFunction(() => window.__kotoTales.state.cur === null);
  assert.equal((await save()).lit.filter((id) => id === source).length, 1, 'Discovery stays unique');
  assert.deepEqual(errors, []);
  console.log(`REPLAY OK: ${cards.length} tales, migration, UI holds, thief/wave cleanup, reload, reward and progress conservation, actual placement and lighthouse reconnection; four screen sizes.`);
} finally {
  await browser.close();
  await server.close();
}
