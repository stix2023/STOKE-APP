# Stoke

Flashcards that work like Anki, with a daily streak and reminders that keep you coming back. Built for one person: one password, your own data.

## Run it

You need Node.js 22.15 or newer.

```
npm install
npm start
```

Open http://localhost:3000. The first start prints a password; you can change it in Settings. To choose your own instead, start with `APP_PASSWORD=something-long npm start`.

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

## Differences from Anki

Not included: add-ons, syncing with AnkiWeb or Anki's apps, JavaScript inside card templates, LaTeX that needs a TeX install (maths in `\( \)` works), and importing Anki's deck option presets. Scheduling uses FSRS only.

## Data and tests

Everything lives in `DATA_DIR`: `stoke.db`, `media/` and `backups/` (a daily copy of the database, last 14). The Import and export page can download or restore a full backup including media.

`npm test` runs the tests. The packages in `test/fixtures` were made with the official Anki library.
