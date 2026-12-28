export const $ = (id) => document.getElementById(id);
/** Builds elements with text only, so nothing from a judgment or the AI is ever treated as HTML. */
export function el(tag, props = {}, ...kids) { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'class') n.className = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); n.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== '')); return n; }
export async function api(method, url, body) {
  const raw = body instanceof Blob; let r;
  try { r = await fetch(url, { method, headers: body && !raw ? { 'Content-Type': 'application/json' } : {}, body: raw ? body : body && JSON.stringify(body) }); } catch { throw new Error('Can’t reach the site. Check your connection and try again.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { status: r.status }); return j;
}
export const when = (d) => d.length === 4 ? d : new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const sampleTag = () => el('span', { class: 'tag sample' }, 'Made-up sample');
