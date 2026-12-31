/**
 * Веріті, played by a script (DESIGN.md «Giants»): by day a ball in its glade that only giggles
 * (shots bounce, nothing hurts), lanterns placed by day still crack its armour; at night it stands
 * up into the tall giant, the grin opens and shots into it hurt; at dawn it curls up again keeping
 * its wounds; beaten, the next giant is the lake monster (or the Eater) and after that Веріті again.
 * Pictures go to design-lab/verity/.   node tools/check/verity.mjs
 */
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { findShell } from '../lib/shell.mjs';
import fs from 'node:fs/promises';

await fs.mkdir('design-lab/verity', { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 5298, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: findShell(), headless: true, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'swiftshader'}`, '--enable-unsafe-swiftshader', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const fail = (m) => {
  throw Error(m);
};
const boss = (f, arg) => page.evaluate(f, arg);
const state = () => boss(() => window.__kotoBoss.state);
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  try {
    await page.screenshot({ path: `design-lab/verity/${name}.png`, timeout: 60000 });
  } catch {
    console.log(`  (no picture for ${name})`);
  }
};
const log = (m) => console.log(`✓ ${m}`);

try {
  // a day in Веріті's glade; the boss card is already seen so it does not pause the game
  await page.goto(base + '?autostart=1&fresh=1&boss=verity&time=0.25&hud=0');
  await page.waitForFunction(() => window.__koto?.state.playing && window.__kotoBoss?.state.alive, {}, { timeout: 180000 });
  await boss(() => window.__kotoBoss.seen());
  await boss(() => window.__kotoBoss.near(7));
  await wait(1500);
  let s = await state();
  if (s.kind !== 'verity') fail(`kind ${s.kind}`);
  if (!s.ball) fail('not a ball by day');
  log(`by day a ball at ${s.pos}, hp ${s.hp}/${s.maxHp}`);
  await shot('1-day-ball');

  // shots bounce off the ball
  const r = await boss(() => window.__kotoBoss.hit(5));
  s = await state();
  if (r !== 'bounce' || s.hp !== s.maxHp) fail(`a shot at the ball: ${r}, hp ${s.hp}`);
  log('a shot at the ball bounces');

  // three lanterns by day crack its armour
  for (const [dx, dz] of [[1, 0], [-1, 1], [0, -2]]) await boss(([dx, dz]) => window.__kotoBoss.lantern(dx, dz), [dx, dz]);
  await wait(300);
  s = await state();
  if (s.armored || s.baits !== 3) fail(`lanterns by day: armored ${s.armored}, baits ${s.baits}`);
  if (s.mouthOpen) fail('the ball opened a mouth');
  log('three lanterns by day break the armour; the ball keeps its mouth shut');

  // night: it stands up
  await boss(() => window.__kotoBoss.time(0.78));
  await wait(2500);
  s = await state();
  if (s.ball) fail('still a ball at night');
  log('at night it stands up');
  await boss(() => window.__kotoBoss.near(8));
  await wait(800);
  await shot('2-night-giant');
  await boss(() => window.__kotoBoss.open());
  await wait(600);
  await shot('3-night-grin');
  const hp0 = (await state()).hp;
  const hr = await boss(() => window.__kotoBoss.hit(4));
  s = await state();
  if (hr !== 'hurt' || s.hp !== hp0 - 4) fail(`a shot into the grin: ${hr}, hp ${hp0} → ${s.hp}`);
  log(`a shot into the open grin hurts (hp ${hp0} → ${s.hp})`);

  // dawn: a ball again, the wounds stay
  await boss(() => window.__kotoBoss.time(0.97));
  await wait(2500);
  const d = await state();
  if (!d.ball || d.hp !== s.hp || d.mouthOpen) fail(`dawn: ball ${d.ball}, hp ${d.hp}, mouth ${d.mouthOpen}`);
  log('at dawn it curls up again, keeping its wounds');

  // the next night it is beaten
  await boss(() => window.__kotoBoss.time(0.78));
  await wait(2500);
  for (let i = 0; i < 40 && (await state()).alive; i++) await boss(() => window.__kotoBoss.hit(5));
  s = await state();
  if (s.alive || s.defeatedDay === null) fail('not beaten');
  log('beaten at night');
  await wait(4000);

  // three days later the lake monster comes (or the Eater, with no lake in reach); then Веріті again
  await boss(() => window.__kotoBoss.days(3));
  await page.waitForFunction(() => window.__kotoBoss.state.alive, {}, { timeout: 240000 }).catch(() => {});
  s = await state();
  if (!s.alive || s.kind === 'verity') fail(`after Веріті: ${JSON.stringify(s)}`);
  log(`after Веріті comes ${s.kind} (levels ${JSON.stringify(s.levels)})`);
  await boss(() => window.__kotoBoss.beat());
  if ((await state()).alive) fail('the other giant was not beaten');
  await page.waitForFunction(() => window.__kotoBoss.state.crumbling === false, {}, { timeout: 240000 }).catch(() => {});
  await boss(() => window.__kotoBoss.days(3));
  await page.waitForFunction(() => window.__kotoBoss.state.alive, {}, { timeout: 240000 }).catch(() => {});
  s = await state();
  if (s.kind !== 'verity' || s.levels.verity !== 2) fail(`after the other giant: ${s.kind}, levels ${JSON.stringify(s.levels)}`);
  log('and after it Веріті again, a level higher');

  if (errors.length) fail(`page errors:\n${errors.join('\n')}`);
  console.log('Веріті: all good');
} catch (e) {
  console.error(String(e));
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
