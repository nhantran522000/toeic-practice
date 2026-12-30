# TOEIC Practice

An installable web app for practising TOEIC Reading (Parts 5, 6 and 7) and Listening (Parts 1 to 4) until every question you have missed is mastered. The interface is in Vietnamese.

## What it does

- **Easiest:** starts like the real test. "Hướng dẫn" writes a note beside the question (below it on phones) in two steps: it marks the clue and gives the formula and one test-taking tip (`lib/tips.ts`), then crosses out the wrong options with the reason. The learner can answer at any point; the log records how far it was followed.
- **Step by step:** name the question kind, colour the parts of speech, tap the clues, then eliminate and choose. Each step is graded and corrected on screen.
- **Mock exam:** timed, with nothing graded until you submit.
- **Finding your way:** every question shows how hard it is, and can be flagged to do later. A drawer lists all questions with a green tick on the answered ones; tap one to go to it. In the one-question-at-a-time modes, a flagged question is skipped and comes back last.
- **Spaced practice with fresh questions:** repeating a missed question mostly tests memory, so the app practises its *kind* instead. After 1, 3 and 7 days it gives two unseen questions of that kind, taken from the last tests, and a miss starts the kind over. Answers in the last round of Part 5 must take 30 seconds or less. At most 6 questions a day. Kinds that are rare in most banks are topped up with original questions (`lib/extra-questions.ts`).
- **Games:** short untimed rounds made from the question bank: matching words with meanings, and Part 5 questions with only two choices (three, then four, as the learner improves). Each round uncovers a piece of a picture. Games never count as mastery.
- **Vocabulary:** outside mock exams, tap a word in the text to see its meaning and hear it; inside answers and tappable text, press "Tra từ" first. Looked-up words return in a short daily warm-up together with recent answers, after 1, 3 and 7 days.
- **Part 7 in small pieces:** practice shows only the lines around the evidence, with the whole passage one tap away. A separate daily exercise asks only for the sentence that proves the answer, in a short unseen passage that grows slowly after good days.
- **Listening:** rounds of about six questions that carry on where the last one stopped. Play, choose, then read what was said, with one or two tips; the text can also be shown first. Parts 3 and 4 go one talk at a time: read its questions, listen, answer them all, then replay it sentence by sentence. Recordings need a connection.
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

`./deploy.sh <ssh-host>` builds the app, copies it to a Linux machine and runs it there with Docker Compose. The server needs Docker, and Node 22.18 or later for `scripts/log.ts`. The event log (`data/`) and the question bank (`tests-data/`) stay in the app's folder on the server and are mounted into the container, never copied into the image. To try a build next to the live one, use another port and folder: `PORT=8788 ./deploy.sh <ssh-host> toeic-practice-trial`.

## Question bank

The repository includes one short sample test. To use your own, create `tests-data/` with the same structure as `sample/`; it is ignored by git.

- `words.json` (optional): `{ "budget": ["n · ngân sách"] }`, the dictionary for word lookups, keyed by lower-case word.
- `index.json`: `[{ id, title, counts: { "5": 30, "6": 16, "7": 54 } }]`. Titles ending in `Test <n>` are grouped by what comes before it.
- `<id>.json`: `{ id, title, groups: [{ part, passage, questions }] }`
- `listening.json` (optional; may include tests that are not in `index.json`): `[{ id, title, questions, talks }]`. For Parts 1 and 2, `questions` holds `{ n, part, answer, audio, image, question, lines }`, where `lines` are the spoken options and `question` the spoken question of Part 2. For Parts 3 and 4, `talks` holds `{ part, audio, image, lines: [[start, end, text]], questions: [{ n, text, options, answer, line }] }`, with times in seconds and `line` the index of the sentence that gives the answer, if known. Recordings and pictures are in `media/<id>/`, named `<n>.mp3`, `<n>.jpg` or `<n>.png`.

Each Reading question has:

| Field | Meaning |
| --- | --- |
| `n`, `text` | Number and text. Part 6 questions have no text; their blanks appear in the passage as `[[131]]` |
| `options`, `answer` | Four `[word, part of speech, meaning]` entries, and the index of the right one |
| `kind` | Question kind, matched against the patterns in `lib/grading.ts` |
| `steps`, `explanation` | The worked solution |
| `difficulty` | Optional: 1 easy, 2 medium, 3 hard. `node scripts/difficulty.ts --write` rates the whole bank by question kind, word rarity and reading load |
| `marks` | `{ text, color, clue, strike, note }`; `text` must appear verbatim in the question or passage. Colours: `y` noun, `b` verb, `g` adjective, `p` adverb |

## How it works

Every answer is an event in an append-only log, and all progress is computed from that log (`lib/rules.ts`). Devices merge by exchanging events, so nothing is overwritten. The only events that get replaced are drafts of unfinished tests, where the newest wins.

The app is one static page that runs entirely in the browser, because it has to work offline. The server stores the log and serves the tests.

| Path | Role |
| --- | --- |
| `app/api/events` | Read and append events |
| `app/tests/[file]`, `app/sw.js` | Question bank, and a service worker that lists the files of the current build |
| `app/media/[test]/[file]` | Recordings and pictures, with range requests for Safari |
| `components/` | Screens: `listen`, `talk`, `home`, `exam`, `steps`, `review`, `find`, `warm-up`, `games`, `results` |
| `lib/rules.ts`, `lib/grading.ts` | Practice schedule and step grading, no DOM |
| `lib/practice.ts` | Picks fresh questions and cuts passages down to the evidence |
| `lib/games.ts` | Choice of words and questions for the games |
| `lib/listening.ts` | Listening rounds, scores and tips |
| `lib/easy.ts` | The two guide steps of the easiest mode |
| `lib/voice.ts` | Choice of a natural voice for reading aloud |
| `lib/words.ts` | Dictionary lookups and the choice of warm-up words |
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
