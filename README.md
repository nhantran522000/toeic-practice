# TOEIC Reading Practice

An installable web app for practising TOEIC Reading (Parts 5, 6 and 7) until every question you have missed is mastered. The interface is in Vietnamese.

## What it does

- **Step by step:** name the question kind, colour the parts of speech, tap the clues, then eliminate and choose. Each step is graded and corrected on screen.
- **Mock exam:** timed, with nothing graded until you submit.
- **Spaced review:** a missed question returns after 1, 3 and 7 days. It counts as mastered after three correct reviews on different days, and the last Part 5 review must take 30 seconds or less.
- **Offline and multi-device:** answers are kept in the browser and synced when the server is reachable. A test started on one device can be resumed on another.
- **Learning log:** `npm run log` shows weak question kinds and which step goes wrong.

## Run it

Built with Next.js (App Router), React and TypeScript. Requires Node 22.18 or later.

```sh
npm install
npm run build
npm start            # http://127.0.0.1:8787
```

`npm run dev` starts the development server. The service worker is only installed in production builds.

The server has no login and listens on localhost only. To use it from a phone, put a private HTTPS proxy in front of it, for example `tailscale serve --bg 8787`. Don't expose it to the internet.

`./deploy.sh <ssh-host>` builds the app, copies it to a Linux machine and runs it there as a systemd user service. The server only needs Node.

## Question bank

The repository includes one short sample test. To use your own, create `tests-data/` with the same structure as `sample/`; it is ignored by git.

- `index.json`: `[{ id, title, counts: { "5": 30, "6": 16, "7": 54 } }]`. Titles ending in `Test <n>` are grouped by what comes before it.
- `<id>.json`: `{ id, title, groups: [{ part, passage, questions }] }`

Each question has:

| Field | Meaning |
| --- | --- |
| `n`, `text` | Number and text. Part 6 questions have no text; their blanks appear in the passage as `[[131]]` |
| `options`, `answer` | Four `[word, part of speech, meaning]` entries, and the index of the right one |
| `kind` | Question kind, matched against the patterns in `lib/grading.ts` |
| `steps`, `explanation` | The worked solution |
| `marks` | `{ text, color, clue, strike, note }`; `text` must appear verbatim in the question or passage. Colours: `y` noun, `b` verb, `g` adjective, `p` adverb |

## How it works

Every answer is an event in an append-only log, and all progress is computed from that log (`lib/rules.ts`). Devices merge by exchanging events, so nothing is overwritten. The only events that get replaced are drafts of unfinished tests, where the newest wins.

The app is one static page that runs entirely in the browser, because it has to work offline. The server stores the log and serves the tests.

| Path | Role |
| --- | --- |
| `app/api/events` | Read and append events |
| `app/tests/[file]`, `app/sw.js` | Question bank, and a service worker that lists the files of the current build |
| `components/` | Screens: `home`, `exam`, `steps`, `review`, `results` |
| `lib/rules.ts`, `lib/grading.ts` | Review schedule and step grading, no DOM |
| `lib/store.ts` | Local log in IndexedDB, and sync |
| `lib/event-log.ts` | SQLite storage and daily backups |
| `lib/legacy.ts` | Imports events saved by the first version |
| `scripts/log.ts` | Log summary |

## Tests

```sh
npm run typecheck && npm run lint && npm test
npm run e2e          # after npm run build
```

The browser tests need Playwright, which is not a dependency: `npm i --no-save playwright && npx playwright install chromium`.
