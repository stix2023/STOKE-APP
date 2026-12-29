// The copy of Stoke that Android's own backup picks up (see android/res/xml/backup.xml). Android could catch the live
// database halfway through a change, so it is only ever given this finished file. It holds no passwords or keys.
import fs from 'node:fs';
import path from 'node:path';
import * as D from './db.js';
import { backupZip } from './app.js';
import { clock } from './time.js';

export const LIMIT = 22e6; // Android refuses more than 25 MB for an app
const folder = () => path.join(D.dir(), '..', 'auto'); const file = () => path.join(folder(), 'stoke.zip');
export const hasCopy = () => fs.existsSync(file()); export const readCopy = () => fs.readFileSync(file());
/** A copy that can't be used is set aside rather than replaced by the next one. */
export const setAside = () => fs.renameSync(file(), path.join(D.dir(), `unreadable-copy-${clock.now()}.zip`));
const on = () => D.getRaw('phonebackup')?.on !== false; const note = (o) => D.setRaw('phonebackup', { ...D.getRaw('phonebackup'), ...o });
const mark = () => { const r = D.get('SELECT coalesce(max(at),0) a, count(*) c FROM sync_log'); return `${r.a}/${r.c}`; };
export const copyState = () => { const s = D.getRaw('phonebackup') || {}; return { on: on(), at: s.at || null, media: s.media || 'included' }; };
export function useCopies(yes) { note({ on: yes, mark: null, at: null }); if (yes) keepCopy(); else fs.rmSync(file(), { force: true }); }
/** Makes a new copy if anything changed since the last one. */
export function keepCopy() {
  if (!on() || !D.get('SELECT 1 x FROM notes')) return false; const m = mark(); const s = D.getRaw('phonebackup') || {}; if (s.mark === m && (hasCopy() || s.media === 'too big')) return false;
  const pics = fs.readdirSync(D.mediaDir()).reduce((a, f) => a + fs.statSync(path.join(D.mediaDir(), f)).size, 0); let media = pics < LIMIT ? 'included' : 'left out'; let z = backupZip({ media: media === 'included' }); if (z.length > LIMIT && media === 'included') { media = 'left out'; z = backupZip({ media: false }); }
  if (z.length > LIMIT) { fs.rmSync(file(), { force: true }); note({ mark: m, at: null, media: 'too big' }); return false; }
  fs.mkdirSync(folder(), { recursive: true }); const tmp = path.join(D.dir(), 'auto.new'); fs.writeFileSync(tmp, z); fs.renameSync(tmp, file()); note({ mark: m, at: clock.now(), media }); return true;
}
