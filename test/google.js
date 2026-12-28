// Runs the real Google script against stand-ins for Google's services.
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { clock } from '../server/time.js';
export const URL_ = 'https://script.google.com/macros/s/TEST/exec';
export function google(now = () => clock.now()) {
  const g = { props: {}, mail: [], triggers: [], items: new Map(), down: false, calls: [] }; let n = 0; const iter = (a) => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; };
  const blob = (b) => ({ getBytes: () => b, getDataAsString: () => b.toString() });
  const file = (parent, name, data) => { const o = { id: `f${++n}`, name, data: Buffer.from(data), trashed: false, parent, at: now() + n }; Object.assign(o, { getId: () => o.id, getName: () => o.name, getSize: () => o.data.length, getBlob: () => blob(o.data), setContent: (t) => { o.data = Buffer.from(t); }, setTrashed: (t) => { o.trashed = t; }, getDateCreated: () => ({ getTime: () => o.at }), isTrashed: () => o.trashed }); g.items.set(o.id, o); return o; };
  const folder = (parent, name) => { const o = { id: `d${++n}`, name, trashed: false, isTrashed: () => o.trashed, getId: () => o.id, createFolder: (x) => folder(o.id, x), createFile: (a, t) => (typeof a === 'string' ? file(o.id, a, t) : file(o.id, a.name, a.data)) }; const files = () => [...g.items.values()].filter((f) => f.parent === o.id && f.data && !f.trashed); o.getFiles = () => iter(files()); o.getFilesByName = (x) => iter(files().filter((f) => f.name === x)); g.items.set(o.id, o); return o; };
  const byId = (id) => { const o = g.items.get(id); if (!o) throw new Error('No item with the given ID could be found'); return o; };
  const ctx = vm.createContext({ console, JSON, Date: class extends Date { static now() { return now(); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => g.props[k] ?? null, setProperty: (k, v) => { if (typeof v !== 'string' || v.length > 9000) throw new Error('Property too large'); g.props[k] = v; }, setProperties: (o) => Object.assign(g.props, o), deleteProperty: (k) => { delete g.props[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, DriveApp: { createFolder: (x) => folder(null, x), getFolderById: byId, getFileById: byId },
    MailApp: { sendEmail: (m) => g.mail.push(m) }, Session: { getEffectiveUser: () => ({ getEmail: () => 'me@example.com' }) }, ScriptApp: { getService: () => ({ getUrl: () => URL_ }), getProjectTriggers: () => g.triggers.map((f) => ({ getHandlerFunction: () => f })), newTrigger: (f) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => g.triggers.push(f) }) }) }) },
    Utilities: { base64Decode: (s) => Buffer.from(s, 'base64'), base64Encode: (b) => Buffer.from(b).toString('base64'), newBlob: (data, _, name) => ({ data, name }) }, ContentService: { MimeType: {}, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) }, HtmlService: { createHtmlOutput: (t) => t } });
  vm.runInContext(fs.readFileSync(path.join(import.meta.dirname, '../public/google/Code.gs'), 'utf8'), ctx); g.run = (f) => vm.runInContext(`${f}()`, ctx);
  g.fetch = async (_url, o) => { if (g.down) throw new Error('offline'); const q = JSON.parse(o.body); g.calls.push(q.action); await g.pause?.(q.action); ctx.__b = o.body; const r = vm.runInContext('doPost({ postData: { contents: __b } }).t', ctx); return { status: 200, text: async () => r }; };
  return g;
}
