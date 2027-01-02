// The quick quiz: choose, judge or fill in, one question at a time.
import { h, api, act, S, icon } from './lib.js';
import { drawCard, math } from './card.js';
import { companion, figure, burst } from './mascot.js';
import { celebrate } from './study.js';
import { buzz } from './session.js';
import { gained } from './awards.js';
import { sparks } from './motion.js';

const norm = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/^(a|an|the) /, '').trim();
function apart(a, b) { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = r; } return p[b.length]; }
/** 2 right, 1 right but misspelled, 0 wrong. Numbers have to be exact. */
export function check(typed, want) { const a = norm(typed), b = norm(want); if (!a) return 0; if (a === b) return 2; if (/\d/.test(b)) return 0; return apart(a, b) <= (b.length >= 9 ? 2 : b.length >= 5 ? 1 : 0) ? 1 : 0; }
const text = (tag, s) => { const e = h(tag, {}, s); math(e); return e; };

export async function quizView(root, id) {
  const did = Number(id) || null; const { decks } = await api('/home'); const deck = did && decks.find((d) => d.id === did); const name = deck ? deck.name.split('::').pop() : 'All decks'; const saved = JSON.parse(localStorage.getItem('quiz') || '{}'); let gone = false; let keys = null;
  const setup = () => {
    document.body.classList.remove('quizzing');
    keys = null; const count = [5, 10, 20].includes(saved.count) ? saved.count : 10; const kinds = saved.kinds?.length ? saved.kinds : ['choice', 'truefalse', 'blank']; const box = (k, l) => h('label.check', {}, h('input', { type: 'checkbox', name: 'kind', value: k, checked: kinds.includes(k) }), l);
    root.replaceChildren(h('h1', {}, 'Quick quiz'), h('section.panel', {}, h('div.buddy-row', {}, figure(true, 84, 'wave'), h('div', {}, h('h2', {}, name), h('p.muted', {}, 'Made from your own cards. A quiz is practice: it counts for today, but doesn’t change when cards come back.'))), h('form', { onsubmit: act(async (e) => { e.preventDefault(); const f = new FormData(e.target); const o = { count: +f.get('count'), kinds: f.getAll('kind') }; if (!o.kinds.length) throw new Error('Choose at least one kind of question'); Object.assign(saved, o); localStorage.setItem('quiz', JSON.stringify(o)); await play(o); }) },
      h('fieldset.quizlen', {}, h('legend', {}, 'How many questions?'), h('div.picks', {}, [5, 10, 20].map((n) => h('label.pick', {}, h('input', { type: 'radio', name: 'count', value: n, checked: n === count }), h('b', {}, n))))), h('fieldset', {}, h('legend', {}, 'What kind?'), box('choice', 'Multiple choice'), box('truefalse', 'True or false'), box('blank', 'Fill in the blank')), h('div.actions', {}, h('a.btn', { href: '#/' }, 'Back'), h('button.btn.primary', {}, 'Start')))));
  };
  const play = async (o) => { const { questions } = await api('/quiz', { body: { did, ...o } }); if (gone) return; run(questions, o); };
  const run = (list, o) => {
    document.body.classList.add('quizzing');
    let at = 0; const missed = []; let right = 0; const mate = companion(); const fill = h('i'); const n = h('b'); const stage = h('div.quiz-stage'); const foot = h('div.quiz-foot', { 'aria-live': 'polite' }); root.replaceChildren(h('div.quiz', {}, h('header.study-top', {}, h('a.icon', { href: '#/', 'aria-label': 'Leave the quiz' }, icon('back')), h('span.deck-title', {}, name), h('div.prog', {}, h('span.track2', {}, fill), n)), stage, foot, mate.el)); scrollTo(0, 0);
    const show = () => {
      if (at >= list.length) return finish(); const q = list[at]; const t0 = Date.now(); let done = false; fill.style.width = `${Math.max(3, at / list.length * 100)}%`; n.textContent = `${at + 1} of ${list.length}`; foot.replaceChildren(); const card = h('div.quiz-card', {}, drawCard(q.view, 'question').el); const area = h('div.quiz-area');
      const settle = (ok, near) => act(async () => {
        if (done) return; done = true; area.querySelectorAll('button,input').forEach((b) => { b.disabled = true; }); buzz(ok ? 'tick' : 'again'); if (ok) { right++; sparks(); } else missed.push(q); mate.react(ok ? (near ? 2 : 3) : 1);
        const next = h('button.btn.primary', { onclick: () => { at++; show(); } }, at + 1 < list.length ? 'Next' : 'See how I did'); foot.replaceChildren(h('div.verdict', { class: ok ? 'good' : 'bad' }, h('b', {}, ok ? (near ? 'Right, but check the spelling' : 'Right!') : 'Not quite'), (!ok || near || q.kind === 'blank') && text('p', q.answer)), next); keys = (e) => { if (e.key === 'Enter' && document.activeElement !== next) { e.preventDefault(); next.click(); } }; next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' });
        const x = await api('/quiz/answer', { body: { cid: q.cid, right: ok, ms: Date.now() - t0 } }); if (x.streak) { S.streak = x.streak; dispatchEvent(new Event('streak-changed')); buzz('win'); await celebrate(x.streak); next.focus?.(); }
      })();
      if (q.kind === 'choice') { const bs = q.options.map((t, i) => { const b = h('button.opt', { type: 'button', onclick: () => { bs[q.right].classList.add('yes'); if (i !== q.right) b.classList.add('no'); settle(i === q.right); } }, h('span.optn', { 'aria-hidden': 'true' }, 'ABCD'[i]), text('span', t)); return b; }); area.append(...bs); keys = (e) => { const i = '1234'.indexOf(e.key); if (i >= 0 && bs[i]) bs[i].click(); }; }
      else if (q.kind === 'truefalse') { const b = (l, v) => { const x = h('button.opt.tf', { type: 'button', onclick: () => { x.classList.add(v === q.right ? 'yes' : 'no'); settle(v === q.right); } }, l); return x; }; area.append(h('div.claim', {}, h('small', {}, 'Is this the answer?'), text('p', q.shown)), h('div.tfs', {}, b('True', true), b('False', false))); keys = (e) => { const k = { t: 0, f: 1, 1: 0, 2: 1 }[e.key.toLowerCase()]; if (k !== undefined) area.querySelectorAll('.tf')[k].click(); }; }
      else { keys = null; const i = h('input', { 'aria-label': 'Your answer', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: q.text ? 'The missing word' : 'Type the answer' }); area.append(h('form', { onsubmit: (e) => { e.preventDefault(); if (!i.value.trim()) { i.focus(); return; } const r = check(i.value, q.right); i.classList.add(r ? 'yes' : 'no'); settle(r > 0, r === 1); } }, q.text && h('p.claim', {}, q.text), i, h('div.row', {}, h('button.btn.primary', {}, 'Check'), h('button.btn', { type: 'button', onclick: () => { i.classList.add('no'); settle(false); } }, 'I don’t know')))); if (matchMedia('(hover:hover)').matches) setTimeout(() => i.focus(), 50); }
      stage.replaceChildren(card, area); scrollTo(0, 0);
    };
    const finish = () => {
      document.body.classList.remove('quizzing');
      keys = null; const pct = Math.round(right / list.length * 100); if (pct === 100 && list.length >= 5) api('/awards/perfect', { method: 'POST' }).catch(() => {}); const [t, l] = pct === 100 ? ['Full marks!', 'Every single one.'] : pct >= 80 ? ['Great quiz', 'Nearly all of it is in there.'] : pct >= 50 ? ['Good practice', 'The ones you missed are worth another look.'] : ['Now you know what to work on', 'That’s exactly what a quiz is for.'];
      root.replaceChildren(h('div.ended', {}, h('div.wrapup', {}, h('div.wrapup-top', {}, figure(true, 130, pct === 100 ? 'party' : pct >= 50 ? 'cheer' : 'hope'), h('h1', {}, t), h('p', {}, l), gained(list.length * 5)), h('ul.trio', {}, h('li', {}, h('strong', {}, `${right}/${list.length}`), h('span', {}, 'right')), h('li', {}, h('strong', {}, `${pct}%`), h('span', {}, 'score'))), missed.length ? h('section.hardest', {}, h('h2', {}, 'Worth another look'), h('ul.nb', {}, missed.map((q) => h('li', {}, h('b', {}, q.label || 'Card'), text('span', q.answer))))) : ''), h('div.row.center', {}, h('button.btn.primary', { onclick: act(() => play(o)) }, 'Another quiz'), h('a.btn', { href: '#/' }, 'Back to decks')))); scrollTo(0, 0); if (pct === 100) burst(document.body, 44, ['dot', 'bar', 'star']);
    }; show();
  };
  const key = (e) => { if (document.querySelector('dialog[open],.celebrate') || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; keys?.(e); }; addEventListener('keydown', key); setup(); return () => { document.body.classList.remove('quizzing'); gone = true; removeEventListener('keydown', key); };
}
