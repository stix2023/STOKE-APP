import { html, money, day, date, phone, track, api, ApiError, toast, wire, oops } from './lib.js';

/* ---- What this phone remembers ---- */
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
let code = read('code'); let home = read('home'); let denied = false; let online = true;
let draft = read('draft', { items: [], note: '' });
const outbox = () => read('outbox', []);

const main = document.getElementById('main'); const top = document.getElementById('top');
const STOPS = ['Sent', 'Price', 'Buying', 'On the way', 'Arrived'];
const AT = { new: 0, quoted: 1, accepted: 1, paid: 2, bought: 2, shipped: 3, arrived: 4, collected: 5 };
const SAYS = {
  new: 'We’re working out the price', quoted: 'Price ready. Please check it', accepted: 'Waiting for your payment', paid: 'Paid. We’re buying your goods',
  bought: 'Bought. Waiting to leave Honiara', shipped: 'On the way', arrived: 'Arrived. Ready to collect', collected: 'Collected', cancelled: 'Cancelled',
};
const ask = (path, body) => api(`/api/shop${path}`, { body, headers: { authorization: `Bearer ${code}` } });

/* ---- Talking to Honiara, with or without signal ---- */
function keepOrder(o) { const i = home.orders.findIndex((x) => x.id === o.id); if (i < 0) home.orders.unshift(o); else home.orders[i] = o; write('home', home); }
function queue(kind, path, body, label) { write('outbox', [...outbox(), { id: newId(), shop: home.shop.id, kind, path, body, label }]); }
const waiting = (path) => outbox().some((x) => x.path === path && !x.error);

let sending = false;
async function flush() {
  if (sending || !home) return; sending = true;
  try {
    for (const job of outbox()) {
      if (job.error || job.shop !== home.shop.id) continue;
      const done = (error) => write('outbox', outbox().flatMap((x) => (x.id !== job.id ? [x] : error ? [{ ...x, error }] : [])));
      try { keepOrder(await ask(job.path, job.body)); done(); } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        if ([0, 401, 429].includes(e.status) || e.status >= 500) throw e; // try again later
        done(e.message);
      }
    }
  } finally { sending = false; }
}
let syncing = false;
async function sync() {
  if (!code || syncing) return; syncing = true;
  try {
    if (home) await flush();
    const h = await ask('/home');
    if (home && home.shop.id !== h.shop.id) { draft = { items: [], note: '' }; write('draft', null); }
    home = h; write('home', home); denied = false; online = true;
    if (outbox().some((x) => !x.error && x.shop === home.shop.id)) await flush();
  } catch (e) { if (e.status === 401) denied = true; else if (e instanceof ApiError) online = false; else console.error(e); } finally { syncing = false; }
  refresh();
}
/** Redraws, unless that would wipe something being filled in. */
function refresh() { if (route().startsWith('/new') || main.querySelector('form[data-dirty]')) drawTop(); else draw(); }

/* ---- Pages ---- */
const route = () => (location.hash.startsWith('#/') ? location.hash.slice(1) : '/');
function drawTop() {
  document.title = home?.business ?? 'Order from Honiara';
  top.innerHTML = html`<div class="bar"><a class="brand" href="#/">${home?.business ?? 'Order from Honiara'}</a>
    ${home?.phone && html`<a class="call" href="tel:+${phone(home.phone)}">Call us</a>`}</div>
    ${code && home && !online && html`<p class="offline">No signal. You can still write orders; they’ll send later.</p>`}`;
}
function draw() {
  drawTop();
  if (!code || denied || !home) return drawSignIn();
  const [, page, id] = route().split('/');
  if (page === 'new') drawNew(); else if (page === 'order') drawOrder(Number(id)); else drawHome();
}
function drawSignIn() {
  main.innerHTML = code && !home && !denied && !online
    ? html`<h1>No signal yet</h1><p>Your code is saved. We’ll sign you in as soon as there’s a connection.</p><button data-do="retry">Try again</button>`
    : code && !home && !denied ? html`<p class="quiet">Signing in…</p>`
      : html`<h1>Order goods from Honiara</h1><p>${denied ? 'That code isn’t right, or it has been replaced. Check it, or ask us for a new one.' : 'Open the link we sent you, or type your shop’s code here.'}</p>
      <form data-do="signin"><label>Shop code<input name="code" required autocomplete="off" autocapitalize="characters" placeholder="ABCD-EFGH-JKLM" class="code"></label><button>Sign in</button></form>`;
}
function drawHome() {
  const jobs = outbox().filter((x) => x.shop === home.shop.id); const live = (o) => !['collected', 'cancelled'].includes(o.status) || o.owed;
  const card = (o) => html`<a class="tag" href="#/order/${o.id}"><span class="tag-top"><b>#${o.no}</b><span>${day(o.created)}</span></span>
    <strong>${waiting(`/orders/${o.id}/accept`) ? 'Accepted. Will send when there’s signal' : SAYS[o.status]}</strong>
    <span class="quiet">${o.items.slice(0, 3).map((i) => `${i.qty} × ${i.name}`).join(', ')}${o.items.length > 3 ? ` and ${o.items.length - 3} more` : ''}</span>
    ${o.status !== 'cancelled' && track(STOPS, AT[o.status])}</a>`;
  const now = home.orders.filter(live); const old = home.orders.filter((o) => !live(o));
  main.innerHTML = html`<h1>${home.shop.name}</h1>
    <a class="button big" href="#/new">${draft.items.length ? 'Finish your order' : 'New order'}</a>
    ${jobs.map((j) => (j.error
    ? html`<div class="notice bad"><p><b>${j.label} wasn’t sent.</b> ${j.error}</p><div class="row">${j.kind === 'order' && html`<button data-do="reopen" data-id="${j.id}">Change it</button>`}<button class="soft" data-do="drop" data-id="${j.id}">Remove</button></div></div>`
    : html`<div class="notice"><p><b>${j.label}</b> is saved on this phone. It will send when there’s signal.</p></div>`))}
    ${now.length > 0 && html`<h2>Your orders</h2>${now.map(card)}`}
    ${!home.orders.length && !jobs.length && html`<p class="quiet">No orders yet. Choose what you need, and we’ll send you the price before you pay anything.</p>`}
    ${old.length > 0 && html`<details><summary>Past orders (${old.length})</summary>${old.map(card)}</details>`}`;
}

const key = (i) => (i.product_id ? `p${i.product_id}` : `c${i.name}`);
const qtyOf = (k) => draft.items.find((i) => key(i) === k)?.qty ?? 0;
const saveDraft = () => write('draft', draft);
const stepper = (k, name) => html`<span class="step" data-k="${k}"><button data-do="less" aria-label="One less ${name}" ${qtyOf(k) ? '' : html`hidden`}>−</button><input inputmode="numeric" maxlength="4" aria-label="How many ${name}" value="${qtyOf(k) || ''}" placeholder="0"><button data-do="more" aria-label="One more ${name}">+</button></span>`;
function drawNew() {
  const groups = Map.groupBy ? Map.groupBy(home.products, (p) => p.category) : home.products.reduce((m, p) => m.set(p.category, [...(m.get(p.category) ?? []), p]), new Map());
  const extra = draft.items.filter((i) => !i.product_id || !home.products.some((p) => p.id === i.product_id));
  main.innerHTML = html`<a class="back" href="#/">Back</a><h1>What do you need?</h1>
    <label>Find an item<input id="find" type="search" placeholder="Rice, soap, nails" autocomplete="off"></label>
    <div id="list">${[...groups].map(([g, ps]) => html`<section><h2>${g}</h2>${ps.map((p) => html`<div class="line" data-name="${`${p.name} ${p.unit}`.toLowerCase()}"><span><b>${p.name}</b><small>${p.unit}${p.price != null ? `${p.unit ? ', ' : ''}about ${money(p.price)}` : ''}</small></span>${stepper(`p${p.id}`, p.name)}</div>`)}</section>`)}</div>
    <section><h2>Not on the list?</h2>${extra.map((i) => html`<div class="line"><span><b>${i.name}</b><small>${i.unit}</small></span>${stepper(key(i), i.name)}</div>`)}
      <form data-do="extra" class="extra"><label>Item, with size or brand<input name="name" required maxlength="100" placeholder="Fishing line, 50 lb"></label><label>How many<input name="qty" required inputmode="numeric" maxlength="4"></label><button class="soft">Add</button></form></section>
    <label>Note for us (optional)<textarea id="note" maxlength="1000" rows="3" placeholder="Which boat, brand you prefer, date you need it">${draft.note}</textarea></label>
    <div class="send"><button class="big" data-do="send"></button><small>You’ll see the full price before you pay.</small></div>`;
  drawCount();
}
function drawCount() { const n = draft.items.length; const b = main.querySelector('[data-do=send]'); b.disabled = !n; b.textContent = n ? `Send order (${n} ${n === 1 ? 'item' : 'items'})` : 'Choose items first'; }
function setQty(el, n) {
  const box = el.closest('.step'); const k = box.dataset.k; n = Math.min(9999, Math.max(0, n || 0));
  const i = draft.items.find((x) => key(x) === k);
  if (i) i.qty = n; else if (n) { const p = home.products.find((x) => `p${x.id}` === k); draft.items.push(p ? { product_id: p.id, name: p.name, unit: p.unit, qty: n } : { name: k.slice(1), unit: '', qty: n }); }
  draft.items = draft.items.filter((x) => x.qty); saveDraft();
  if (el.tagName !== 'INPUT') box.querySelector('input').value = n || ''; box.querySelector('[data-do=less]').hidden = !n; drawCount();
}

function drawOrder(id) {
  const o = home.orders.find((x) => x.id === id); if (!o) { main.innerHTML = html`<a class="back" href="#/">Back</a><p>That order isn’t here.</p>`; return; }
  const path = `/orders/${id}`; const s = o.shipment; const priced = o.total != null && o.status !== 'cancelled';
  main.innerHTML = html`<a class="back" href="#/">Back</a><h1>Order #${o.no}</h1><p class="lead">${SAYS[o.status]}</p>${o.status !== 'cancelled' && track(STOPS, AT[o.status])}
    ${s && ['bought', 'shipped', 'arrived'].includes(o.status) && html`<p class="notice"><b>${s.carrier}</b> to ${s.destination}. ${s.departed_at ? `Left Honiara ${day(s.departed_at)}` : `Leaves Honiara ${date(s.departs)}`}.</p>`}
    ${o.quote_note && priced && html`<p class="notice">${o.quote_note}</p>`}
    <table class="sum"><tbody>${o.items.map((i) => html`<tr><td>${i.got ?? i.qty} × ${i.name}<small>${i.unit}${i.got != null && i.got < i.qty ? `${i.unit ? '. ' : ''}You asked for ${i.qty}; we could get ${i.got}` : ''}</small></td><td>${priced && money((i.got ?? i.qty) * i.price)}</td></tr>`)}</tbody>
      ${priced && html`<tfoot><tr><td>Freight</td><td>${money(o.freight)}</td></tr><tr><td>Our fee</td><td>${money(o.fee)}</td></tr>${o.credit > 0 && html`<tr><td>Credit</td><td>${money(-o.credit)}</td></tr>`}<tr class="total"><td>Total (SBD)</td><td>${money(o.total)}</td></tr>${o.paid > 0 && html`<tr><td>You’ve paid</td><td>${money(o.paid)}</td></tr>`}</tfoot>`}</table>
    ${o.owed > 0 && html`<p class="notice"><b>We owe you ${money(o.owed)}.</b> We’ll refund it, or you can use it on another order.</p>`}
    ${o.status === 'quoted' && (waiting(`${path}/accept`) ? html`<p class="notice">You accepted ${money(o.total)}. It will send when there’s signal.</p>`
    : html`<button class="big" data-do="accept" data-id="${id}">Accept ${money(o.total)}</button><p class="quiet">Want something changed? Call us first.</p>`)}
    ${o.status === 'accepted' && html`<div class="notice pay"><b>Please pay ${money(o.due)}</b><p class="keep">${home.payInfo || 'Call us to arrange payment.'}</p><p>Give your order number, #${o.no}. We buy your goods once the payment is in.</p></div>`}
    ${['shipped', 'arrived'].includes(o.status) && (waiting(`${path}/receive`) ? html`<p class="notice">Your answer is saved. It will send when there’s signal.</p>`
    : html`<form data-do="receive" data-id="${id}"><h2>Have you collected it?</h2><p>Count what arrived in good order.</p>${o.items.filter((i) => i.got).map((i) => html`<label class="line"><span><b>${i.name}</b><small>We sent ${i.got}</small></span><input class="n" name="i${i.id}" inputmode="numeric" maxlength="4" required value="${i.got}"></label>`)}
      <label>Anything missing or damaged?<textarea name="note" rows="2" maxlength="1000"></textarea></label><button class="big">Yes, I’ve collected it</button></form>`)}
    ${o.problem && html`<p class="notice ${o.problem_open ? 'bad' : ''}"><b>${o.problem_open ? 'Problem reported.' : 'You told us:'}</b> ${o.problem}${o.problem_open ? '. We’ll contact you to settle it.' : ''}</p>`}
    ${o.note && html`<p class="quiet">Your note: ${o.note}</p>`}
    ${['new', 'quoted'].includes(o.status) && !waiting(`${path}/accept`) && html`<button class="link" data-do="cancel" data-id="${id}">Cancel this order</button>`}`;
}

/* ---- What the buttons do ---- */
async function sendQueued(sent, saved) {
  await flush().then(() => { online = true; }).catch((e) => { if (!(e instanceof ApiError)) throw e; if (e.status === 401) denied = true; else online = false; });
  const left = outbox().filter((x) => x.shop === home.shop.id); const failed = left.find((x) => x.error);
  toast(failed ? failed.error : left.length ? saved : sent, Boolean(failed));
}
const whole = (s) => { if (!/^\d{1,4}$/.test(String(s).trim())) throw oops('Use whole numbers only'); return Number(s); };
wire({
  signin(f) { code = f.code.value.toUpperCase().replace(/[^0-9A-Z]/g, ''); if (home) { home = null; write('home', null); } write('code', code); denied = false; online = true; draw(); return sync(); },
  retry() { online = true; draw(); return sync(); },
  less(b) { setQty(b, qtyOf(b.closest('.step').dataset.k) - 1); },
  more(b) { setQty(b, qtyOf(b.closest('.step').dataset.k) + 1); },
  extra(f) {
    const name = f.name.value.trim(); const n = whole(f.qty.value); if (!name || !n) throw oops('Say what the item is and how many');
    const same = draft.items.find((i) => key(i) === `c${name}`); if (same) same.qty = n; else draft.items.push({ name, unit: '', qty: n });
    saveDraft(); const y = scrollY; drawNew(); scrollTo(0, y); toast(`Added ${n} × ${name}`);
  },
  async send() {
    if (!draft.items.length) return;
    queue('order', '/orders', { client_id: newId(), items: draft.items, note: draft.note }, `Order for ${draft.items.length} ${draft.items.length === 1 ? 'item' : 'items'}`);
    draft = { items: [], note: '' }; saveDraft();
    const b = main.querySelector('[data-do=send]'); b.disabled = true; b.textContent = 'Sending…';
    await sendQueued('Order sent. We’ll come back with the price.', 'No signal. Your order is saved and will send later.');
    history.replaceState(null, '', '#/'); draw(); scrollTo(0, 0);
  },
  reopen(b) { const j = outbox().find((x) => x.id === b.dataset.id); draft = { items: j.body.items, note: j.body.note }; saveDraft(); write('outbox', outbox().filter((x) => x.id !== j.id)); location.hash = '#/new'; },
  drop(b) { write('outbox', outbox().filter((x) => x.id !== b.dataset.id)); draw(); },
  async accept(b) {
    const o = home.orders.find((x) => x.id === Number(b.dataset.id)); b.disabled = true;
    queue('accept', `/orders/${o.id}/accept`, { version: o.version }, `Accepting order #${o.no}`);
    await sendQueued('Accepted. See how to pay below.', 'No signal. Your answer is saved and will send later.'); draw(); sync();
  },
  async receive(f) {
    const o = home.orders.find((x) => x.id === Number(f.dataset.id));
    const items = o.items.filter((i) => i.got).map((i) => { const received = whole(f[`i${i.id}`].value); if (received > i.got) throw oops(`We sent ${i.got} of ${i.name}. Use the note if more arrived.`); return { id: i.id, received }; });
    queue('receive', `/orders/${o.id}/receive`, { items, note: f.note.value }, `Collecting order #${o.no}`);
    await sendQueued('Thank you. That’s recorded.', 'No signal. Your answer is saved and will send later.'); draw();
  },
  async cancel(b) { if (!confirm('Cancel this order?')) return; keepOrder(await ask(`/orders/${b.dataset.id}/cancel`, {})); toast('Order cancelled'); draw(); },
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.closest('.step')) { t.value = t.value.replace(/\D/g, ''); setQty(t, Number(t.value)); } else if (t.id === 'note') { draft.note = t.value; saveDraft(); } else if (t.id === 'find') {
    const q = t.value.trim().toLowerCase();
    for (const s of document.querySelectorAll('#list section')) { let any = false; for (const l of s.querySelectorAll('.line')) { l.hidden = !l.dataset.name.includes(q); any ||= !l.hidden; } s.hidden = !any; }
  } else if (t.form) t.form.dataset.dirty = '1';
});

/* ---- Start ---- */
function takeCode() { // a private link looks like  site/#ABCDEFGHJKLM
  const h = decodeURIComponent(location.hash.slice(1)); if (!h || h.startsWith('/')) return false;
  const c = h.toUpperCase().replace(/[^0-9A-Z]/g, ''); history.replaceState(null, '', '/#/');
  if (c.length === 12 && c !== code) { code = c; write('code', c); home = null; write('home', null); denied = false; }
  return true;
}
addEventListener('hashchange', () => { const fromLink = takeCode(); draw(); scrollTo(0, 0); if (fromLink || route() === '/') sync(); });
addEventListener('online', sync); document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden) sync(); }, 60000);
takeCode(); draw(); sync();
navigator.serviceWorker?.register('/sw.js').catch(() => {});
