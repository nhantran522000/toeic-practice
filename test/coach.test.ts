import assert from 'node:assert/strict';
import test from 'node:test';
import type { Found } from '../lib/account-log.ts';
import { buildPrompt, freshWork, lastMidnight, mayTry, nextSteps, problemWith, resultLines, tidy } from '../lib/coach.ts';
import type { AnswerEvent, DraftEvent, FeedbackEvent, LogEvent, Question, TestEntry } from '../lib/types.ts';

const counts = { 5: 30, 6: 0, 7: 0 };
const index: TestEntry[] = [{ id: 'one', title: 'Sample Test', counts }, { id: 'ex', title: 'Bài 1', counts: { 5: 0, 6: 0, 7: 0 }, exercise: true }];
const answer = (attempt: string, n: number, t: number, extra: Partial<AnswerEvent> & { test?: string } = {}): AnswerEvent => {
  const { test: id = 'one', ...rest } = extra;
  return { id: `${attempt}-${id}-${n}`, t, device: 'd', attempt, type: 'answer', mode: 'exam', question: `${id}-${n}`, part: 5, kind: 'Từ vựng', choice: 0, correct: false, seconds: 9, ...rest };
};
const feedback = (t: number, extra: Partial<FeedbackEvent> = {}): FeedbackEvent => ({ id: `f-${t}`, t, device: 'server', attempt: 'feedback', type: 'feedback', text: `Nhận xét ${t}`, ...extra });
const names = (events: Parameters<typeof freshWork>[0], before = 1000) => freshWork(events, index, before).map((w) => w.attempt);

test('work is new until a feedback names it', () => {
  const log = [answer('b', 101, 20), answer('a', 101, 10), answer('a', 102, 10)];
  assert.deepEqual(names(log), ['a', 'b']);
  assert.deepEqual(names([...log, feedback(30, { attempts: ['a'] })]), ['b']);
  assert.deepEqual(names([answer('a', 101, 10, { mode: 'easy' }), answer('b', 101, 10, { mode: 'find' })]), []);
});

test('feedback without a list covers everything before it', () => {
  assert.deepEqual(names([answer('a', 101, 90), feedback(100), answer('b', 101, 110)]), ['b']);
});

test('work that arrives late is still new', () => {
  assert.deepEqual(names([feedback(100, { attempts: ['other'] }), answer('late', 101, 50)]), ['late']);
});

test('work after midnight waits for the next night', () => {
  const log = [answer('a', 101, 200), answer('b', 101, 250)];
  assert.deepEqual(names(log, 200), []);
  assert.deepEqual(names(log, 300), ['a', 'b']);
  const night = new Date(2027, 0, 2, 3, 15).getTime();
  assert.equal(lastMidnight(night), new Date(2027, 0, 2).getTime());
});

test('titles', () => {
  const log = [
    answer('a', 101, 1), answer('b', 101, 2, { test: 'ex', mode: 'practice' }), answer('d', 101, 4, { test: 'gone' }),
    answer('c', 101, 3, { mode: 'practice' }), answer('c', 102, 3, { mode: 'practice', test: 'gone' }), answer('e', 101, 5, { mode: 'practice' }),
  ];
  assert.deepEqual(freshWork(log, index, 1000).map((w) => w.title), ['Sample Test', 'Bài 1', 'Luyện tập', 'gone', 'Luyện tập']);
});

test('result lines', () => {
  const log = [answer('a', 101, 1, { correct: true }), answer('a', 102, 1), answer('a', 103, 1, { choice: null }), answer('b', 101, 2, { mode: 'practice', correct: true }), answer('c', 102, 3, { mode: 'practice' })];
  assert.equal(resultLines(freshWork(log, index, 1000)), 'Sample Test: đúng 1/3, sai 1, bỏ trống 1.\nLuyện tập: đúng 1/2, sai 1, bỏ trống 0.');
});

test('three tries a night, an hour apart', () => {
  const now = new Date(2027, 0, 2, 3).getTime(), ago = (minutes: number) => now - minutes * 60e3;
  assert.equal(mayTry([], now), true);
  assert.equal(mayTry([ago(59)], now), false);
  assert.equal(mayTry([ago(60)], now), true);
  assert.equal(mayTry([ago(170), ago(120), ago(61)], now), false);
  assert.equal(mayTry([ago(400), ago(300), ago(200)], now), true);
});

const find = (id: string): Found => {
  const n = Number(id.split('-')[1]), options: Question['options'] = [['glad', 'adj', 'vui'], ['gladly', 'adv', 'vui vẻ'], ['gladden', 'v', 'làm vui'], ['gladness', 'n', 'niềm vui']];
  const question = { id, n, part: 5 as const, text: `Sentence ${n} _____.`, options: options.map((o) => o[0]), answer: 1, kind: 'Từ loại' };
  return { question, screen: { key: id, test: 'one', part: 5, questions: [question] }, solution: { n, text: question.text, options, answer: 1, kind: 'Từ loại', steps: [`Bước ${n}`], explanation: `Lời giải ${n}.`, marks: [] } };
};
const promptFor = (events: LogEvent[], finder: (id: string) => Found | undefined = find) => buildPrompt(events, freshWork(events, index, 1000), ['Luyện đề > Làm đề mới'], finder, 1000).user;

test('the prompt holds the solution of missed questions only', () => {
  const draft = { id: 'draft-a', t: 1, device: 'd', attempt: 'a', type: 'draft', test: 'one', answers: {}, position: 0, times: {}, notes: { 'one-103': 'trước có by' } } as DraftEvent;
  const user = promptFor([draft, answer('a', 101, 1, { correct: true, choice: 1 }), answer('a', 102, 1), answer('a', 103, 1, { choice: null })]);
  assert.ok(!user.includes('Lời giải 101.') && user.includes('Lời giải 102.') && user.includes('Lời giải 103.'), user);
  assert.match(user, /one-103 BLANK 9s \| note: trước có by/);
  assert.match(user, /Sample Test: đúng 1\/3/);
  assert.match(user, /B\. gladly \(adv: vui vẻ\)/);
  assert.match(user, /Luyện đề > Làm đề mới/);
});

test('the prompt holds the newest three comments', () => {
  const user = promptFor([1, 2, 3, 4].map((t): LogEvent => feedback(t)).concat(answer('a', 101, 10)));
  assert.ok(!user.includes('Nhận xét 1\n') && ['Nhận xét 2', 'Nhận xét 3', 'Nhận xét 4'].every((text) => user.includes(text)), user);
});

test('a question that left the bank does not stop the prompt', () => {
  assert.match(promptFor([answer('a', 101, 1)], () => undefined), /one-101/);
});

test('the prompt holds at most 60 missed questions', () => {
  const user = promptFor(Array.from({ length: 70 }, (_, i) => answer('a', 101 + i, 1)));
  assert.equal(user.match(/Lời giải \d+\./g)?.length, 60);
});

test('next steps', () => {
  assert.deepEqual(nextSteps([answer('a', 101, 1)], index, 1000), ['Luyện đề > Bài tập Claude giao: Bài 1', 'Luyện đề > Luyện tập', 'Luyện đề > Làm đề mới']);
  assert.deepEqual(nextSteps([answer('a', 101, 1, { test: 'ex', mode: 'practice', correct: true })], index, 1000), ['Luyện đề > Làm đề mới']);
  assert.deepEqual(nextSteps([], [], 1000), ['Luyện đề > Làm đề mới']);
  const onlyPart7 = { id: 's', t: 2, device: 'd', attempt: 'settings', type: 'settings', LR: [7], SW: [] } as LogEvent;
  assert.deepEqual(nextSteps([answer('a', 101, 1), onlyPart7], [], 1000), ['Luyện đề > Làm đề mới']); // the app would offer no round
});

test('replies that are refused', () => {
  const work = freshWork(Array.from({ length: 30 }, (_, i) => answer('a', 101 + i, 1)), index, 1000), next = 'Việc tiếp theo: Luyện đề > Luyện tập';
  assert.equal(problemWith(`${'từ '.repeat(230)}\n${next}`, work), null); // a little long is still worth reading
  const refused = ['', `${'từ '.repeat(250)}\n${next}`, `# Nhận xét\n${next}`, `- Câu 107 đúng\n${next}`, 'Câu 107 và 109 làm tốt.', `Câu 131 sai.\n${next}`, `Xem câu 107, 109 và 140.\n${next}`, `Câu 140 từ loại.\n${next}`, `Câu số 140 sai.\n${next}`, `Câu 107 đến 140.\n${next}`, `Câu 107/140.\n${next}`, `Câu 107 (từ loại), 140 (thì).\n${next}`, `Từ loại (câu 140).\n${next}`];
  for (const text of refused) assert.ok(problemWith(text, work), text);
  const fine = ['Câu 107 và 109 làm tốt.', 'Mỗi câu 20 giây là đủ. Câu 107, 15 giây.', 'Part 5 nên giữ mỗi câu 20-30 giây.', 'Mỗi câu 20 đến 30 giây.', 'Câu 107, 109 và 2 câu bỏ trống.', 'Câu 107 và 3 câu khác bỏ trống.', 'Câu 107, 9s.', 'Từ loại (câu 107, 109) tốt.'];
  for (const text of fine) assert.equal(problemWith(`${text}\n${next}`, work), null, text);
});

test('tidy removes bold marks', () => {
  assert.equal(tidy('\n**Câu 107**: `our`\n'), 'Câu 107: our');
  assert.equal(tidy('câu'.normalize('NFD')), 'câu');
  assert.equal(tidy('- Câu 107\n* Câu 109\n3. Việc tiếp theo: nghỉ'), '• Câu 107\n• Câu 109\nViệc tiếp theo: nghỉ');
});

test('the prompt shows a passage or recording once, above its questions', () => {
  const finder = (id: string): Found => { const found = find(id), key = Number(id.split('-')[1]) < 103 ? 'one-101' : 'one-103'; return { ...found, screen: { ...found.screen, key, passage: `Passage ${key}.` } }; };
  const user = promptFor([101, 102, 103].map((n) => answer('a', n, 1)), finder);
  assert.deepEqual([user.split('Passage one-101.').length, user.split('Passage one-103.').length], [2, 2]);
  const spoken = (id: string): Found => { const found = find(id); return { ...found, solution: undefined, question: { ...found.question, text: '', options: ['', '', ''] }, spoken: 'Where is it?\nA. Here.' }; };
  const listening = promptFor([answer('a', 101, 1)], spoken);
  assert.ok(listening.includes('Where is it?\nA. Here.') && !listening.includes('A.  |'), listening);
});
