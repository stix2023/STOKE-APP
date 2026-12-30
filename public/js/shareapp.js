// Telling friends about Stoke.
import { h, api, act, APP, icon, toast } from './lib.js';
import { thankForSharing } from './mascot.js';
export const APP_URL = 'https://github.com/stix2023/STOKE-APP/releases/latest'; const TEXT = 'I’m studying with Stoke: flashcards, streaks and a little flame that cheers me on. It’s free:'; const e = encodeURIComponent;
const PLACES = [['WhatsApp', `https://wa.me/?text=${e(`${TEXT} ${APP_URL}`)}`], ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${e(APP_URL)}`], ['X', `https://twitter.com/intent/tweet?text=${e(TEXT)}&url=${e(APP_URL)}`], ['Telegram', `https://t.me/share/url?url=${e(APP_URL)}&text=${e(TEXT)}`], ['Email', `mailto:?subject=${e('Try Stoke')}&body=${e(`${TEXT}\n\n${APP_URL}`)}`]];
/** After going off to another app to share, the thank-you waits until the person is back. */
let gone = 0; const back = () => { if (!document.hidden && gone && Date.now() - gone > 800) { gone = 0; setTimeout(thankForSharing, 350); } }; document.addEventListener('visibilitychange', back); addEventListener('focus', back); addEventListener('app-shared', () => { gone = 0; thankForSharing(); });
export function sharePanel() {
  const more = act(async () => { if (APP) return api('/phone/share-app', { body: { text: `${TEXT} ${APP_URL}` } }); try { await navigator.share({ title: 'Stoke', text: TEXT, url: APP_URL }); thankForSharing(); } catch (x) { if (x.name !== 'AbortError') throw new Error('This browser couldn’t open the share menu. Copy the link instead.'); } });
  return h('section.panel', { id: 'share' }, h('h2', {}, 'Share Stoke with friends'), h('p.muted', {}, 'They get a link to download the app for free.'), h('div.row', {}, (APP || navigator.share) && h('button.btn.primary', { onclick: more }, icon('share'), 'Share'), PLACES.map(([n, u]) => h('a.btn', { href: u, target: '_blank', rel: 'noopener', onclick: () => { gone = Date.now(); } }, n)), h('button.btn', { onclick: act(async () => { await navigator.clipboard.writeText(APP_URL); toast('Link copied'); }) }, 'Copy link')));
}
