// Shared by the shop page and the operator pages.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const put = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => ESC[c]));
/** Everything placed inside is escaped, unless it came from html`` itself. */
export const html = (parts, ...vals) => new Safe(parts.reduce((s, p, i) => s + put(vals[i - 1]) + p));

export const money = (c) => (c == null ? '' : `${c < 0 ? '−' : ''}$${(Math.abs(c) / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const plain = (c) => (c == null ? '' : (c / 100).toFixed(2).replace(/\.00$/, ''));
/** "1,200.50" → 120050. null if empty; NaN if it isn't an amount. */
export function toCents(s) {
  const t = String(s ?? '').replace(/[$,\s]/g, ''); if (!t) return null;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
}
const TZ = 'Pacific/Guadalcanal';
export const day = (ms) => new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: TZ });
export const time = (ms) => new Date(ms).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ });
export const date = (iso) => new Date(`${iso}T00:00Z`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const today = () => new Date(Date.now() + 11 * 36e5).toISOString().slice(0, 10);
export const showCode = (c) => c.match(/.{1,4}/g).join('-');
/** Local numbers (5 or 7 digits) get Solomon Islands' 677 in front. */
export function phone(s) { const d = String(s ?? '').replace(/\D/g, '').replace(/^00/, ''); return d.length === 5 || d.length === 7 ? `677${d}` : d; }

/** The journey from Honiara to the shop, as a line of stops. */
export function track(stops, at) {
  return html`<ol class="track">${stops.map((s, i) => html`<li class="${i < at ? 'done' : i === at ? 'now' : ''}" ${i === at ? html`aria-current="step"` : ''}><span>${s}</span></li>`)}</ol>`;
}

export class ApiError extends Error { constructor(m, status) { super(m); this.status = status; } }
export async function api(url, { body, headers } = {}) {
  let r;
  try {
    r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { ...(body && { 'content-type': 'application/json' }), ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(40000) });
  } catch { throw new ApiError('No signal. Try again when you have a connection.', 0); }
  const data = await r.json().catch(() => null);
  if (!r.ok || data === null) throw new ApiError(data?.error ?? 'The service isn’t answering. Try again soon.', r.ok ? 502 : r.status);
  return data;
}

let timer;
export function toast(message, isError) {
  const t = document.getElementById('toast'); t.textContent = message; t.className = isError ? 'show error' : 'show';
  clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, isError ? 7000 : 3500);
}

/** Buttons and forms name what they do with data-do. Each runs once at a time, and errors are shown. */
export function wire(actions, onError) {
  const go = async (el, e) => {
    if (el.dataset.busy) return; el.dataset.busy = '1';
    try { await actions[el.dataset.do](el, e); } catch (err) { if (!(err instanceof ApiError || err.plain)) console.error(err); if (!onError?.(err)) toast(err.message, true); } finally { delete el.dataset.busy; }
  };
  document.addEventListener('click', (e) => { const el = e.target.closest('button[data-do]'); if (el) go(el, e); });
  document.addEventListener('submit', (e) => { const el = e.target.closest('form[data-do]'); if (el) { e.preventDefault(); go(el, e); } });
}
export const oops = (m) => Object.assign(new Error(m), { plain: true });
export const formData = (f) => Object.fromEntries(new FormData(f));
