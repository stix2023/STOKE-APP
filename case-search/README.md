# Solomon Islands case search

Paste a client's situation in plain words and get the closest judgment, with why it relates, how it differs, and the key passage. It replaces guessing at Boolean keywords.

It is separate from Stoke, the flashcard app in the parent folder.

## Run it

You need Node.js 22.15 or newer. In this folder:

```
npm install
ANTHROPIC_API_KEY=your-key ADMIN_PASSWORD=something-long npm start
```

Open http://localhost:3000. It starts with six made-up sample judgments, which leave the search as soon as you add a real one. Get a key at https://platform.claude.com. Without a key the site still runs, but only matches words, and says so.

| Setting | Meaning | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | Turns on AI matching | off |
| `ADMIN_PASSWORD` | Password for adding and removing judgments | made up on first start |
| `SEARCHES_PER_DAY` | Limit for the whole site, to cap cost | `100` |
| `SEARCHES_PER_HOUR` | Limit for each visitor | `20` |
| `AI_MODEL` | Claude model | `claude-opus-5-6` |
| `DATA_DIR` | Where the collection is kept | `./data` |
| `PORT` | Port to listen on | `3000` |

To put it online, use the `Dockerfile` on any host with **permanent storage** mounted at `/data`, behind one https proxy. Run a single copy. Anyone with the address can search; only the password holder can change the collection.

## Adding judgments

Manage judgments → Choose files (PDF, .docx or .txt, several at once), or paste text. The AI suggests the name, citation, court, date and topics; check them before adding. Scanned PDFs need OCR first. Word files with automatic paragraph numbering should be saved as PDF, or the numbers are lost.

The site does not collect judgments from PacLII. Check PacLII's terms, or ask it for permission, before copying judgments in bulk.

## How a search works

1. The AI turns the situation into legal questions and search words.
2. The site's own index picks up to 8 candidate judgments.
3. The AI reads them. Judgments over about 24,000 characters are cut to the opening, the ending and the matching parts, and the result says so.
4. The site drops any case that isn't in the collection and any quote that isn't word for word in the judgment. What you see is the judgment's own text.

The explanations are still the AI's own words and can be wrong. It doesn't check whether a case is still good law.

## Privacy

The site never saves or logs a pasted situation. With AI on, the text goes to Anthropic. The default model requires Anthropic to be able to keep requests for 30 days. Check that this meets your duty of confidentiality, and leave out names.

## Tests

`npm test`
