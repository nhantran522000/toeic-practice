# TOEIC Reading Practice

An installable web app for practising TOEIC Reading (Parts 5, 6 and 7) until every question you have missed is mastered. The interface is in Vietnamese.

## What it does

- **Step by step:** name the question kind, colour the parts of speech, tap the clues, then eliminate and choose. Each step is graded and corrected on screen.
- **Mock exam:** timed, with nothing graded until you submit.
- **Spaced review:** a missed question returns after 1, 3 and 7 days. It counts as mastered after three correct reviews on different days, and the last Part 5 review must take 30 seconds or less.
- **Offline and multi-device:** answers are kept in the browser and synced when the server is reachable. A test started on one device can be resumed on another.
- **Learning log:** `npm run log` shows weak question kinds and which step goes wrong.

## Run it

Requires Node 22.13 or later. There are no dependencies to install.

```sh
npm start        # http://127.0.0.1:8787
npm test
```

The server has no login and listens on localhost only. To use it from a phone, put a private HTTPS proxy in front of it, for example `tailscale serve --bg 8787`. Don't expose it to the internet.

`./deploy.sh <ssh-host>` copies the app to a Linux machine and runs it as a systemd user service.

## Question bank

The repository includes one short sample test. To use your own, create `tests-data/` with the same structure as `sample/`; it is ignored by git.

- `index.json`: `[{ id, title, counts: { "5": 30, "6": 16, "7": 54 } }]`. Titles ending in `Test <n>` are grouped by what comes before it.
- `<id>.json`: `{ id, title, groups: [{ part, passage, questions }] }`

Each question has:

| Field | Meaning |
| --- | --- |
| `n`, `text` | Number and text. Part 6 questions have no text; their blanks appear in the passage as `[[131]]` |
| `options`, `answer` | Four `[word, part of speech, meaning]` entries, and the index of the right one |
| `kind` | Question kind, matched against the patterns in `web/grading.mjs` |
| `steps`, `explanation` | The worked solution |
| `marks` | `{ text, color, clue, strike, note }`; `text` must appear verbatim in the question or passage. Colours: `y` noun, `b` verb, `g` adjective, `p` adverb |

## How it works

Every answer is an event in an append-only log, and all progress is computed from that log (`web/rules.mjs`). Devices merge by exchanging events, so nothing is overwritten. The only events that get replaced are drafts of unfinished tests, where the newest wins.

| File | Role |
| --- | --- |
| `server.js` | Static files, event API, SQLite storage, daily backups |
| `log.js` | Log summary |
| `web/rules.mjs`, `web/grading.mjs` | Review schedule and step grading, no DOM |
| `web/store.mjs`, `web/sw.js` | Local log, sync, offline cache |
| `web/home.mjs`, `exam.mjs`, `steps.mjs`, `review.mjs`, `results.mjs` | Screens |
| `web/legacy.mjs` | Imports events saved by the first version |

## Browser tests

`npm run e2e` needs Playwright, which is not a dependency: `npm i --no-save playwright && npx playwright install chromium`.
