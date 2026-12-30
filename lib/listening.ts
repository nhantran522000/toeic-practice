// Listening practice: what to play next, scores and tips. Pure functions, no DOM.
import { splitId } from './rules.ts';
import type { ListenPart, ListenQuestion, ListenTest, LogEvent, Talk, TalkQuestion } from './types.ts';

const ROUND = 6, SMALLEST = 3; // a rest of one or two questions joins the round before it
export const LISTEN_PARTS: ListenPart[] = [1, 2, 3, 4];
/** A few short questions, or one talk with its questions. `again`: heard before, so it no longer changes the score. */
export interface ShortRound { test: ListenTest; part: 1 | 2; questions: ListenQuestion[]; again: boolean }
export interface TalkRound { test: ListenTest; part: 3 | 4; talk: Talk; questions: TalkQuestion[]; again: boolean }
export type Round = ShortRound | TalkRound;

/** The first answer to each question, by question id, with the time it was last heard. */
type Heard = Map<string, { t: number; correct: boolean; last: number }>;
export function firstAnswers(events: LogEvent[]): Heard {
  const answers: Heard = new Map(), last = new Map<string, number>();
  for (const e of events) {
    if (e.type !== 'listen') continue;
    last.set(e.question, Math.max(e.t, last.get(e.question) ?? 0));
    if (!e.again && e.t < (answers.get(e.question)?.t ?? Infinity)) answers.set(e.question, { t: e.t, correct: e.correct, last: 0 });
  }
  for (const [id, answer] of answers) answer.last = last.get(id)!;
  return answers;
}
const isShort = (part: ListenPart): part is 1 | 2 => part <= 2;
const talksIn = (test: ListenTest, part: ListenPart) => test.talks.filter((t) => t.part === part);

export function listenScore(test: ListenTest, part: ListenPart, answers: Heard) {
  const questions = isShort(part) ? test.questions.filter((q) => q.part === part) : talksIn(test, part).flatMap((t) => t.questions);
  const done = questions.flatMap((q) => answers.get(`${test.id}-${q.n}`) ?? []);
  return { total: questions.length, done: done.length, correct: done.filter((e) => e.correct).length };
}

/** The next few new questions of a part; once all are answered, the missed ones, or else the whole part again. */
export function roundFor(test: ListenTest, part: ListenPart, answers: Heard): Round {
  const answer = (q: { n: number }) => answers.get(`${test.id}-${q.n}`);
  if (!isShort(part)) {
    const talks = talksIn(test, part), fresh = talks.find((t) => t.questions.some((q) => !answer(q)));
    if (fresh) return { test, part, again: false, talk: fresh, questions: fresh.questions };
    const missed = talks.filter((t) => t.questions.some((q) => !answer(q)!.correct)), lastHeard = (t: Talk) => answer(t.questions[0])!.last;
    const talk = (missed.length ? missed : talks).reduce((a, b) => (lastHeard(b) < lastHeard(a) ? b : a)); // take turns
    return { test, part, again: true, talk, questions: talk.questions };
  }
  const all = test.questions.filter((q) => q.part === part), fresh = all.filter((q) => !answer(q));
  if (fresh.length) return { test, part, again: false, questions: fresh.slice(0, fresh.length < ROUND + SMALLEST ? fresh.length : ROUND) };
  const missed = all.filter((q) => !answer(q)!.correct);
  return { test, part, again: true, questions: missed.length ? missed : all };
}

/** Carries on in the test heard last, then goes through the others in order. */
export function nextRound(tests: ListenTest[], events: LogEvent[]): Round | null {
  const answers = firstAnswers(events), last = [...answers].reduce<[string, number] | null>((a, [id, { t }]) => (a && a[1] > t ? a : [id, t]), null);
  const at = Math.max(0, last ? tests.findIndex((t) => t.id === splitId(last[0])[0]) : 0);
  for (const test of [...tests.slice(at), ...tests.slice(0, at)]) {
    for (const part of LISTEN_PARTS) { const { done, total } = listenScore(test, part, answers); if (done < total) return roundFor(test, part, answers); }
  }
  return null;
}

const TALK_ASKS: [RegExp, string][] = [
  [/look at the graphic/i, 'Đọc bảng trước khi nghe. Đoạn nghe thường nói thông tin khác trong bảng, bạn dò sang để ra đáp án.'],
  [/["“”]/, 'Hỏi ý của một câu nói: nghe câu ngay trước và ngay sau nó.'],
  [/\bnext\b/i, 'Hỏi việc sắp làm: nghe mấy câu cuối, chỗ có I’ll, let me, please.'],
  [/\b(problem|concern|worried|difficulty|delay)/i, 'Hỏi vấn đề: nghe sau but, actually, unfortunately, I’m afraid.'],
  [/\b(suggest|recommend|advise|offer|request|remind|invite|encourage)|\bask(s|ed)? .*\bto\b/i, 'Hỏi lời đề nghị hoặc yêu cầu: nghe chỗ có could you, why don’t, please, I can, I’ll.'],
  [/\bmainly\b|\bpurpose\b|\bdiscussing\b|\bmain (topic|point)|\bmost likely\b|^who (is|are)\b|^where (is|are|do|does)\b|\bwork\b/i, 'Hỏi chủ đề, nơi chốn hoặc nghề nghiệp: thường có ở 1-2 câu đầu.'],
  [/^(when|what time|how long|how many|how much)/i, 'Hỏi con số hoặc thời gian: đoạn nghe có thể nhắc nhiều số, nghe số đi cùng từ khóa.'],
];
/** Where to listen for the answer to a question of Parts 3 and 4. */
export const talkTip = (text: string) => TALK_ASKS.find(([pattern]) => pattern.test(text))?.[1] ?? 'Nhớ từ khóa của câu hỏi, rồi nghe chỗ nhắc tới nó hoặc từ đồng nghĩa.';

const ASKS: [RegExp, string][] = [
  [/^why don['’]t (you|we|i)\b|^(how|what) about\b/i, 'Đây là lời đề nghị, không phải hỏi lý do. Câu đáp thường là đồng ý (Sure, Sounds good) hoặc từ chối khéo.'],
  [/^when\b/i, 'When hỏi thời gian. Câu bắt đầu bằng Yes hoặc No thì loại.'],
  [/^where\b/i, 'Where hỏi nơi chốn. Câu bắt đầu bằng Yes hoặc No thì loại.'],
  [/^who/i, 'Who hỏi người. Đáp án hay là tên, chức vụ hoặc phòng ban.'],
  [/^why\b/i, 'Why hỏi lý do. Đáp án có thể không có chữ because.'],
  [/^how (long|often|soon)\b/i, 'How long, how often, how soon hỏi về thời gian. Câu bắt đầu bằng Yes hoặc No thì loại.'],
  [/^how (many|much)\b/i, 'How many, how much hỏi số lượng hoặc giá tiền. Câu bắt đầu bằng Yes hoặc No thì loại.'],
  [/^how\b/i, 'How hỏi cách làm hoặc tình hình. Câu bắt đầu bằng Yes hoặc No thì loại.'],
  [/^wh(at|ich)\b/i, 'Nghe kỹ danh từ ngay sau What hoặc Which. Câu bắt đầu bằng Yes hoặc No thì loại.'],
  [/^[^?]*\bor\b[^?]*\?/i, 'Câu hỏi có or: đáp án hay chọn một trong hai, hoặc nói cái nào cũng được.'],
  [/\?\s*$/, 'Câu hỏi Yes/No: đáp án có thể không có chữ Yes hay No, miễn là trả lời đúng ý.'],
];
const COMMON = new Set('about after again also been before being could does down each from have having here into just know like more much need only other over should some than that them then there these they this those very want well were what when where which while will with would your going'.split(' '));
const contentWords = (text: string) => (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !COMMON.has(w));

/** One or two short tips for a question that has been answered. */
export function listenTips(q: ListenQuestion): string[] {
  const wrong = q.lines.filter((_, i) => i !== q.answer), right = q.lines[q.answer];
  if (q.part === 1) {
    const being = wrong.some((l) => /\b(is|are) being \w+/i.test(l)) && !/\bbeing\b/i.test(right);
    return [being ? 'Nghe “being” + động từ: phải có người đang làm việc đó trong tranh. Không thấy thì loại.' : 'Nghe thấy đồ vật hoặc hành động không có trong tranh thì loại ngay.'];
  }
  const question = q.question ?? '', echo = contentWords(question).find((w) => !contentWords(right).includes(w) && wrong.some((l) => contentWords(l).includes(w)));
  return [ASKS.find(([pattern]) => pattern.test(question))?.[1] ?? 'Đây là câu nói, không phải câu hỏi. Chọn câu đáp lại hợp tình huống.', ...(echo ? [`Bẫy: đáp án sai lặp lại từ “${echo}” của câu hỏi. Nghe thấy từ giống hệt thì cẩn thận.`] : [])];
}
