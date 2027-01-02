# Stoke

Flashcards that work like Anki, with a daily streak and reminders that keep you coming back. Built for one person: one password, your own data.

## Run it

You need Node.js 22.15 or newer.

```
npm install
npm start
```

Open http://localhost:3000. The first start prints a password; you can change it in Settings. To choose your own instead, start with `APP_PASSWORD=something-long npm start`.

## Study buddies, colours and reviews

- Six characters (`public/js/buddies.js`) guide new users, stand by while you study and appear in reminders and the Android widget. Switch them off under Settings, Study buddy.
- Decks and single cards can have their own colours, from the deck's menu or the menu while studying.
- Each swipe direction can answer, move on or flip the card (Settings, Choose what swipes do).
- The streak goal can be locked for 1 week to 90 days. Every 7 days earns a freeze, and so do 30, 50, 100, 200 and 365.
- Stats has a daily, weekly and monthly review with the most repeated card.
- One Import button takes Anki packages, NotebookLM and spreadsheet CSVs, text files and Stoke backups. One Export button makes an Anki deck, a text file or a full backup.
- Reminders move to the time you usually study, and wait while Stoke is open.
- On Android, highlight text in any app and choose Add to Stoke, or share text or a picture to it. It lands on the back of a new card.
- Reminders on Android can be put off for an hour or until the evening.
- A deck can have its own reminder on chosen days (its menu, Remind me). It stays on the device where it was set.
- Card text size can be set per device, from 80% to 200%.
- Match pairs is a quick game made from the cards. Like a quiz, it counts for the day but never changes the schedule.
- A streak that has just ended can be won back with twice the daily goal in one day, within two days, once every 30 days.
- XP, levels and badges are worked out from the study history (`server/awards.js`).
- A deck's options can use your own fixed gaps instead of FSRS, and show the daily load to expect before you save.
- Your study buddy brings up facts from your own cards on the home page.
- Quick quiz makes multiple choice, true or false and fill-in-the-blank questions from the cards. Answers count for the day but never change the schedule.
- A deck can have an exam date. New cards are paced to finish two days before it, and every card comes back once in the last week.
- Easy days (Settings) make chosen weekdays lighter or empty.
- Three daily quests, and one tap to practise recent mistakes from every deck.
- Send to a friend makes an ordinary Anki package that also carries the colours. On Android, Stoke opens such files directly.

After changing how the characters look, run `node android/faces.mjs` to redraw the widget's faces.

## Android app

`android/` builds an app with all of Stoke inside, so a phone needs no server. See `android/README.md`.

## Get reminders on your phone

The server sends reminders, so it has to be running at the time, at an address your phone can reach over **https**.

1. Put it on any host that runs Node or Docker and gives you **permanent storage**. A `Dockerfile` is included; mount a disk at `/data`.
2. Set `APP_PASSWORD`. Run a single copy, and pick a plan that doesn't put the app to sleep.
3. Open the https address on your phone. On iPhone or iPad, use Share → Add to Home Screen and open it from there.
4. Go to Settings → Streak reminders → Turn on, then Send a test.

| Setting | Meaning | Default |
|---|---|---|
| `APP_PASSWORD` | Sign-in password | made up on first start |
| `DATA_DIR` | Where cards, media and backups are kept | `./data` |
| `PORT` | Port to listen on | `3000` |
| `VAPID_SUBJECT` | Contact address given to push services (`mailto:` or `https:`) | the site's own address |

## How the streak works

- A day counts when you reach your goal (1 card unless you change it), or finish everything due.
- Days start at 4am in your time zone, so late-night study counts for the day before.
- Every 7 days in a row earns a freeze, up to 2. A freeze is used by itself if you miss a day.
- You get a daily reminder, a last-chance warning if a streak is at risk, and a message when it grows. Reminders stop once the day counts.
- History imported from Anki appears in Stats but doesn't add to the streak.

## Focus timer and study time

The Focus page has a Pomodoro timer (25 minutes, then a break; all lengths can be changed). It keeps going while you study or close the app. Study time adds up your timer sessions and any time spent on cards outside them, so nothing is counted twice. Only card reviews count toward the streak.

## Backup and sync

Settings → Backup and sync → Sign in with Google. Enter a short code on Google's page and choose your account. Stoke then keeps the last 14 daily backups in Drive and combines changes between devices; for anything changed on both, the later change wins. It can only reach files it made itself. Restoring a backup replaces the cards on every connected device. Your password, assistant key and connection code are never uploaded.

Whoever runs Stoke first registers it with Google, once. The button leads to the steps until that is done. The registration can also be given as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, or as a `google-client.json` file holding `{"id": "...", "secret": "..."}`.

Connections made earlier with the script in `public/google/Code.gs` keep working, and are the only ones that send email reminders.

## Assistant

Makes cards from pasted notes or photos, explains cards while you study, and quizzes you. It uses your own key for Google Gemini, Groq or OpenRouter, which have free plans. Under My files you can add PDFs, Word, PowerPoint and text files, or photos of pages. The assistant isn't retrained: before each answer Stoke searches your files on the device, sends the matching passages with your question, and shows which page each point came from. "Only answer from my files" is on by default. Scanned PDFs need Gemini to read them. Files are included in backups and sync.

Each new card shows the passage it came from, and cards that don't match your notes are switched off until you check them. Without a key, "Use another AI chat" does the same by copy and paste.

## Differences from Anki

Not included: add-ons, syncing with AnkiWeb or Anki's apps (Stoke's own sync is separate), JavaScript inside card templates, LaTeX that needs a TeX install (maths in `\( \)` works), and importing Anki's deck option presets. Scheduling uses FSRS or your own fixed gaps.

## Data and tests

Everything lives in `DATA_DIR`: `stoke.db`, `media/` and `backups/` (a daily copy of the database, last 14). The Import and export page can download or restore a full backup including media.

`npm test` runs the tests. The packages in `test/fixtures` were made with the official Anki library.

## Credits

The animations were written for Stoke. Some of the ideas came from [React Bits](https://github.com/DavidHDev/react-bits) (the sliding menu marker, tap sparks and arriving panels), [GSAP](https://gsap.com) (squash and stretch) and [Awesome DESIGN.md](https://github.com/VoltAgent/awesome-design-md) (buttons that press in). None of their code is included.
