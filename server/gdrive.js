// Google Drive without a script: the person signs in on Google's own page with a short code (OAuth for limited-input
// devices), and Stoke may then use only the files it made itself (the drive.file permission).
// Offers the same actions as public/google/Code.gs, so link.js can use either.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as D from './db.js';
import { bad } from './notes.js';
import { clock } from './time.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file'; const OAUTH = 'https://oauth2.googleapis.com'; const API = 'https://www.googleapis.com/drive/v3'; const UP = 'https://www.googleapis.com/upload/drive/v3'; const FOLDER = 'application/vnd.google-apps.folder'; const KEEP_BACKUPS = 14;
export const net = { fetch: (...a) => fetch(...a), wait: (ms) => new Promise((r) => setTimeout(r, ms)) };

/* ---- The app's own registration with Google. Not tied to anyone's account. ---- */
const file = path.resolve(import.meta.dirname, '..', 'google-client.json');
export function client() {
  const own = D.getRaw('gclient'); if (own) return own; if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) return { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET };
  try { let c = JSON.parse(fs.readFileSync(file, 'utf8')); const g = c.installed || c.web; if (g) c = { id: g.client_id, secret: g.client_secret }; return c.id && c.secret ? { id: c.id, secret: c.secret } : null; } catch { return null; }
}
async function post(url, body) {
  let r; try { r = await net.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(30000) }); } catch { throw bad('Can’t reach Google. Check your internet connection.', 502); }
  return { status: r.status, d: await r.json().catch(() => ({})) };
}
const askCode = (c) => post(`${OAUTH}/device/code`, { client_id: c.id, scope: SCOPE });
/** Saves the registration after checking that Google knows it. */
export async function setClient({ id, secret }) {
  id = String(id || '').trim(); secret = String(secret || '').trim(); if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) throw bad('That client ID doesn’t look right. It ends with .apps.googleusercontent.com'); if (secret.length < 10 || /\s/.test(secret)) throw bad('That client secret doesn’t look right. Copy it again from Google.');
  const { status, d } = await askCode({ id }); if (status !== 200) throw bad(d.error === 'invalid_client' ? 'Google doesn’t accept that client ID. Check that you chose “TVs and Limited Input devices” as the type.' : `Google said: ${d.error_description || d.error || status}`);
  // A made-up code shows whether the secret belongs to the ID, without signing anyone in.
  const t = await post(`${OAUTH}/token`, { client_id: id, client_secret: secret, device_code: d.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }); if (t.d.error === 'invalid_client') throw bad('That client secret doesn’t match the client ID. Copy both again from Google.');
  D.setRaw('gclient', { id, secret });
}

/* ---- Signing in ---- */
let flow = null;
export const cancel = () => { if (flow) flow.off = true; flow = null; };
/** Starts signing in. `done(link)` runs once the person has said yes. */
export async function signIn(done) {
  const c = client(); if (!c) throw bad('Google sign-in hasn’t been set up yet'); cancel(); const { status, d } = await askCode(c); if (status !== 200 || !d.device_code) throw bad(`Google said: ${d.error_description || d.error || status}`, 502);
  const f = flow = { code: d.user_code, url: /^https:\/\/(www\.)?google\.com\//.test(d.verification_url) ? d.verification_url : 'https://www.google.com/device', until: clock.now() + (d.expires_in || 1800) * 1000, state: 'waiting', every: Math.max(5, d.interval || 5) * 1000 };
  f.task = (async () => {
    while (!f.off) {
      await net.wait(f.every); if (f.off) return; if (clock.now() > f.until) { f.state = 'error'; f.error = 'That code has expired. Start again to get a new one.'; return; }
      let r; try { r = await post(`${OAUTH}/token`, { client_id: c.id, client_secret: c.secret, device_code: d.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }); } catch { continue; } // offline for a moment
      const e = r.d.error; if (e === 'authorization_pending') continue; if (e === 'slow_down') { f.every += 5000; continue; } if (f.off) return;
      if (e) { f.state = 'error'; f.error = e === 'access_denied' ? 'Google sign-in was cancelled.' : e === 'expired_token' || e === 'invalid_grant' ? 'That code has expired. Start again to get a new one.' : `Google said: ${r.d.error_description || e}`; return; }
      if (!String(r.d.scope || '').split(' ').includes(SCOPE)) { f.state = 'error'; f.error = 'Stoke needs permission for its own files in your Drive. Sign in again and tick that box.'; return; }
      if (!r.d.refresh_token) { f.state = 'error'; f.error = 'Google didn’t finish signing you in. Try again.'; return; }
      f.state = 'connecting'; try { await done({ drive: { refresh: r.d.refresh_token, id: c.id, secret: c.secret } }); f.state = 'done'; } catch (x) { f.state = 'error'; f.error = x.message; } return;
    }
  })();
  return progress();
}
export const progress = () => (flow ? { state: flow.state, code: flow.code, url: flow.url, error: flow.error || null } : { state: 'none' });
export const finished = () => flow?.task;

/* ---- Talking to Drive ---- */
const tokens = new Map(); const places = new Map(); export const forget = () => { tokens.clear(); places.clear(); };
async function token(l, again) {
  const k = l.drive.refresh; const have = tokens.get(k); if (have && !again && have.until > clock.now() + 60000) return have.t;
  const { status, d } = await post(`${OAUTH}/token`, { client_id: l.drive.id, client_secret: l.drive.secret, refresh_token: k, grant_type: 'refresh_token' });
  if (d.error === 'invalid_grant') throw Object.assign(bad('Google has signed Stoke out. Disconnect below, then sign in again. Your cards are safe.', 401), { signedOut: true, status: 502 }); if (!d.access_token) throw bad(`Google said: ${d.error_description || d.error || status}`, 502);
  tokens.set(k, { t: d.access_token, until: clock.now() + (d.expires_in || 3600) * 1000 }); return d.access_token;
}
async function req(l, url, { method = 'GET', body, headers = {}, raw = false } = {}) {
  let fresh = false; for (let i = 0; ; i++) {
    const t = await token(l, fresh); let r; try { r = await net.fetch(url, { method, body, headers: { Authorization: `Bearer ${t}`, ...headers }, signal: AbortSignal.timeout(180000) }); } catch (e) { if (i < 1 && method === 'GET') continue; throw bad(e.name === 'TimeoutError' ? 'Google took too long to answer. Try again in a few minutes.' : 'Can’t reach Google. Check your internet connection.', 502); }
    if (r.ok) return raw ? r : r.status === 204 ? {} : r.json(); const d = await r.json().catch(() => ({})); const why = d.error?.errors?.[0]?.reason || ''; if (r.status === 401 && !fresh) { fresh = true; continue; }
    if ((r.status === 429 || r.status >= 500 || /rateLimitExceeded/i.test(why)) && i < 4) { await net.wait(1000 * 2 ** i); continue; }
    throw Object.assign(bad(why === 'storageQuotaExceeded' ? 'Your Google Drive is full, so Stoke can’t save to it. Free up some space and try again.' : why === 'accessNotConfigured' ? 'The Google Drive API isn’t switched on for this app yet. Turn it on in Google Cloud, wait a few minutes and try again.' : `Google said: ${d.error?.message || `error ${r.status}`}`, 502), { http: r.status });
  }
}
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
async function find(l, q, fields = 'id,name,createdTime,size,md5Checksum,appProperties') { const out = []; let page = ''; do { const p = new URLSearchParams({ q: `${q} and trashed=false`, fields: `nextPageToken,files(${fields})`, pageSize: '1000', spaces: 'drive' }); if (page) p.set('pageToken', page); const d = await req(l, `${API}/files?${p}`); out.push(...(d.files || [])); page = d.nextPageToken; } while (page); return out; }
const oldest = (a) => a.sort((x, y) => (x.createdTime < y.createdTime ? -1 : x.createdTime > y.createdTime ? 1 : x.id < y.id ? -1 : 1));
/** Finds one of Stoke's folders by its hidden label, so renaming or moving it in Drive does no harm. */
async function folder(l, key, name, parent) {
  const k = `${l.drive.refresh}/${key}`; if (places.has(k)) return places.get(k); const look = async () => oldest(await find(l, `mimeType='${FOLDER}' and appProperties has { key='stoke' and value='${key}' }`))[0]?.id; let id = await look();
  if (!id) { await req(l, `${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, appProperties: { stoke: key }, ...(parent && { parents: [parent] }) }) }); id = await look(); } // look again: two devices may have made one at once
  if (!id) throw bad('Google Drive is still catching up. Try again in a minute.', 503); places.set(k, id); return id;
}
const root = (l) => folder(l, 'root', 'Stoke'); const sub = async (l, key, name) => folder(l, key, name, await root(l)); const SYNC = (l) => sub(l, 'sync', 'Sync data (do not edit)'); const MEDIA = (l) => sub(l, 'media', 'Media'); const BACKUPS = (l) => sub(l, 'backups', 'Backups');
async function upload(l, parent, name, data, appProperties) {
  const meta = { name, parents: [parent], ...(appProperties && { appProperties }) }; const fields = 'id,createdTime,md5Checksum'; let f;
  if (data.length < 4e6) { const b = `stoke${crypto.randomBytes(12).toString('hex')}`; f = await req(l, `${UP}/files?uploadType=multipart&fields=${fields}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body: Buffer.concat([Buffer.from(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/octet-stream\r\n\r\n`), data, Buffer.from(`\r\n--${b}--`)]) }); }
  else { const r = await req(l, `${UP}/files?uploadType=resumable&fields=${fields}`, { method: 'POST', raw: true, headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/octet-stream', 'X-Upload-Content-Length': String(data.length) }, body: JSON.stringify(meta) }); const to = r.headers.get('location'); if (!to || new URL(to).host !== 'www.googleapis.com') throw bad('Google didn’t accept the upload. Try again.', 502); f = await req(l, to, { method: 'PUT', body: data }); }
  if (f.md5Checksum && f.md5Checksum !== crypto.createHash('md5').update(data).digest('hex')) { await drop(l, f.id); throw bad('The upload to Google Drive was damaged on the way. Try again.', 502); } return f;
}
const drop = (l, id) => req(l, `${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch((e) => { if (e.http !== 404) throw e; });
const read = async (l, id) => Buffer.from(await (await req(l, `${API}/files/${encodeURIComponent(id)}?alt=media`, { raw: true })).arrayBuffer());

/** Every copy is a new file with a number. If two devices make the same number at once, the first one made counts. */
const copies = async (l) => (await find(l, `'${await SYNC(l)}' in parents`)).map((f) => ({ ...f, rev: Number(f.appProperties?.rev) || 0 })).filter((f) => f.rev > 0);
const newest = (a) => { const rev = Math.max(0, ...a.map((f) => f.rev)); return rev ? oldest(a.filter((f) => f.rev === rev))[0] : null; };
const state = (f, o = {}) => ({ rev: f?.rev || 0, tag: f?.id || null, epoch: f?.appProperties.epoch || null, schema: Number(f?.appProperties.schema || 1), ...o });
const ACTIONS = {
  hello: async (l) => { const a = await req(l, `${API}/about?fields=user(emailAddress)`); await root(l); return { email: a.user?.emailAddress || 'your Google account' }; },
  status: async (l) => state(newest(await copies(l))),
  pull: async (l) => { const f = newest(await copies(l)); return f ? state(f, { data: (await read(l, f.id)).toString('base64'), hash: f.appProperties.hash }) : state(null, { data: null }); },
  push: async (l, q) => {
    const now = newest(await copies(l)); if ((now?.rev || 0) !== q.base || (q.tag && now && now.id !== q.tag)) return state(now, { conflict: true });
    const mine = await upload(l, await SYNC(l), `copy-${q.base + 1}.db.gz`, Buffer.from(q.data, 'base64'), { rev: String(q.base + 1), epoch: q.epoch, schema: String(q.schema), hash: q.hash }); const all = await copies(l); const top = newest(all);
    if (top && top.id !== mine.id) { await drop(l, mine.id); return state(top, { conflict: true }); }
    for (const f of all) if (f.rev < q.base) await drop(l, f.id).catch(() => {}); // the previous copy stays, for a device that is reading it now
    return { rev: q.base + 1, tag: mine.id, epoch: q.epoch, schema: q.schema };
  },
  reminders: async () => ({}),
  mediaList: async (l) => ({ names: (await find(l, `'${await MEDIA(l)}' in parents`, 'name')).map((f) => f.name) }),
  mediaPut: async (l, q) => { const to = await MEDIA(l); for (const x of q.files) await upload(l, to, x.name, Buffer.from(x.data, 'base64')); return { ok: true }; },
  mediaGet: async (l, q) => { const p = await MEDIA(l); const out = []; let total = 0; const by = new Map((await find(l, `'${p}' in parents`, 'id,name')).map((f) => [f.name, f.id])); for (const n of q.names) if (by.has(n)) { const b = await read(l, by.get(n)); out.push({ name: n, data: b.toString('base64') }); if ((total += b.length) > 8e6) break; } return { files: out }; },
  backup: async (l, q) => { const p = await BACKUPS(l); const same = await find(l, `'${p}' in parents and name='${esc(q.name)}'`); await upload(l, p, q.name, Buffer.from(q.data, 'base64')); for (const f of same) await drop(l, f.id); const all = oldest(await find(l, `'${p}' in parents`)).reverse(); for (const f of all.slice(KEEP_BACKUPS)) await drop(l, f.id); return { ok: true }; },
  backups: async (l) => ({ backups: oldest(await find(l, `'${await BACKUPS(l)}' in parents`)).reverse().map((f) => ({ id: f.id, name: f.name, size: Number(f.size || 0), at: Date.parse(f.createdTime) })) }),
  backupGet: async (l, q) => { if (!(await ACTIONS.backups(l)).backups.some((b) => b.id === q.id)) throw bad('That backup is no longer in your Drive', 404); return { data: (await read(l, q.id)).toString('base64') }; },
  testEmail: async () => { throw bad('Emails aren’t available with Google sign-in'); },
};
/** Folders deleted by hand in Drive are made again, once. */
export async function call(action, body, l) { try { return await ACTIONS[action](l, body); } catch (e) { if (e.http !== 404 || !places.size) throw e; places.clear(); return ACTIONS[action](l, body); } }
