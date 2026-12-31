// Starts a real Stoke with a few cards, and opens it at phone size in Chromium.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '../..'); const PASSWORD = 'only-for-tests';
export const shots = path.join(root, 'test/browser/shots');
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

/** `t` is the test: everything is closed and deleted when it ends. */
export async function stoke(t, { settings = {}, cards = 12, theme = 'light', reducedMotion = 'no-preference' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stoke-browser-')); const port = await freePort(); const url = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: root, env: { ...process.env, DATA_DIR: dir, PORT: port, HOST: '127.0.0.1', APP_PASSWORD: PASSWORD }, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = new Promise((res) => server.once('exit', res)); let browser;
  const stop = async () => { server.kill('SIGKILL'); await exited; };
  t.after(async () => { await browser?.close(); await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  await new Promise((res, rej) => { server.stdout.on('data', (d) => { if (String(d).includes('Stoke is running')) res(); }); exited.then(() => rej(new Error('Stoke stopped before it was ready'))); });
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: theme, reducedMotion, serviceWorkers: 'block', baseURL: url });
  const api = async (p, data, method = data ? 'POST' : 'GET') => { const r = await context.request.fetch(`/api${p}`, { method, data }); if (!r.ok()) throw new Error(`${p}: ${await r.text()}`); return r.json(); };
  await api('/login', { password: PASSWORD }); await api('/settings', { welcomed: true, toured: true, tz: 'UTC', goal: 50, factsOn: false, ...settings }, 'PUT');
  const did = (await api('/decks', { name: 'Biology' })).id; const basic = (await api('/notetypes')).find((n) => n.name === 'Basic').id;
  for (let i = 1; i <= cards; i++) await api('/notes', { ntid: basic, did, fields: { Front: `Question ${i}`, Back: `Answer ${i}` } });
  const page = await context.newPage(); page.setDefaultTimeout(10000); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => { try { localStorage.setItem('asked', '1'); } catch { /* not a page yet */ } });
  const open = async (hash) => { await page.goto(`/#/${hash}`); await page.locator('#main .view').waitFor(); };
  return { page, api, did, errors, open, stop };
}
/** Drags a finger from the middle of the card. `hold` leaves it down. */
export async function drag(page, dx, { steps = 8, hold = false, dy = 0 } = {}) {
  const b = await page.locator('.card-host:not([inert])').boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const cdp = await page.context().newCDPSession(page); const send = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: k === null ? [] : [{ x: x + dx * k, y: y + dy * k }] });
  await send('touchStart', 0); for (let i = 1; i <= steps; i++) { await send('touchMove', i / steps); await page.waitForTimeout(16); } if (!hold) await send('touchEnd', null); return () => send('touchEnd', null);
}
export const left = async (page) => parseInt(await page.locator('.prog b').textContent(), 10);
export const question = (page) => page.evaluate(() => document.querySelector('.card-host:not([inert])').shadowRoot.textContent.match(/Question \d+/)?.[0]);
/** Notes, frame by frame, what is on the stage. */
export const watch = (page) => page.evaluate(() => { window.seen = []; const t0 = performance.now(); const tick = () => { const n = performance.now() - t0; seen.push({ t: n, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, cards: [...document.querySelectorAll('.stage>.card-host')].map((c) => ({ q: c.shadowRoot.textContent.match(/Question \d+/)?.[0], x: new DOMMatrix(getComputedStyle(c).transform).m41, inert: c.inert })) }); if (n < 1500) requestAnimationFrame(tick); }; tick(); });
export const seen = async (page) => { await page.waitForFunction(() => seen.at(-1).t >= 1500); return page.evaluate(() => seen); };
export const reveal = async (page) => { await page.getByRole('button', { name: /Show answer/ }).click(); await page.waitForTimeout(350); };
