import { html, money, plain, toCents, day, time, date, today, phone, showCode, track, api, toast, wire, oops, formData } from './lib.js?staff';

const main = document.getElementById('main'); const top = document.getElementById('top');
const get = (p) => api(`/api/staff${p}`); const post = (p, body = {}) => api(`/api/staff${p}`, { body });
const PROVINCES = ['Central', 'Choiseul', 'Guadalcanal', 'Isabel', 'Makira-Ulawa', 'Malaita', 'Rennell and Bellona', 'Temotu', 'Western'];
const STAGES = [
  ['new', 'New', 'Send a price'], ['quoted', 'Quoted', 'Waiting for the shop to accept'], ['accepted', 'Awaiting payment', 'Record the money when it comes'], ['paid', 'Paid', 'Buy the goods'],
  ['bought', 'Bought', 'Put on a shipment'], ['shipped', 'On the way', 'Mark when it arrives'], ['arrived', 'Arrived', 'Waiting for the shop to collect'], ['collected', 'Collected', ''],
];
const NAMES = STAGES.map((s) => s[1]); const nameOf = (s) => STAGES.find((x) => x[0] === s)?.[1] ?? 'Cancelled';
const options = (list, now) => list.map((v) => html`<option ${v === now && html`selected`}>${v}</option>`);
const amount = (s, label, empty) => { const c = toCents(s); if (c === null && empty !== undefined) return empty; if (c === null || Number.isNaN(c)) throw oops(`${label}: enter an amount like 250 or 99.50`); return c; };
const whole = (s, label) => { if (!/^\d{1,4}$/.test(String(s).trim())) throw oops(`${label}: use a whole number`); return Number(s); };
let conf; let current; // settings, and the record the page is showing

/* ---- Frame ---- */
const NAV = [['', 'Orders'], ['buy', 'To buy'], ['shipments', 'Shipments'], ['shops', 'Shops'], ['products', 'Products'], ['money', 'Money'], ['settings', 'Settings']];
const parts = () => location.hash.replace(/^#\/?/, '').split('/');
function frame(page) {
  const on = { order: '', new: '', history: '', shipment: 'shipments', shop: 'shops' }[page] ?? page;
  top.innerHTML = html`<div class="bar"><b class="brand">${conf.business}</b><a class="button" href="#/new">New order</a></div><nav>${NAV.map(([p, n]) => html`<a href="#/${p}" ${p === on && html`aria-current="page"`}>${n}</a>`)}</nav>`;
}
let drawing = 0;
async function draw() {
  const turn = ++drawing; const [page, id] = parts();
  try {
    conf ??= await get('/settings');
    const out = await (PAGES[page] ?? PAGES[''])(id); if (turn !== drawing) return;
    frame(PAGES[page] ? page : ''); main.innerHTML = out; if (page === 'order') quoteSums();
  } catch (e) {
    if (e.status === 401) return signInPage(); if (turn !== drawing) return;
    main.innerHTML = html`<h1>That didn’t load</h1><p>${e.message}</p><button data-do="redraw">Try again</button>`; if (!e.status && e.status !== 0) console.error(e);
  }
}
function signInPage() { top.innerHTML = ''; main.innerHTML = html`<form class="signin" data-do="login"><h1>Honiara desk</h1><label>Password<input type="password" name="password" required autocomplete="current-password" autofocus></label><button>Sign in</button></form>`; }

/* ---- Messages to shops ---- */
function message(o) {
  const n = `#${o.no}`; const link = `${location.origin}/#${o.shop.code}`; const s = o.shipment;
  const say = {
    new: `We have your order ${n} and are working out the price.`,
    quoted: `Order ${n} comes to ${money(o.total)}, with freight and our fee. Check and accept it here: ${link} or reply YES.`,
    accepted: `Please pay ${money(o.due)} for order ${n}. ${conf.payInfo}`.trim(),
    paid: `Payment received for order ${n}, thank you. We are buying your goods now.`,
    bought: `Your goods for order ${n} are bought and packed.${s ? ` They leave on ${s.carrier} on ${date(s.departs)}.` : ''}`,
    shipped: `Order ${n} has left Honiara${s ? ` on ${s.carrier}, going to ${s.destination}` : ''}. Please tell us when you collect it: ${link}`,
    arrived: `Order ${n} has arrived${o.shop.landing ? ` at ${o.shop.landing}` : ''}. Please check it and tell us what you got: ${link}`,
    collected: o.owed ? `We owe you ${money(o.owed)} on order ${n}. We can refund it, or take it off your next order.` : `Thank you for order ${n}. Order again any time: ${link}`,
    cancelled: `Order ${n} is cancelled.${o.owed ? ` We owe you ${money(o.owed)}.` : ''}`,
  }[o.status];
  return `${conf.business}: ${say}`;
}
const sendBox = (text, to) => html`<div class="send-box"><textarea rows="4" aria-label="Message">${text}</textarea><div class="row">${to && html`<button class="soft" data-do="sms" data-to="${phone(to)}">SMS</button><button class="soft" data-do="whatsapp" data-to="${phone(to)}">WhatsApp</button>`}<button class="soft" data-do="copy">Copy</button></div>${!to && html`<small>No phone number saved for this shop.</small>`}</div>`;

/* ---- Pages ---- */
const flag = (o) => html`${o.problem_open ? html`<em class="flag bad">Problem reported</em>` : ''}${o.owed > 0 && html`<em class="flag">Owe them ${money(o.owed)}</em>`}${o.due > 0 && o.status !== 'accepted' && html`<em class="flag">${money(o.due)} due</em>`}`;
const card = (o) => html`<a class="tag" href="#/order/${o.id}"><span class="tag-top"><b>#${o.no}</b><span>${day(o.created)}</span></span><strong>${o.shop.name}</strong><span class="quiet">${o.shop.place}, ${o.items.length} ${o.items.length === 1 ? 'item' : 'items'}${o.total ? `, ${money(o.total)}` : ''}</span>${flag(o)}</a>`;
const PAGES = {
  async ''() {
    const os = await get('/board'); const settle = os.filter((o) => ['collected', 'cancelled'].includes(o.status));
    const col = (name, hint, list) => html`<section class="col ${list.length ? '' : 'none'}"><h2>${name} <span>${list.length}</span></h2>${list.length > 0 && html`<p class="quiet">${hint}</p>`}${list.map(card)}</section>`;
    return html`<div class="head"><h1>Orders</h1><a href="#/history">All orders</a></div>${!os.length && html`<p>Nothing under way. <a href="#/shops">Add a shop</a> and send it its link, or <a href="#/new">enter an order</a> yourself.</p>`}
      <div class="board">${settle.length > 0 && col('To settle', 'A problem, or money still owed', settle)}${STAGES.slice(0, 7).map(([k, n, hint]) => col(n, hint, os.filter((o) => o.status === k).reverse()))}</div>`;
  },
  async history() {
    const os = await get('/orders');
    return html`<h1>All orders</h1><label>Find by shop, place or number<input type="search" data-filter></label><table class="list"><thead><tr><th>Order</th><th>Shop</th><th>Stage</th><th class="r">Total</th></tr></thead><tbody>${os.map((o) => html`<tr data-text="${`#${o.no} ${o.shop.name} ${o.shop.place}`.toLowerCase()}"><td><a href="#/order/${o.id}">#${o.no}</a><small>${day(o.created)}</small></td><td>${o.shop.name}<small>${o.shop.place}</small></td><td>${nameOf(o.status)}${flag(o)}</td><td class="r">${money(o.total)}</td></tr>`)}</tbody></table>`;
  },
  async new(shopId) {
    const [shops, products] = await Promise.all([get('/shops'), get('/products')]); const live = shops.filter((s) => s.active);
    if (!live.length) return html`<h1>New order</h1><p>First, <a href="#/shop/new">add the shop</a> it’s for.</p>`;
    return html`<h1>New order</h1><p>For shops that call or text you their list.</p><form data-do="createOrder" class="panel"><label>Shop<select name="shop_id" required><option value="">Choose</option>${live.map((s) => html`<option value="${s.id}" ${s.id === Number(shopId) && html`selected`}>${s.name}, ${s.place}</option>`)}</select></label>
      <datalist id="products">${products.filter((p) => p.active).map((p) => html`<option value="${p.unit ? `${p.name}, ${p.unit}` : p.name}">`)}</datalist>
      <div id="rows">${[1, 2, 3].map(() => pickRow())}</div><button type="button" class="soft" data-do="addPick">Add a line</button>
      <label>Note<textarea name="note" rows="2" maxlength="1000"></textarea></label><button>Save order</button></form>`;
  },
  async order(id) {
    const o = current = await get(`/orders/${id}`); const s = o.shipment; const at = STAGES.findIndex((x) => x[0] === o.status);
    const ships = o.status === 'bought' ? (await get('/shipments')).filter((x) => x.status === 'planned') : []; const priced = o.total !== null && o.status !== 'cancelled';
    return html`<div class="head"><h1>#${o.no} <a href="#/shop/${o.shop_id}">${o.shop.name}</a></h1><span class="quiet">${[o.shop.place, o.shop.province].filter(Boolean).join(', ')}</span></div>
    ${o.status === 'cancelled' ? html`<p class="notice"><b>Cancelled.</b> ${o.reason}</p>` : track(NAMES, at)}
    <div class="two"><div>${o.problem_open ? html`<form class="panel hot" data-do="resolve"><h2>The shop reported a problem</h2><p>${o.problem}</p><label>Credit to give them ($)<input name="credit" inputmode="decimal" placeholder="0"></label><label>How it was settled<input name="note" maxlength="300"></label><button>Mark as settled</button></form>` : ''}
      ${nextStep(o, ships)}
      ${o.note && html`<p class="notice"><b>Shop’s note:</b> ${o.note}</p>`}
      ${priced && html`<section class="panel"><h2>Quote and goods</h2><table class="list"><thead><tr><th>Item</th><th class="r">Charged</th><th class="r">You paid</th></tr></thead><tbody>${o.items.map((i) => html`<tr><td>${i.got ?? i.qty} × ${i.name}<small>${i.unit}${i.got !== null && i.got < i.qty ? ` (asked for ${i.qty})` : ''}${i.received !== null && i.received < i.got ? ` (${i.received} received)` : ''}</small></td><td class="r">${money((i.got ?? i.qty) * i.price)}</td><td class="r">${money(i.cost)}</td></tr>`)}</tbody><tfoot><tr><td>Freight</td><td class="r">${money(o.freight)}</td><td></td></tr><tr><td>Your fee</td><td class="r">${money(o.fee)}</td><td></td></tr>${o.credit > 0 && html`<tr><td>Credit given</td><td class="r">${money(-o.credit)}</td><td></td></tr>`}<tr class="total"><td>Total</td><td class="r">${money(o.total)}</td><td></td></tr></tfoot></table>
        ${['quoted', 'accepted'].includes(o.status) && !o.paid && html`<details><summary>Change the quote</summary>${quoteForm(o)}</details>`}${o.status === 'bought' && html`<details><summary>Correct what you bought</summary>${buyForm(o)}</details>`}</section>`}</div>
    <div>${(o.payments.length > 0 || o.owed > 0) && html`<section class="panel"><h2>Money</h2><table class="list"><tbody>${o.payments.map((p) => html`<tr><td>${p.method === 'Credit' ? 'Credit' : p.amount < 0 ? 'Refund' : p.method}<small>${day(p.at)}${p.ref && `, ${p.ref}`}</small></td><td class="r">${money(p.amount)}</td><td class="r">${p.method !== 'Credit' && html`<button class="link" data-do="unpay" data-id="${p.id}" aria-label="Remove this entry of ${money(p.amount)}">Remove</button>`}</td></tr>`)}</tbody></table>
        ${o.owed > 0 && html`<form data-do="refund"><p><b>You owe this shop ${money(o.owed)}.</b> Refund it here, or use it on another of their orders.</p><label>Refund ($)<input name="amount" inputmode="decimal" value="${plain(o.owed)}" required></label>${methods()}<button class="soft">Record refund</button></form>`}${o.due > 0 && o.status !== 'accepted' && payForm(o)}</section>`}
      <section class="panel"><h2>Tell the shop</h2>${sendBox(message(o), o.shop.phone)}</section>
      <section class="panel"><h2>Shop</h2><p>${o.shop.contact || 'No contact name'}${o.shop.phone && html`<br><a href="tel:+${phone(o.shop.phone)}">${o.shop.phone}</a>`}${o.shop.landing && html`<br>${o.shop.landing}`}${s && html`<br><a href="#/shipment/${s.id}">${s.carrier}, ${s.departed_at ? `left ${day(s.departed_at)}` : `leaves ${date(s.departs)}`}</a>`}</p></section>
      <section class="panel"><h2>History</h2><ul class="log">${o.events.map((e) => html`<li><span>${e.text}</span><small>${time(e.at)}, ${e.who === 'shop' ? 'shop' : 'you'}</small></li>`)}</ul>${at < 5 && o.status !== 'cancelled' && html`<button class="link" data-do="cancelOrder">Cancel this order</button>`}</section></div></div>`;
  },
  async buy() {
    const l = await get('/shopping');
    return html`<h1>To buy</h1>${l.length ? html`<p>Everything on paid orders that you haven’t bought yet. Record what you got on each order.</p><table class="list"><thead><tr><th>Item</th><th class="r">Buy</th><th class="r">Quoted</th><th>For</th></tr></thead><tbody>${l.map((i) => html`<tr><td><b>${i.name}</b><small>${i.unit}</small></td><td class="r big-n">${i.qty}</td><td class="r">${money(i.budget)}</td><td>${i.orders.map((o) => html`<a class="for" href="#/order/${o.id}">${o.qty} for ${o.shop} #${o.no}</a>`)}</td></tr>`)}</tbody><tfoot><tr class="total"><td colspan="2">Total quoted</td><td class="r">${money(l.reduce((n, i) => n + i.budget, 0))}</td><td></td></tr></tfoot></table>` : html`<p>Nothing to buy. Orders show here once the shop has paid in full.</p>`}`;
  },
  async shipments() {
    const l = await get('/shipments');
    return html`<h1>Shipments</h1>${l.length > 0 && html`<table class="list"><thead><tr><th>Leaves</th><th>Carrier</th><th>To</th><th class="r">Orders</th><th>Status</th></tr></thead><tbody>${l.map((s) => html`<tr><td>${date(s.departs)}</td><td><a href="#/shipment/${s.id}">${s.carrier}</a><small>${s.mode}</small></td><td>${s.destination}</td><td class="r">${s.count}</td><td>${{ planned: 'Loading', departed: 'On the way', arrived: 'Arrived' }[s.status]}</td></tr>`)}</tbody></table>`}<section class="panel"><h2>New shipment</h2>${shipForm()}</section>`;
  },
  async shipment(id) {
    const s = current = await get(`/shipments/${id}`);
    return html`<div class="screen"><div class="head"><h1>${s.carrier} to ${s.destination}</h1><span class="quiet">${s.departed_at ? `Left ${day(s.departed_at)}` : `Leaves ${date(s.departs)}`}</span></div>
      <div class="row">${s.status === 'planned' && s.orders.length > 0 && html`<button data-do="depart">It has left Honiara</button>`}${s.status === 'departed' && html`<button data-do="arriveAll">Everything has arrived</button>${s.orders.every((o) => o.status === 'shipped') && html`<button class="soft" data-do="undoDepart">It hasn’t left yet</button>`}`}${s.orders.length > 0 && html`<button class="soft" data-do="print">Print packing list</button>`}</div>
      <section class="panel"><h2>On board</h2>${s.orders.length ? html`<table class="list"><tbody>${s.orders.map((o) => html`<tr><td><a href="#/order/${o.id}">#${o.no} ${o.shop.name}</a><small>${o.shop.landing || o.shop.place}</small></td><td>${nameOf(o.status)}</td><td class="r">${s.status === 'planned' ? html`<button class="link" data-do="unload" data-id="${o.id}">Take off</button>` : o.status === 'shipped' && html`<button class="link" data-do="arriveOne" data-id="${o.id}">Arrived</button>`}</td></tr>`)}</tbody></table>` : html`<p>Nothing loaded yet.</p>`}</section>
      ${s.status === 'planned' && html`<section class="panel"><h2>Ready to load</h2>${s.ready.length ? html`<table class="list"><tbody>${s.ready.map((o) => html`<tr><td><a href="#/order/${o.id}">#${o.no} ${o.shop.name}</a><small>${o.shop.landing || o.shop.place}</small></td><td class="r"><button class="soft" data-do="loadOne" data-id="${o.id}">Load</button></td></tr>`)}</tbody></table>` : html`<p>No bought orders are waiting.</p>`}</section>`}
      <details class="panel"><summary>Shipment details</summary>${shipForm(s)}</details></div>
      <div class="paper"><h1>Packing list: ${s.carrier} to ${s.destination}</h1><p>${s.mode}, ${date(s.departs)}${s.contact && `. ${s.contact}`}. From ${conf.business}${conf.phone && `, ${conf.phone}`}</p>${s.orders.map((o) => html`<section><h2>To: ${o.shop.name}, ${o.shop.landing || o.shop.place}</h2><p>Order #${o.no}. ${o.shop.contact} ${o.shop.phone}</p><table class="list"><tbody>${o.items.filter((i) => i.got).map((i) => html`<tr><td class="tick"></td><td>${i.got}</td><td>${i.name}${i.unit && `, ${i.unit}`}</td></tr>`)}</tbody></table><p class="sign">Received by: </p></section>`)}</div>`;
  },
  async shops() {
    const l = await get('/shops');
    return html`<div class="head"><h1>Shops</h1><a class="button" href="#/shop/new">Add a shop</a></div>${l.length ? html`<table class="list"><tbody>${l.map((s) => html`<tr><td><a href="#/shop/${s.id}">${s.name}</a><small>${[s.place, s.province].filter(Boolean).join(', ')}</small></td><td>${s.contact}<small>${s.phone}</small></td><td>${!s.active && 'Stopped'}</td></tr>`)}</tbody></table>` : html`<p>Add each business you partner with. You’ll get a private link to send them, so they can order from their phone.</p>`}`;
  },
  async shop(id) {
    if (id === 'new') { current = null; return html`<h1>Add a shop</h1><section class="panel">${shopForm()}</section>`; }
    const s = current = await get(`/shops/${id}`); const link = `${location.origin}/#${s.code}`;
    return html`<div class="head"><h1>${s.name}</h1><a class="button" href="#/new/${s.id}">Enter an order</a></div><div class="two"><div><section class="panel"><h2>Details</h2>${shopForm(s)}</section></div><div>
      <section class="panel"><h2>Their ordering link</h2><p>Only for this shop: anyone who has it can order as them. If the link won’t open, they can type the code <b class="nowrap">${showCode(s.code)}</b>.</p>${sendBox(`${conf.business}: order goods from Honiara on your phone. Your shop's private link: ${link} (or type code ${showCode(s.code)})`, s.phone)}<button class="link" data-do="newCode">Replace link and code</button></section>
      <section class="panel"><h2>Orders</h2>${s.orders.length ? s.orders.map((o) => html`<p><a href="#/order/${o.id}">#${o.no}</a> ${nameOf(o.status)}${o.total ? `, ${money(o.total)}` : ''} ${flag(o)}</p>`) : html`<p>None yet.</p>`}</section></div></div>`;
  },
  async products() {
    const l = await get('/products'); const groups = [...new Set(l.map((p) => p.category))];
    const row = (p) => html`<form class="prod" data-do="saveProduct" data-id="${p?.id ?? ''}"><label>Product<input name="name" required maxlength="100" value="${p?.name}"></label><label>Unit<input name="unit" maxlength="40" value="${p?.unit}" placeholder="20 kg bag"></label><label>Group<input name="category" maxlength="40" list="groups" value="${p?.category}"></label><label>Guide price ($)<input name="price" inputmode="decimal" value="${plain(p?.price)}"></label>${p && html`<label class="check"><input type="checkbox" name="active" ${p.active ? html`checked` : ""}>Show</label>`}<button class="${p ? 'soft' : ''}">${p ? 'Save' : 'Add'}</button></form>`;
    return html`<h1>Products</h1><p>Shops choose from this list. Guide prices show as “about”, and fill in your quotes. Leave the price empty if it changes often.</p><datalist id="groups">${groups.map((g) => html`<option value="${g}">`)}</datalist><section class="panel"><h2>Add a product</h2>${row()}</section>${groups.map((g) => html`<h2>${g}</h2>${l.filter((p) => p.category === g).map(row)}`)}`;
  },
  async money() {
    const m = await get('/money');
    return html`<h1>Money</h1><dl class="figures"><div><dt>Shops’ money you’re holding</dt><dd>${money(m.held)}</dd><small>Paid to you for goods not bought yet</small></div><div><dt>Shops owe you</dt><dd>${money(m.due)}</dd><small>Accepted but not fully paid</small></div><div><dt>You owe shops</dt><dd>${money(m.owed)}</dd><small>Refunds and credit</small></div></dl>
      ${m.shops.length > 0 && html`<h2>By shop</h2><table class="list"><thead><tr><th>Shop</th><th class="r">Owes you</th><th class="r">You owe</th></tr></thead><tbody>${m.shops.map((s) => html`<tr><td><a href="#/shop/${s.id}">${s.name}</a></td><td class="r">${s.due ? money(s.due) : ''}</td><td class="r">${s.owed ? money(s.owed) : ''}</td></tr>`)}</tbody></table>`}
      <h2>What you keep</h2>${m.months.length ? html`<div class="scroll"><table class="list"><thead><tr><th>Month</th><th class="r">Fees</th><th class="r">Goods</th><th class="r">Freight</th><th class="r">Credits</th><th class="r">You keep</th></tr></thead><tbody>${m.months.map((r) => html`<tr><td class="nowrap">${new Date(`${r.month}-01T00:00Z`).toLocaleDateString('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</td>${[r.fees, r.goods, r.freight, r.credits].map((n) => html`<td class="r">${money(n)}</td>`)}<td class="r"><b>${money(r.kept)}</b></td></tr>`)}</tbody></table></div><p class="quiet">Goods and freight show what you charged minus what you paid. Your own costs, such as transport around town, wages and tax, aren’t included.</p>` : html`<p>This fills in once a shop pays for an order.</p>`}`;
  },
  async settings() {
    conf = await get('/settings');
    return html`<h1>Settings</h1><form class="panel" data-do="saveSettings"><h2>Your business</h2><label>Business name<input name="business" required maxlength="60" value="${conf.business}"></label><label>Phone shops can call<input name="phone" type="tel" maxlength="40" value="${conf.phone}"></label><label>How shops should pay you<textarea name="payInfo" rows="4" maxlength="1000" placeholder="Bank, account name and number, or mobile money number">${conf.payInfo}</textarea></label><label>Your fee (% of goods)<input name="feePct" inputmode="decimal" required value="${conf.feePct}"></label><label>Smallest fee ($)<input name="feeMin" inputmode="decimal" value="${plain(conf.feeMin)}"></label><button>Save</button></form>
      <form class="panel" data-do="password"><h2>Password</h2><label>Current password<input type="password" name="old" required autocomplete="current-password"></label><label>New password, 10 characters or more<input type="password" name="password" required minlength="10" autocomplete="new-password"></label><button>Change password</button><small>This signs out every other device.</small></form>
      <section class="panel"><h2>Your data</h2><p>A copy is kept on the server every day. Download one now and then, and keep it somewhere else.</p><div class="row"><a class="button soft" href="/api/staff/backup" download>Download a copy</a><button class="soft" data-do="logout">Sign out</button></div></section>`;
  },
};

/* ---- Forms ---- */
const pickRow = () => html`<div class="pick"><label>Item<input name="item" list="products" maxlength="140"></label><label>How many<input name="qty" inputmode="numeric" maxlength="4"></label></div>`;
const methods = () => html`<label>How<select name="method">${options(['Bank transfer', 'Mobile money', 'Cash', 'Other'])}</select></label>`;
const quoteRow = (i, guide) => html`<div class="q" data-id="${i?.id ?? ''}"><label>Item<input name="name" required maxlength="100" value="${i?.name}"></label><label>Unit<input name="unit" maxlength="40" value="${i?.unit}"></label><label>Qty<input name="qty" required inputmode="numeric" maxlength="4" value="${i?.qty ?? 1}"></label><label>Price each<input name="price" required inputmode="decimal" value="${plain(i?.price ?? guide)}"></label><button type="button" class="link" data-do="dropRow" aria-label="Remove ${i?.name || 'this item'}">Remove</button></div>`;
const quoteForm = (o) => html`<form id="quote" data-do="quote"><div id="rows">${o.items.map((i) => quoteRow(i, o.guide.find((g) => g.id === i.product_id)?.price))}</div><button type="button" class="soft" data-do="addQuoteRow">Add an item</button>
  <div class="trio"><label>Freight ($)<input name="freight" required inputmode="decimal" value="${plain(o.freight)}"></label><label>Your fee ($)<input name="fee" required inputmode="decimal" value="${plain(o.fee)}" ${o.fee !== null && html`data-own="1"`}></label></div><label>Note to the shop<input name="note" maxlength="1000" value="${o.quote_note}"></label><p class="live" aria-live="polite"></p><button>${o.version ? 'Save the new quote' : 'Save quote'}</button></form>`;
const buyForm = (o) => html`<form data-do="buy">${o.items.map((i) => html`<div class="b" data-id="${i.id}"><span><b>${i.name}</b><small>${i.unit && `${i.unit}. `}Quoted ${money(i.qty * i.price)} for ${i.qty}</small></span><label>Got<input name="got" inputmode="numeric" maxlength="4" value="${i.got ?? i.qty}"></label><label>Paid in total ($)<input name="cost" inputmode="decimal" value="${i.got ? plain(i.cost) : ''}"></label></div>`)}<p class="quiet">Couldn’t get something? Put 0. Leave the amount empty for things you haven’t bought yet.</p><button>Save what you bought</button></form>`;
const payForm = (o) => html`<form data-do="pay"><label>Amount received ($)<input name="amount" required inputmode="decimal" value="${plain(o.due)}"></label>${methods()}<label>Reference<input name="ref" maxlength="100"></label><button>Record payment</button></form>${o.shopCredit > 0 && html`<button class="soft" data-do="credit">Use their ${money(o.shopCredit)} credit</button>`}`;
const shopForm = (s) => html`<form data-do="saveShop"><label>Shop or business name<input name="name" required maxlength="80" value="${s?.name}"></label><label>Contact person<input name="contact" maxlength="80" value="${s?.contact}"></label><label>Phone<input name="phone" type="tel" maxlength="40" value="${s?.phone}"></label><label>Village or town<input name="place" required maxlength="80" value="${s?.place}"></label><label>Province<select name="province"><option value="">Choose</option>${options(PROVINCES, s?.province)}</select></label><label>Nearest wharf or airstrip<input name="landing" maxlength="80" value="${s?.landing}"></label><label>Private notes<textarea name="notes" rows="3" maxlength="1000">${s?.notes}</textarea></label>${s && html`<label class="check"><input type="checkbox" name="active" ${s.active ? html`checked` : ""}>Can order</label>`}<button>${s ? 'Save' : 'Add shop'}</button></form>`;
const shipForm = (s) => html`<form data-do="saveShipment"><div class="trio"><label>By<select name="mode">${options(['Ship', 'Plane', 'Truck', 'Canoe'], s?.mode)}</select></label><label>Ship or carrier name<input name="carrier" required maxlength="80" value="${s?.carrier}"></label></div><div class="trio"><label>Going to<input name="destination" required maxlength="80" value="${s?.destination}"></label><label>Leaves<input name="departs" type="date" required value="${s?.departs ?? today()}"></label></div><div class="trio"><label>Agent or crew contact<input name="contact" maxlength="80" value="${s?.contact}"></label><label>Freight you pay ($)<input name="cost" inputmode="decimal" value="${s?.cost ? plain(s.cost) : ''}"></label></div><label>Note<input name="note" maxlength="1000" value="${s?.note}"></label><button>${s ? 'Save' : 'Add shipment'}</button></form>`;

function nextStep(o, ships) {
  const box = (title, body) => html`<section class="panel hot"><h2>${title}</h2>${body}</section>`;
  switch (o.status) {
    case 'new': return box('Next: send a price', quoteForm(o));
    case 'quoted': return box('Waiting for the shop to accept', html`<p>Send them the message, or if they agree by phone or text, accept for them.</p><button data-do="acceptFor">They agreed to ${money(o.total)}</button>`);
    case 'accepted': return box(`Waiting for ${money(o.due)}`, html`<p>Don’t buy anything until the full amount is in.</p>${payForm(o)}`);
    case 'paid': return box('Next: buy the goods', buyForm(o));
    case 'bought': return o.shipment ? box(`Loaded on ${o.shipment.carrier}`, html`<p>Leaves ${date(o.shipment.departs)}. When it goes, mark the <a href="#/shipment/${o.shipment_id}">shipment</a> as left.</p>`)
      : box('Next: put it on a shipment', ships.length ? html`<form data-do="loadHere"><label>Shipment<select name="shipment_id">${ships.map((x) => html`<option value="${x.id}">${x.carrier} to ${x.destination}, ${date(x.departs)}</option>`)}</select></label><button>Load it</button></form>` : html`<p>No shipments are being loaded. <a href="#/shipments">Add one</a>.</p>`);
    case 'shipped': case 'arrived': return box(o.status === 'shipped' ? 'On the way' : 'Waiting for the shop to collect', html`${o.status === 'shipped' && html`<button data-do="arriveOne" data-id="${o.id}">It has arrived</button>`}<details><summary>Shop told you what they collected?</summary><form data-do="receiveFor">${o.items.filter((i) => i.got).map((i) => html`<label>${i.name}: good ones, out of ${i.got}<input name="i${i.id}" inputmode="numeric" maxlength="4" required value="${i.got}"></label>`)}<label>Anything missing or damaged<input name="note" maxlength="1000"></label><button>Mark as collected</button></form></details>`);
    default: return '';
  }
}
/** Keeps the quote's total and fee up to date while typing. A fee typed by hand is left alone. */
function quoteSums() {
  const f = document.getElementById('quote'); if (!f) return; let goods = 0; let ok = true;
  for (const r of f.querySelectorAll('.q')) { const n = r.querySelector('[name=qty]').value * toCents(r.querySelector('[name=price]').value); if (Number.isFinite(n)) goods += n; if (!n) ok = false; }
  if (!f.fee.dataset.own) f.fee.value = plain(Math.max(conf.feeMin, Math.round(goods * conf.feePct / 100)));
  f.querySelector('.live').textContent = `Goods ${money(goods)}. Shop pays ${money(goods + (toCents(f.freight.value) || 0) + (toCents(f.fee.value) || 0))}${ok ? '' : ' so far'}`;
}

/* ---- What the buttons do ---- */
const done = async (m) => { await draw(); toast(m); };
const step = (p, m, body) => async () => { await post(`/orders/${current.id}/${p}`, body?.()); await done(m); };
const ship = (p, m) => async () => { await post(`/shipments/${current.id}/${p}`); await done(m); };
const go = (h) => { if (location.hash === h) return draw(); location.hash = h; };
const textOf = (b) => b.closest('.send-box').querySelector('textarea').value;
const received = (f) => ({ note: f.note.value, items: current.items.filter((i) => i.got).map((i) => ({ id: i.id, received: whole(f[`i${i.id}`].value, i.name) })) });
wire({
  redraw: draw,
  async login(f) { await post('/login', { password: f.password.value }); conf = null; await draw(); },
  async logout() { await post('/logout'); signInPage(); },
  async createOrder(f) {
    const products = await get('/products');
    const items = [...f.querySelectorAll('.pick')].map((r) => [r.querySelector('[name=item]').value.trim(), r.querySelector('[name=qty]').value]).filter(([n]) => n).map(([n, q]) => {
      const qty = whole(q, n); const p = products.find((x) => x.active && (x.unit ? `${x.name}, ${x.unit}` : x.name).toLowerCase() === n.toLowerCase()); return p ? { product_id: p.id, qty } : { name: n, qty };
    });
    const { id } = await post('/orders', { shop_id: Number(f.shop_id.value), items, note: f.note.value }); go(`#/order/${id}`); toast('Order saved');
  },
  addPick() { document.getElementById('rows').insertAdjacentHTML('beforeend', pickRow()); },
  addQuoteRow() { document.getElementById('rows').insertAdjacentHTML('beforeend', quoteRow()); quoteSums(); },
  dropRow(b) { b.closest('.q').remove(); quoteSums(); },
  async quote(f) {
    const v = (r, n) => r.querySelector(`[name=${n}]`).value;
    const items = [...f.querySelectorAll('.q')].map((r) => ({ id: Number(r.dataset.id) || undefined, name: v(r, 'name'), unit: v(r, 'unit'), qty: whole(v(r, 'qty'), v(r, 'name')), price: amount(v(r, 'price'), v(r, 'name')) }));
    await post(`/orders/${current.id}/quote`, { items, freight: amount(f.freight.value, 'Freight'), fee: amount(f.fee.value, 'Your fee'), note: f.note.value }); await done('Quote saved. Now tell the shop.');
  },
  acceptFor: step('accept', 'Accepted', () => ({ version: current.version })),
  async pay(f) { await post(`/orders/${current.id}/pay`, { amount: amount(f.amount.value, 'Amount'), method: f.method.value, ref: f.ref.value }); await done('Payment recorded'); },
  async refund(f) { await post(`/orders/${current.id}/pay`, { refund: true, amount: amount(f.amount.value, 'Refund'), method: f.method.value }); await done('Refund recorded'); },
  async unpay(b) { if (!confirm('Remove this entry? Only do this if it was a mistake.')) return; await post(`/orders/${current.id}/payments/${b.dataset.id}/remove`); await done('Entry removed'); },
  credit: step('credit', 'Credit used'),
  async buy(f) {
    const items = [...f.querySelectorAll('.b')].flatMap((r) => { const i = current.items.find((x) => x.id === Number(r.dataset.id)); const got = whole(r.querySelector('[name=got]').value, i.name); const cost = amount(r.querySelector('[name=cost]').value, i.name, null); return got && cost === null ? [] : [{ id: i.id, got, cost: cost ?? 0 }]; });
    if (!items.length) throw oops('Enter what you paid for at least one item'); await post(`/orders/${current.id}/buy`, { items }); await done('Saved');
  },
  async loadHere(f) { await post(`/orders/${current.id}/load`, { shipment_id: Number(f.shipment_id.value) }); await done('Loaded'); },
  async loadOne(b) { await post(`/orders/${b.dataset.id}/load`, { shipment_id: current.id }); await done('Loaded'); },
  async unload(b) { await post(`/orders/${b.dataset.id}/load`, { shipment_id: null }); await done('Taken off'); },
  async arriveOne(b) { await post(`/orders/${b.dataset.id}/arrive`); await done('Marked as arrived'); },
  async receiveFor(f) { await post(`/orders/${current.id}/receive`, received(f)); await done('Marked as collected'); },
  async resolve(f) { await post(`/orders/${current.id}/resolve`, { credit: amount(f.credit.value, 'Credit', 0), note: f.note.value }); await done('Settled'); },
  async cancelOrder() { const reason = prompt('Why is this order being cancelled?'); if (reason === null) return; await post(`/orders/${current.id}/cancel`, { reason }); await done('Order cancelled'); },
  depart: ship('depart', 'Marked as left. Tell each shop from its order page.'), undoDepart: ship('undo', 'Back to loading'), arriveAll: ship('arrive', 'Marked as arrived'), print: () => window.print(),
  async saveShipment(f) { const d = formData(f); d.cost = amount(d.cost, 'Freight', 0); const editing = parts()[0] === 'shipment'; const r = await post(editing ? `/shipments/${current.id}` : '/shipments', d); if (editing) await done('Saved'); else go(`#/shipment/${r.id}`); },
  async saveShop(f) { const d = formData(f); if (current) d.active = f.active.checked; const r = await post(current ? `/shops/${current.id}` : '/shops', d); if (current) await done('Saved'); else { go(`#/shop/${r.id}`); toast('Shop added. Now send them their link.'); } },
  async newCode() { if (!confirm('The old link and code will stop working. Replace them?')) return; await post(`/shops/${current.id}/code`); await done('Replaced. Send them the new link.'); },
  async saveProduct(f) { const d = formData(f); d.price = amount(d.price, 'Price', null); if (f.dataset.id) d.active = f.active.checked; await post(f.dataset.id ? `/products/${f.dataset.id}` : '/products', d); if (f.dataset.id) toast('Saved'); else await done('Added'); },
  async saveSettings(f) { const d = formData(f); d.feePct = Number(d.feePct || NaN); if (Number.isNaN(d.feePct)) throw oops('Fee must be a number, like 10'); d.feeMin = amount(d.feeMin, 'Smallest fee', 0); await post('/settings', d); conf = null; await done('Saved'); },
  async password(f) { await post('/password', formData(f)); f.reset(); toast('Password changed'); },
  sms(b) { location.href = `sms:+${b.dataset.to}?body=${encodeURIComponent(textOf(b))}`; },
  whatsapp(b) { window.open(`https://wa.me/${b.dataset.to}?text=${encodeURIComponent(textOf(b))}`, '_blank', 'noopener'); },
  async copy(b) { const t = b.closest('.send-box').querySelector('textarea'); try { await navigator.clipboard.writeText(t.value); toast('Copied'); } catch { t.select(); toast('Press copy on your keyboard'); } },
}, (e) => { if (e.status === 401 && main.querySelector('.signin') === null) { signInPage(); return true; } return false; });

document.addEventListener('input', (e) => {
  if (e.target.name === 'fee') e.target.dataset.own = '1';
  if (e.target.closest('#quote')) quoteSums();
  if (e.target.matches('[data-filter]')) { const q = e.target.value.trim().toLowerCase(); for (const r of document.querySelectorAll('[data-text]')) r.hidden = !r.dataset.text.includes(q); }
});
addEventListener('hashchange', () => { draw(); scrollTo(0, 0); });
setInterval(() => { if (!document.hidden && conf && !main.querySelector('.signin') && parts()[0] === '') draw(); }, 60000);
draw();
