# Stoke Constitution

## Core Principles

### I. Never lose cards
Anything that deletes or rewrites notes, cards or history must be undoable, or ask first. It has a test that shows the cards survive, on one device and after syncing two.

### II. Practice never changes the schedule
Only real reviews decide when a card comes back. Quizzes, games and mistakes sessions may count for the day, but leave the schedule and memory statistics alone. Rewards never favour one answer button over another.

### III. Private things stay private
Passwords, sign-ins, assistant keys and connection codes are never synced, uploaded or put in a shared deck.

### IV. It works on the phone people have
Stoke runs in browsers and in the Android app, where the built-in viewer may be old. New browser features need a fallback. With reduced motion switched on, nothing flies, springs or bursts. Pages fit a phone without scrolling sideways.

### V. Plain words
Everything a person reads is short, specific and free of jargon. Errors say what happened and what to do next.

## Technology

Node.js 22 with Express and the built-in SQLite, and plain JavaScript pages with no build step. A new dependency needs a reason. Development tools never ship in the Docker image or the Android app.

## Workflow

- Big features start with a specification (`/speckit-specify`). Bugs can use `/speckit-bug-assess`. Small fixes need neither.
- A bug fix comes with a test that fails without it.
- `npm test` and `npm run test:browser` pass before anything is merged.
- A finished branch is merged or deleted. It is never left behind.

## Governance

These rules come before convenience. Changing one is its own commit, says why, and raises the version below.

**Version**: 1.0.0 | **Ratified**: 2026-12-31 | **Last Amended**: 2026-12-31
