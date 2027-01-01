# TOEIC Practice

An installable web app for taking TOEIC practice tests in all four skills. The interface is in Vietnamese and has four pages:

- **Dashboard:** feedback, what to do next, charts, and the mistakes that are left. Submitted tests open their results.
- **Practice:** continue a paused test, take a new one (a random unsolved test; once all are solved, the oldest), practise what you missed (up to five words from missed vocabulary questions, where you recall the meaning before looking, then up to five questions whose answer is not among today's words), or do a short exercise written for you, where the options stay hidden until you have noted what the sentence needs. A test covers Listening and Reading, or Speaking and Writing. A missed question returns after 1, 3, 7 and 14 days, and leaves the list after five right answers in a row.
- **Test:** the passage on the left, the questions on the right, a map of all questions, and a clock. Next to each question there is room for a note. The app also records what you do during a test (questions opened, answers changed, text selected, leaving the page), and `scripts/log.ts` lists it with the notes. Nothing tells right from wrong until you submit. In the results you can try a missed question once more before its answer is shown; that never changes the score. Recordings play once; spoken replies follow the preparation and answer times of the real test.
- **Settings:** the parts to focus on, and signing out.

It works offline (recordings need a connection), keeps answers in the browser, and syncs them when the server is reachable. Speaking and Writing are graded by hand: `scripts/grade.ts` lists the replies and saves scores, `scripts/feedback.ts` puts a message on the dashboard. The web app itself calls no AI service; the optional coach container does.

## Run it

Built with Next.js (App Router), React and TypeScript. Requires Node 22.18 or later.

```sh
npm install
npm run build
npm start            # http://127.0.0.1:8787
```

`npm run dev` starts the development server. The service worker is only installed in production builds.

Anyone who can reach the server can sign in with a Google account, and every account has its own log. The server listens on localhost only. Browsers allow the microphone only over HTTPS, so to use the app from a phone put an HTTPS proxy in front of it, for example `tailscale serve --bg 8787`.

Signing in needs a Google OAuth client: create an OAuth client of the type "Web application" in Google Cloud with the redirect address `https://<your address>/api/auth/callback/google`, save the downloaded file as `data/google.json`, and restart the server.

`./deploy.sh <ssh-host>` builds the app, copies it to a Linux machine and runs it there with Docker Compose. The server needs Docker, and Node 22.18 or later for the scripts. The accounts and logs (`data/`) and the question bank (`tests-data/`) stay in the app's folder on the server and are mounted into the container, never copied into the image. To try a build next to the live one, use another port and folder: `PORT=8788 ./deploy.sh <ssh-host> toeic-practice-trial`.

### Nightly feedback

The `coach` service in `compose.yaml` writes feedback at 00:00, or as soon as the machine is on again, when something was handed in since the last feedback. It sends the answers, notes and worked solutions to a model on [OpenRouter](https://openrouter.ai), never the name or email. A reply that is too long or names a question that was not in the work is refused, and the next model in `lib/openrouter.ts` is asked; the last ones are free. Without a key the service does nothing.

To turn it on, create `coach.env` in the app's folder on the server (`chmod 600`) and run `docker compose up -d coach`:

```sh
OPENROUTER_API_KEY=...
COACH_EMAIL=...        # whose work to read; needed once there is more than one account
```

```sh
docker compose exec coach node --no-warnings scripts/coach.ts now              # write it right away
docker compose run --rm coach node --no-warnings scripts/coach.ts try <model>  # only print what a model would write
docker compose logs coach                                                      # what was saved, and which models failed
```

## Question bank

The repository includes one short sample test. To use your own, create `tests-data/` with the same structure as `sample/`; it is ignored by git.

- `index.json`: `[{ id, title, counts: { "5": 30, "6": 16, "7": 54 } }]`. Titles ending in `Test <n>` are grouped by what comes before it. An entry with `"exercise": true` and counts of 0 is an exercise: it is offered on the Practice page and never picked as a test.
- `<id>.json`: `{ id, title, groups: [{ part, passage, questions }] }`
- `listening.json` (optional): `[{ id, title, questions, talks }]`. For Parts 1 and 2, `questions` holds `{ n, part, answer, audio, seconds, image, question, lines }`, where `lines` are the spoken options and `question` the spoken question of Part 2. For Parts 3 and 4, `talks` holds `{ part, audio, seconds, image, lines: [[start, end, text]], questions: [{ n, text, options, answer, line }] }`, with times in seconds, `seconds` the length of the recording, and `line` the index of the sentence that gives the answer, if known. Recordings and pictures are in `media/<id>/`, named `<n>.mp3`, `<n>.jpg` or `<n>.png`.
- `sw.json` (optional): `[{ id, title, items: [{ part, n, text, context, audio, image }] }]`, with `part` from `S1` to `S11` and `W1` to `W8` (the first question of each group).

Each Reading question has:

| Field | Meaning |
| --- | --- |
| `n`, `text` | Number and text. Part 6 questions have no text; their blanks appear in the passage as `[[131]]` |
| `options`, `answer` | Four `[word, part of speech, meaning]` entries, and the index of the right one |
| `kind` | Question kind, used to group mistakes |
| `steps`, `explanation` | The worked solution |

## How it works

Every answer is an event in an append-only log, one per account, and all progress is computed from that log (`lib/progress.ts`). Devices merge by exchanging events, so nothing is overwritten. The only events that get replaced are drafts of unfinished tests, where the newest wins.

The app is one static page that runs entirely in the browser, because it has to work offline. The server checks the login, stores the logs and recordings, and serves the tests.

| Path | Role |
| --- | --- |
| `app/api/auth` | Accounts (Better Auth) |
| `app/api/events`, `app/api/recordings` | Read and append events, store spoken replies |
| `app/tests/[file]`, `app/media/[test]/[file]` | Question bank, recordings and pictures |
| `app/sw.js` | A service worker that lists the files of the current build |
| `components/` | The pages; `ui/` holds the shared controls |
| `lib/screens.ts` | Turns the question bank into the screens of a test, and picks the next test |
| `lib/exam-state.ts` | The test being taken |
| `lib/progress.ts`, `lib/score.ts` | Mistakes, practice rounds, dashboard, scores; no DOM |
| `lib/store.ts` | Local log in IndexedDB, and sync |
| `lib/coach.ts`, `lib/openrouter.ts`, `scripts/coach.ts` | Nightly feedback: what is new, the prompt and its check; the models; the schedule |
| `lib/event-log.ts`, `lib/auth.ts` | SQLite storage, daily backups, accounts |
| `scripts/log.ts`, `scripts/feedback.ts`, `scripts/grade.ts` | Run on the server: log summary, feedback, grades |

## Tests

```sh
npm run typecheck && npm run lint && npm test
npm run e2e          # after npm run build
```

The browser tests need Playwright, which is not a dependency: `npm i --no-save playwright && npx playwright install chromium`.
