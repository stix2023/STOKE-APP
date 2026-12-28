# Case search implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkboxes.

**Goal:** A site where a pasted situation returns the closest judgments from an uploaded collection.
**Architecture:** Express server over SQLite/FTS5. `search.js` runs extract → retrieve → compare → verify; `ai.js` is the only file that calls Claude and is injected, so tests need no network.
**Tech Stack:** Node ≥22.15, Express 5, node:sqlite, @anthropic-ai/sdk, unpdf, mammoth, plain browser JS.
**Spec:** docs/superpowers/specs/2026-12-28-case-search-design.md

## Global constraints
- Everything lives in `case-search/`; no edits to Stoke.
- At most 5 results. Every shown quote is a verbatim slice of a stored passage.
- The situation is never written to disk or logs, error paths included.

## Review focus
1. Model cites a case or passage that wasn't sent → dropped.
2. Quote differs only in curly quotes, dashes or spacing → accepted, shown in the judgment's own characters.
3. Scanned PDF with no text → clear message, nothing saved.
4. Punctuation or FTS operators in the situation → no crash.
5. AI refusal, cut-off or outage → plain error, not "nothing found".

## Tasks
- [x] **1. Text** `server/text.js`, `test/text.test.js`: `toPassages(text) → [{para: number|null, text}]`, `findQuote(text, quote) → string|null`, `readFile(name, buf) → Promise<string>`. Tests: numbering, wrapped lines, years not taken as numbers, long unnumbered text, focus 2 and 3.
- [x] **2. Collection** `server/db.js`, `server/search.js`, tests: `open(dir)`, `addCase(c) → id`, `deleteCase(id)`, `getCase(id)`, `retrieve(queries, {court, from, to}) → [{id, hits:[seq]}]`. Tests: ranking, filters, samples hidden once a real case exists, duplicate citation, focus 4.
- [x] **3. AI and pipeline** `server/ai.js`, `runSearch({situation, filters, ai, onStage}) → {mode, matches, read}`. Tests: focus 1 and 5, max 5, best first, adverse flag, word-only mode.
- [x] **4. HTTP** `server/app.js`, `server/index.js`, tests: search stream, limits, sign-in, upload, save, delete, cross-site refusal, nothing logged.
- [x] **5. Pages** `public/`: search, judgment and collection pages; browser check at phone and desktop sizes, light and dark.
- [x] **6. Samples, README, Dockerfile.**
