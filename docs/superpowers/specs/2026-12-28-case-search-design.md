# Case search: design (approved 28 Dec 2026)

**Why.** Boolean search only finds judgments when the lawyer guesses the judge's wording. Here the lawyer pastes the situation and gets the closest real judgments, for Solomon Islands law.

**Goals**
- One box for the situation; optional court and year filters.
- The closest case first, then up to four more. Each has name, citation, court, date, why it relates, how it differs, the key passage with its paragraph number, and a link to the full judgment.
- Only judgments in the collection can appear. Every quote is checked word for word against the stored judgment. If nothing fits, say so.
- Flag cases that hurt the lawyer's position.
- Password-protected page to upload PDF, Word or text judgments.
- Clearly labelled made-up samples to try it with.
- Pasted situations are never stored or logged; the page reminds people to remove names.

**Non-goals.** Legal advice, noting up (whether a case is still good law), scraping PacLII, accounts per lawyer.

**Failure even if it works:** showing an invented case, quote or paragraph number; presenting a sample as real.

**Approaches considered**
1. *AI answers from memory*: rejected, invents cases.
2. *Vector search only*: needs a second AI supplier and can't explain a match.
3. *AI turns the situation into legal issues and search words → index finds candidates → AI reads the candidates → server verifies quotes*: chosen.

**Builder's calls**
- Separate app in `case-search/`; Stoke is untouched. Same stack as Stoke: Node, Express, SQLite.
- Claude API. With no API key the site still does plain word matching, labelled as such.
- Samples stop appearing in searches once one real judgment is added.
- A judgment without printed paragraph numbers is cited as "unnumbered passage", never with a made-up number.
- Per-visitor and per-day search limits, since each search costs money and searching needs no sign-in.
