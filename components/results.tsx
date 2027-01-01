import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, Clock, X } from 'lucide-react';
import { LETTERS, clock, device, sourcesOf, titleOf, type Bank } from '../lib/client.ts';
import { placeMarks } from '../lib/marks.ts';
import { ALL_PARTS, isSpeaking, isSw, partName } from '../lib/parts.ts';
import { answersOf, gradesOf, isEmpty } from '../lib/progress.ts';
import { fullTestScore } from '../lib/score.ts';
import { buildScreens, solutionOf, splitId, type Sources } from '../lib/screens.ts';
import { record } from '../lib/store.ts';
import { cn } from '../lib/utils.ts';
import type { AnswerEvent, DraftEvent, ExamQuestion, GradeEvent, PartId, RedoEvent, ResponseEvent, Screen, SubmitEvent } from '../lib/types.ts';
import { Explanation } from './explanation.tsx';
import { useRecording, useStore } from './hooks.ts';
import { Number } from './question-panel.tsx';
import { English, Passage } from './text.tsx';
import { Button } from './ui/button.tsx';
import { Card, CardTitle } from './ui/card.tsx';

/** `hidden`: a missed question of a test, until it was tried again or its answer was looked up. */
interface Entry { event: AnswerEvent | ResponseEvent; screen: Screen; question: ExamQuestion; sources: Sources; grade?: GradeEvent; note?: string; redo?: RedoEvent; hidden: boolean }

export function Results({ bank, attempt, onHome }: { bank: Bank; attempt: string; onHome: () => void }) {
  const { events } = useStore(), list = answersOf(events, attempt), submit = events.find((e): e is SubmitEvent => e.type === 'submit' && e.attempt === attempt);
  const { data, isError, refetch } = useQuery({ queryKey: ['sources', attempt], queryFn: () => sourcesOf(bank, list.map((e) => e.question)), staleTime: Infinity });
  const back = <Button variant="ghost" data-home className="-ml-3" onClick={onHome}><ChevronLeft />Về trang chính</Button>;
  if (isError) return <Page>{back}<p>Không tải được đề để xem lại. Kiểm tra mạng rồi thử lại.</p><Button onClick={() => void refetch()}>Thử lại</Button></Page>;
  if (!data) return <Page>{back}<p className="text-muted-foreground">Đang tải…</p></Page>;

  const notes = events.find((e): e is DraftEvent => e.type === 'draft' && e.attempt === attempt)?.notes;
  const redone = new Map(events.flatMap((e) => (e.type === 'redo' && e.attempt === attempt ? [[e.question, e] as const] : [])));
  const grades = gradesOf(events), screens = new Map([...data].map(([id, sources]) => [id, buildScreens(sources, ALL_PARTS)]));
  const entries = list.flatMap((event): Entry[] => {
    const [test] = splitId(event.question), screen = screens.get(test)?.find((s) => s.questions.some((q) => q.id === event.question)), redo = redone.get(event.question);
    return screen ? [{ event, screen, question: screen.questions.find((q) => q.id === event.question)!, sources: data.get(test)!, grade: grades.get(event.id), note: notes?.[screen.key]?.trim(), redo, hidden: Boolean(submit) && event.type === 'answer' && !event.correct && !redo }] : [];
  }).sort((a, b) => ALL_PARTS.indexOf(a.question.part) - ALL_PARTS.indexOf(b.question.part) || a.question.n - b.question.n);
  const chosen = entries.filter((e) => e.event.type === 'answer'), written = entries.filter((e) => e.event.type === 'response');
  const wrong = chosen.filter((e) => !right(e)), correct = chosen.filter(right), estimate = submit && fullTestScore(chosen.map((e) => e.event as AnswerEvent));
  return (
    <Page>
      {back}
      <h1 className="text-xl font-semibold">{submit ? `Kết quả ${titleOf(bank, submit.test)}` : 'Kết quả luyện tập'}</h1>
      {chosen.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4"><p data-score className="text-4xl font-semibold">{correct.length}/{chosen.length}</p>{submit && <p className="text-muted-foreground">Thời gian {clock(submit.seconds)}</p>}</div>
          {estimate && <p data-estimate className="mt-1">Khoảng {estimate} điểm trên thang 10-990. Đây là số ước tính.</p>}
          <dl className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">{[...Map.groupBy(chosen, (e) => e.question.part)].map(([part, some]) => <div key={part}><dt className="text-sm text-muted-foreground">{partName(part)}</dt><dd className="font-semibold tabular-nums">{some.filter(right).length}/{some.length}</dd></div>)}</dl>
        </Card>
      )}
      {written.length > 0 && <Section title="Speaking và Writing" entries={written} />}
      {wrong.length > 0 && <Section title={`Câu sai (${wrong.length})`} entries={wrong} />}
      {correct.length > 0 && <Section title={`Câu đúng (${correct.length})`} entries={correct} />}
    </Page>
  );
}
const Page = ({ children }: { children: ReactNode }) => <main className="mx-auto w-full max-w-3xl space-y-4 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16">{children}</main>;
const right = ({ event }: Entry) => event.type === 'answer' && event.correct;

function Section({ title, entries }: { title: string; entries: Entry[] }) {
  return <Card><CardTitle>{title}</CardTitle><div className="divide-y">{entries.map((e) => <Item key={e.event.id} entry={e} />)}</div></Card>;
}

function status({ event, grade }: Entry): [icon: ReactNode, text: string, color: string] {
  const good = <Check className="size-4" />, bad = <X className="size-4" />;
  if (event.type === 'answer') return event.correct ? [good, LETTERS[event.choice!], 'text-good'] : [bad, event.choice === null ? 'Bỏ trống' : `Bạn chọn ${LETTERS[event.choice]}`, 'text-bad'];
  if (isEmpty(event)) return [bad, 'Bỏ trống', 'text-bad'];
  return grade ? [grade.passed ? good : bad, `${grade.score}/${grade.max}, ${grade.passed ? 'đạt' : 'chưa đạt'}`, grade.passed ? 'text-good' : 'text-bad'] : [<Clock key="c" className="size-4" />, 'Chờ chấm', 'text-muted-foreground'];
}
const label = (part: PartId) => (isSw(part) ? (isSpeaking(part) ? 'Speaking' : 'Writing') : partName(part));

function Item({ entry }: { entry: Entry }) {
  const { event, question, screen, redo, hidden } = entry, [open, setOpen] = useState(false), [explained, setExplained] = useState(false), [icon, text, color] = status(entry); // the content is drawn when opened
  const answer = question.answer !== undefined && !right(entry) && !hidden ? `Đáp án ${LETTERS[question.answer]}` : '';
  const solution = explained && solutionOf(question.id, entry.sources), marks = solution ? placeMarks(solution, screen.passage ?? '') : undefined; // shown with the explanation
  return (
    <details data-item={question.id} onToggle={(e) => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
      <summary className="flex min-h-13 list-none flex-wrap items-center gap-x-3 gap-y-0 py-2 [&::-webkit-details-marker]:hidden">
        <Number>{question.n}</Number><span className="text-muted-foreground">{label(question.part)}</span>
        <span className={cn('ml-auto flex items-center gap-1.5', color)}>{icon}{text}</span>{answer && <span data-answer className="font-medium text-good">{answer}</span>}
      </summary>
      {open && (
        <div className="space-y-4 pt-1 pb-5">
          {screen.audio && <audio controls preload="none" src={screen.audio} className="w-full" />}
          {/* eslint-disable-next-line @next/next/no-img-element -- pictures come from the question bank, with unknown sizes */}
          {screen.image && <img src={screen.image} alt="Hình của câu hỏi" className="max-h-96 max-w-full rounded-md bg-white" />}
          {screen.passage && <Passage text={screen.passage} marks={marks?.passage} header={!isSw(screen.part)} className="rounded-md bg-muted p-4" />}
          {question.text && <p className="font-semibold"><English marks={marks?.question}>{question.text}</English></p>}
          {entry.note && <div data-my-note><p className="font-medium">Note của bạn</p><p className="mt-1 rounded-md border p-3 whitespace-pre-line">{entry.note}</p></div>}
          {event.type !== 'answer' ? <Reply event={event} grade={entry.grade} /> : hidden ? <Redo question={question} attempt={event.attempt} /> : (
            <>
              {redo && redo.choice !== null && <p data-redo-result className={cn('font-medium', redo.correct ? 'text-good' : 'text-bad')}>Thử lại: {redo.correct ? `đúng, ${LETTERS[redo.choice]}` : `sai, bạn chọn ${LETTERS[redo.choice]}`}</p>}
              <Choices question={question} choice={event.choice} />
              <details data-explain onToggle={(e) => setExplained(e.currentTarget.open)}><summary className="flex min-h-11 items-center font-medium text-link">Xem giải thích</summary><Explanation id={question.id} sources={entry.sources} /></details>
            </>
          )}
        </div>
      )}
    </details>
  );
}
const saveRedo = (question: ExamQuestion, attempt: string, choice: number | null) =>
  void record({ type: 'redo', id: `redo-${attempt}-${question.id}`, t: Date.now(), device: device(), attempt, question: question.id, choice, correct: choice === question.answer });
const DOUBLE_CLICK = 400; // the options appear where the button was, so the second click of a double click would choose one
/** One more try before the answer is shown. It is saved for Claude to read, and never changes the score. */
function Redo({ question, attempt }: { question: ExamQuestion; attempt: string }) {
  const [opened, setOpened] = useState<number>();
  const save = (choice: number | null) => saveRedo(question, attempt, choice);
  if (opened === undefined) return <div className="flex flex-wrap gap-2"><Button data-redo onClick={(e) => setOpened(e.timeStamp)}>Thử lại</Button><Button variant="outline" data-look onClick={() => save(null)}>Xem đáp án</Button></div>;
  return (
    <ul className="space-y-2">
      {question.options.map((text, i) => <li key={i}><button type="button" data-redo-option={i} className="min-h-11 w-full rounded-md border border-control px-4 py-2.5 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50" onClick={(e) => { if (e.timeStamp - opened > DOUBLE_CLICK) save(i); }}>{LETTERS[i]}{text && <>. <English>{text}</English></>}</button></li>)}
    </ul>
  );
}
function Choices({ question, choice }: { question: ExamQuestion; choice: number | null }) {
  return (
    <ul className="space-y-2">
      {question.options.map((text, i) => (
        <li key={i} className={cn('flex items-center justify-between gap-3 rounded-md border px-4 py-2.5', i === question.answer ? 'border-good bg-good-soft' : i === choice && 'border-bad bg-bad-soft')}>
          <span>{LETTERS[i]}{text && <>. <English>{text}</English></>}</span>
          {i === question.answer ? <Check aria-label="Đáp án đúng" className="size-4 shrink-0 text-good" /> : i === choice && <X aria-label="Bạn chọn" className="size-4 shrink-0 text-bad" />}
        </li>
      ))}
    </ul>
  );
}
function Reply({ event, grade }: { event: ResponseEvent; grade?: GradeEvent }) {
  const recording = useRecording(event.recording);
  return (
    <>
      {recording && <div><p className="font-medium">Bài nói của bạn</p><audio data-recording controls src={recording} className="mt-1 w-full" /></div>}
      {event.text && <div><p className="font-medium">Bài viết của bạn</p><p lang="en" className="mt-1 rounded-md border p-3 whitespace-pre-line">{event.text}</p></div>}
      {grade && <div data-grade><p className="font-medium">Nhận xét</p><p className="whitespace-pre-line">{grade.comment}</p></div>}
      {grade?.sample && <div><p className="font-medium">Bài mẫu của Claude</p><p lang="en" className="mt-1 rounded-md bg-muted p-3 whitespace-pre-line">{grade.sample}</p></div>}
    </>
  );
}
