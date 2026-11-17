/**
 * npm run preview -- <monster|companion|building|item|artifact> <id>
 *
 * A picture of one new thing for the owner and Льоша to look at before it goes in: rendered by
 * tools/preview/preview.html in Playwright's headless shell (the game's own models and skin), saved
 * to design-lab/new/<id>.png (git-excluded). It renders the source files as they are now (a fresh
 * Vite server each run). Monsters and companions stand twice: still (left) and mid-step (right); a
 * cream 1-block brick beside them shows the scale. Needs `npx playwright install chromium-headless-shell`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { findShell } from '../lib/shell.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// optional flags: --out=<name> (the picture's name), --tick=<json> (merged into a building's tick),
// --cam=game (the game's own steep view); kind `row` stands the comma-listed part ids side by side
const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return [a.slice(2, i < 0 ? undefined : i), i < 0 ? '1' : a.slice(i + 1)]; }));
const [kind, id] = args.filter((a) => !a.startsWith('--'));
if (!kind || !id) {
  console.error('usage: npm run preview -- <monster|companion|building|item|artifact|row> <id> [--out=<name>] [--tick=<json>] [--cam=game]');
  process.exit(1);
}
const outDir = path.join(root, 'design-lab/new');
const out = path.join(outDir, `${opt.out ?? id}.png`);
const extra = (opt.tick ? `&tick=${encodeURIComponent(opt.tick)}` : '') + (opt.cam ? `&cam=${encodeURIComponent(opt.cam)}` : '');

const server = await createServer({ root, configFile: false, logLevel: 'error', optimizeDeps: { entries: ['tools/preview/preview.html'] }, server: { port: 5292, strictPort: false, host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ executablePath: findShell(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.resolvedUrls.local[0]}tools/preview/preview.html?kind=${kind}&id=${encodeURIComponent(id)}${extra}`);
  await page.waitForFunction(() => document.title === 'done' || false, null, { timeout: 60000 }).catch(() => undefined);
  if (errors.length) throw new Error(`preview page: ${errors.join('; ')}`);
  fs.mkdirSync(outDir, { recursive: true });
  await page.locator('canvas').screenshot({ path: out });
  console.log(path.relative(root, out));
} finally {
  await browser.close();
  await server.close();
}
