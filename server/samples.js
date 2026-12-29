// Small ready-made decks, so a new user can see how Stoke feels before writing anything.
import { all, get, undoable } from './db.js';
import { bad, notetype, ensureDeck, insertNote, generateCards } from './notes.js';

const SAMPLES = {
  study: { name: 'Study smarter', about: 'How memory works, and how to write good cards', cards: [
    ['What is spaced repetition?', 'Reviewing something just before you’d forget it, with longer and longer gaps'],
    ['Which helps you remember more: rereading your notes or testing yourself?', 'Testing yourself. Pulling an answer out of memory strengthens it.'],
    ['When should you press “Again”?', 'Whenever you didn’t really remember it. It isn’t a penalty: it tells Stoke to show the card sooner.'],
    ['How much should one card ask?', 'One thing. Several small cards are easier to remember than one big one.'],
    ['Why put cards in your own words?', 'You have to understand something to reword it, and what you understand is easier to remember.'],
    ['What is interleaving?', 'Mixing topics as you study, instead of finishing one before starting the next'],
    ['Which is better: ten minutes every day, or an hour once a week?', 'Ten minutes every day. Spreading study out helps memory last.'],
    ['How does sleep help you learn?', 'Your brain strengthens the day’s memories while you sleep'],
  ] },
  contract: { name: 'Contract law basics', about: 'Offer, acceptance and consideration at common law', cards: [
    ['What are the main elements of a binding contract at common law?', 'Offer, acceptance, consideration and an intention to create legal relations'],
    ['What is an offer?', 'A clear willingness to be bound on certain terms as soon as the other person accepts'],
    ['Are goods on display in a shop usually an offer?', 'No. They are an invitation to treat: <i>Pharmaceutical Society of Great Britain v Boots Cash Chemists</i> [1953]'],
    ['What did <i>Carlill v Carbolic Smoke Ball Co</i> [1893] decide about advertisements?', 'An advertisement can be an offer to the whole world, accepted by doing what it asks'],
    ['What effect does a counter-offer have on the original offer?', 'It ends it, so the original offer can no longer be accepted: <i>Hyde v Wrench</i> (1840)'],
    ['What is the postal rule?', 'Where post is a reasonable way to accept, acceptance takes effect when the letter is posted: <i>Adams v Lindsell</i> (1818)'],
    ['What is consideration?', 'What each side gives, or promises to give, in exchange for the other’s promise'],
    ['Does consideration have to be a fair price?', 'No. It must have some value in the eyes of the law, but it need not be adequate: <i>Chappell v Nestlé</i> [1960]'],
    ['Can something already done count as consideration for a later promise?', 'Generally not. Past consideration isn’t good consideration: <i>Roscorla v Thomas</i> (1842)'],
    ['Are agreements between spouses who live together usually binding?', 'No. The law presumes they didn’t intend to create legal relations: <i>Balfour v Balfour</i> [1919]'],
  ] },
  pacific: { name: 'Pacific capitals', about: 'Twelve countries and their capital cities', cards: [
    ['Solomon Islands', 'Honiara'], ['Papua New Guinea', 'Port Moresby'], ['Fiji', 'Suva'], ['Vanuatu', 'Port Vila'], ['Samoa', 'Apia'], ['Tonga', 'Nuku‘alofa'], ['Kiribati', 'South Tarawa'], ['Tuvalu', 'Funafuti'], ['Marshall Islands', 'Majuro'], ['Micronesia', 'Palikir'], ['Palau', 'Ngerulmud'], ['New Zealand', 'Wellington'],
  ].map(([a, b]) => [`What is the capital of ${a}?`, b]) },
};
export const list = () => Object.entries(SAMPLES).map(([key, s]) => ({ key, name: s.name, about: s.about, count: s.cards.length }));
/** Adds the deck, or finds it if it is already here. Fixed ids let two devices that both added it join up. */
export function add(key) {
  const s = Object.hasOwn(SAMPLES, key) ? SAMPLES[key] : null; if (!s) throw bad('That sample deck doesn’t exist', 404); const have = get('SELECT c.did FROM cards c JOIN notes n ON n.id=c.nid WHERE n.guid=?', `stoke-${key}-0`); if (have) return { did: have.did, added: 0 };
  const nt = all('SELECT id FROM notetypes ORDER BY id').map((x) => notetype(x.id)).find((x) => x.name === 'Basic' && x.fields.length === 2) || null; if (!nt) throw bad('Sample decks need the “Basic” note type, which has been changed or deleted');
  return undoable('Add sample deck', () => { const did = ensureDeck(s.name); let added = 0; s.cards.forEach(([a, b], i) => { const guid = `stoke-${key}-${i}`; if (get('SELECT 1 x FROM notes WHERE guid=?', guid)) return; const nid = insertNote({ ntid: nt.id, fields: { [nt.fields[0].name]: a, [nt.fields[1].name]: b }, tags: ['sample'], guid }, nt); generateCards(nid, did, nt); added++; }); return { did, added }; });
}
