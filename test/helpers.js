import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import * as D from '../server/db.js'; import { clock } from '../server/time.js';
export const T0 = Date.UTC(2026, 0, 10, 12); // noon, UTC
export function fresh(settings = {}, later = 0) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stoke-test-')); clock.t = T0 + later; clock.now = () => clock.t; D.open(dir);
  D.setRaw('app', { tz: 'UTC', ...settings }); process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true })); return dir;
}
export const nt = (name) => D.get('SELECT id FROM notetypes WHERE name=?', name).id;
export const days = (n) => { clock.t += n * 86400000; };
export const mins = (n) => { clock.t += n * 60000; };
