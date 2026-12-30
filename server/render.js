// Anki-compatible template and cloze rendering.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (s) => s.replace(/<[^>]+>/g, '');
export const isEmptyField = (s) => !s || !s.replace(/<(?!img|audio|video|object|hr)[^>]*>|&nbsp;/gi, '').trim();

/** Parse cloze markup into a tree: strings and {nums, children, hint}. */
export function parseCloze(text) {
  const root = { children: [] }; const stack = [root];
  const re = /\{\{c([\d,]+)::|\}\}/g; let last = 0; let m;
  const push = (s) => s && stack.at(-1).children.push(s);
  while ((m = re.exec(text))) {
    if (m[1]) { push(text.slice(last, m.index)); stack.push({ nums: m[1].split(',').map(Number).filter(Boolean), children: [], open: m[0] }); }
    else if (stack.length > 1) {
      push(text.slice(last, m.index));
      const node = stack.pop(); const tail = node.children.at(-1);
      if (typeof tail === 'string') {
        const i = tail.indexOf('::');
        if (i >= 0 && !tail.startsWith('image-occlusion:')) { node.hint = tail.slice(i + 2); node.children[node.children.length - 1] = tail.slice(0, i); }
      }
      stack.at(-1).children.push(node);
    } else push(text.slice(last, re.lastIndex));
    last = re.lastIndex;
  }
  push(text.slice(last));
  while (stack.length > 1) { const n = stack.pop(); stack.at(-1).children.push(n.open, ...n.children); }
  return root;
}
export function clozeNumbers(text) {
  const out = new Set();
  (function walk(n) { for (const c of n.children) if (typeof c === 'object') { c.nums.forEach((x) => out.add(x)); walk(c); } })(parseCloze(text));
  return [...out].sort((a, b) => a - b);
}
function occlusion(spec, cls) {
  const [, shape, ...rest] = spec.split(':'); const a = {};
  for (const r of rest) { const i = r.indexOf('='); if (i > 0) a[r.slice(0, i)] = r.slice(i + 1); }
  const num = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
  const d = { shape, left: num(a.left), top: num(a.top), width: num(a.width ?? (a.rx ? a.rx * 2 : 0)), height: num(a.height ?? (a.ry ? a.ry * 2 : 0)), angle: num(a.angle), oi: a.oi === '1' ? 1 : 0, points: a.points || '', text: a.text || '' };
  return `<div class="io-shape ${cls}" ${Object.entries(d).map(([k, v]) => `data-${k}="${esc(String(v))}"`).join(' ')}></div>`;
}
export function renderCloze(text, num, answer) {
  const walk = (n) => n.children.map((c) => {
    if (typeof c === 'string') return c;
    const active = c.nums.includes(num);
    const only = c.children[0];
    if (typeof only === 'string' && only.startsWith('image-occlusion:')) return occlusion(only, active ? (answer ? 'io-reveal' : 'io-active') : 'io-inactive');
    if (!active) return `<span class="cloze-inactive" data-ordinal="${c.nums[0]}">${walk(c)}</span>`;
    return `<span class="cloze" data-ordinal="${num}">${answer ? walk(c) : `[${c.hint || '...'}]`}</span>`;
  }).join('');
  const tree = parseCloze(text);
  if (!clozeNumbers(text).includes(num)) return '';
  return walk(tree);
}
/** Just the hidden text(s) for a type-in cloze. */
export const clozeAnswer = (text, num) => (clozeNumbers(text).includes(num) && !text.includes('image-occlusion:') ? clozeOnly(text, num) : '');
function clozeOnly(text, num) {
  const out = [];
  const flat = (n) => n.children.map((c) => (typeof c === 'string' ? c : flat(c))).join('');
  (function walk(n) { for (const c of n.children) if (typeof c === 'object') (c.nums.includes(num) ? out.push(flat(c)) : walk(c)); })(parseCloze(text));
  return out.join(', ');
}
const FURI = / ?([^ >]+?)\[(.+?)\]/g;
const furi = (s, f) => s.replace(FURI, (m, k, r) => (r.startsWith('sound:') ? m : f(k, r)));

/**
 * @param ctx {fields: {name: html}, ord, answer, frontSide, special: {Tags, Deck...}, cloze}
 * @returns {html, nonEmpty, typeExpected, usesCloze}
 */
export function renderTemplate(tpl, ctx) {
  const out = { nonEmpty: false, typeExpected: null };
  const has = (k) => {
    if (ctx.cloze && /^c\d+$/.test(k)) return +k.slice(1) === ctx.ord + 1;
    return !isEmptyField(ctx.fields[k] ?? ctx.special?.[k] ?? '');
  };
  const filter = (name, v, key) => {
    switch (name) {
      case 'text': return plain(v);
      case 'cloze': return renderCloze(v, ctx.ord + 1, ctx.answer);
      case 'cloze-only': return clozeOnly(v, ctx.ord + 1);
      case 'hint': return isEmptyField(v) ? '' : `<details class="hint"><summary>${esc(key)}</summary>${v}</details>`;
      case 'furigana': return furi(v, (k, r) => `<ruby><rb>${k}</rb><rt>${r}</rt></ruby>`);
      case 'kanji': return furi(v, (k) => k);
      case 'kana': return furi(v, (_, r) => r);
      default: return v;
    }
  };
  const field = (tag) => {
    const segs = tag.split(':'); const key = segs.pop().trim(); const filters = segs.map((s) => s.trim());
    if (key === 'FrontSide') return ctx.frontSide ?? '';
    if (!(key in ctx.fields) && !(ctx.special && key in ctx.special)) return `<span class="tpl-error">{{${esc(tag)}}}: no field called “${esc(key)}”</span>`;
    let v = ctx.fields[key] ?? ctx.special[key];
    if (key in ctx.fields && !isEmptyField(v)) out.nonEmpty = true;
    if (filters[0] === 'type') {
      out.typeExpected = plain((filters.includes('cloze') ? clozeOnly(v, ctx.ord + 1) : v).replace(/<br\s*\/?>|<\/div>/gi, ' ').replace(/\[sound:.*?\]/g, '')).replace(/&nbsp;/g, ' ').trim();
      return '<span data-type-answer></span>';
    }
    if (filters[0]?.startsWith('tts')) {
      const lang = filters[0].split(/\s+/)[1] || '';
      for (const f of filters.slice(1).reverse()) v = filter(f, v, key);
      const t = plain(v).trim();
      return t ? `<button class="snd" data-tts="${esc(t.replace(/&nbsp;/g, ' '))}" data-lang="${esc(lang.replace('_', '-'))}"></button>` : '';
    }
    for (const f of filters.reverse()) v = filter(f, v, key);
    return v;
  };
  const block = (s) => {
    let res = ''; let pos = 0; const re = /\{\{([#^/])?([^{}]+?)\}\}/g; let m;
    while ((m = re.exec(s))) {
      res += s.slice(pos, m.index); pos = re.lastIndex;
      const name = m[2].trim();
      if (m[1] === '#' || m[1] === '^') {
        const end = findClose(s, name, pos);
        if (!end) { res += `<span class="tpl-error">{{${m[1]}${esc(name)}}} is never closed</span>`; continue; }
        if (has(name) === (m[1] === '#')) res += block(s.slice(pos, end[0]));
        pos = re.lastIndex = end[1];
      } else if (!m[1]) res += field(m[2]);
    }
    return res + s.slice(pos);
  };
  out.html = block(tpl.replace(/<!--[\s\S]*?-->/g, ''));
  return out;
}
function findClose(s, name, from) {
  const re = /\{\{([#^/])\s*([^{}]+?)\s*\}\}/g; re.lastIndex = from; let d = 1; let m;
  while ((m = re.exec(s))) if (m[2] === name && (d += m[1] === '/' ? -1 : 1) === 0) return [m.index, re.lastIndex];
  return null;
}
// Blanks inside \\( … \\) add tags that a maths renderer can't read, so drop tags there.
const tidyMath = (html) => html.replace(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g, (m) => plain(m.replace(/<br\s*\/?>|<\/div>/gi, ' ')));
const sounds = (html) => html.replace(/\[sound:(.+?)\]/g, (_, f) => `<button class="snd" data-src="${f.replace(/"/g, '&quot;')}"></button>`);

export function renderCard({ nt, tpl, ord, fields, special }) {
  const ctx = { fields, special, ord, cloze: !!nt.cloze };
  const q = renderTemplate(tpl.qfmt, { ...ctx, answer: false });
  if (nt.cloze && !q.html.includes('class="cloze"') && !q.html.includes('io-active') && q.typeExpected === null) q.html = `<div class="tpl-error">There is no c${ord + 1} blank on this note any more.</div>`;
  else if (!q.nonEmpty) q.html += '<div class="tpl-error">The front of this card is blank.</div>';
  const front = /\{\{type:/.test(tpl.afmt) ? q.html.replace('<span data-type-answer></span>', '') : q.html;
  const a = renderTemplate(tpl.afmt, { ...ctx, answer: true, frontSide: front });
  return { question: sounds(tidyMath(q.html)), answer: sounds(tidyMath(a.html)), typeExpected: q.typeExpected };
}
/** Which card ordinals a note should have. */
export function cardOrds(nt, fields) {
  if (nt.cloze) {
    const names = new Set();
    for (const t of nt.templates) for (const m of t.qfmt.matchAll(/\{\{[^{}]*?cloze:([^{}]+)\}\}/g)) names.add(m[1].split(':').pop().trim());
    const nums = new Set();
    for (const n of names) clozeNumbers(fields[n] || '').forEach((x) => nums.add(x));
    return [...nums].sort((a, b) => a - b).map((n) => n - 1);
  }
  return nt.templates.map((t, i) => (renderTemplate(t.qfmt, { fields, special: { Tags: '', Deck: '', Subdeck: '', Card: '', Type: '', CardFlag: '' }, ord: i }).nonEmpty ? i : -1)).filter((i) => i >= 0);
}
