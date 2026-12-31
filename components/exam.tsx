// The test itself: only questions and answers, laid out like the computer version of the test.
import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Clock, Flag, List } from 'lucide-react';
import { clock } from '../lib/client.ts';
import { addTime, go, isHidden, jumpTo, leave, needsMicrophone, needsSound, reply, saveNow, screenAt, spentOf, submit, track, useExam, writeNote, type Run } from '../lib/exam-state.ts';
import { isListening, isSw, partName, skillOf } from '../lib/parts.ts';
import { isBlank } from '../lib/score.ts';
import { cn } from '../lib/utils.ts';
import type { PartId, Screen } from '../lib/types.ts';
import { Checks } from './checks.tsx';
import { ListeningAudio } from './listening-audio.tsx';
import { QuestionPanel } from './question-panel.tsx';
import { Passage } from './text.tsx';
import { Button } from './ui/button.tsx';
import { Dialog } from './ui/dialog.tsx';
import { Textarea } from './ui/input.tsx';

const DIRECTIONS: Record<PartId, string> = {
  1: 'Listen, then choose the statement that best describes the picture.', 2: 'Listen, then choose the best response.',
  3: 'Listen to the conversation, then answer the questions.', 4: 'Listen to the talk, then answer the questions.',
  5: 'Choose the word or phrase that best completes the sentence.', 6: 'Read the text, then choose the best option for each blank.', 7: 'Read the text, then answer the questions.',
  S1: 'Read the text aloud.', S3: 'Describe the picture.', S5: 'Answer the question.', S8: 'Answer the question with the information provided.', S11: 'Give your opinion.',
  W1: 'Write one sentence about the picture. Use the two words given with it.', W6: 'Reply to the e-mail.', W8: 'Write an essay.',
};
const SELECTION_KEPT = 200, AUTOSAVE_SECONDS = 15, SLEEP_LIMIT = 2; // a longer gap between two ticks means the device was asleep

export function Exam({ onLeave, onResults }: { onLeave: () => void; onResults: (attempt: string) => void }) {
  const run = useExam((s) => s.run), at = useExam((s) => s.at), [ready, setReady] = useState(false);
  if (!run) return null;
  const pause = () => void leave().then(onLeave), ahead = run.screens.slice(at);
  if (!ready && needsSound(ahead) || !ready && needsMicrophone(ahead)) return <Checks microphone={needsMicrophone(ahead)} onStart={() => setReady(true)} onLeave={pause} />;
  return <Desk run={run} onLeave={pause} onSubmit={() => void submit().then(onResults)} />;
}

function Desk({ run, onLeave, onSubmit }: { run: Run; onLeave: () => void; onSubmit: () => void }) {
  const state = useExam(), { at, answers, times } = state, screen = screenAt(state), [first] = screen.questions;
  const [map, setMap] = useState(false), [side, setSide] = useState(true), [asking, setAsking] = useState(false), [tab, setTab] = useState<'text' | 'questions'>('text');
  const pane = useRef<HTMLDivElement>(null), left = run.limit - spentOf(times), last = run.screens.length - 1;
  const questions = run.screens.flatMap((s) => s.questions), blanks = questions.filter((q) => isBlank(answers[q.id])).length;
  const tabs = Boolean(screen.passage) && (screen.part === 6 || screen.part === 7 || screen.part === 'W6');

  useEffect(() => { pane.current?.querySelectorAll('[data-scroll]').forEach((e) => { e.scrollTop = 0; }); }, [at]);
  const move = (to: number) => { setTab('text'); go(to); };
  const jump = (id: string) => { setMap(false); setTab('questions'); jumpTo(id); requestAnimationFrame(() => document.querySelector(`[data-question="${id}"]`)?.scrollIntoView({ block: 'nearest' })); };

  const ticked = useRef(0), ticks = useRef(0);
  const tick = useEffectEvent(() => {
    const now = performance.now(), gap = (now - ticked.current) / 1000;
    ticked.current = now;
    if (document.hidden) return;
    addTime(Math.min(gap, SLEEP_LIMIT));
    if (++ticks.current % AUTOSAVE_SECONDS === 0) void saveNow();
  });
  useEffect(() => {
    ticked.current = performance.now();
    const timer = setInterval(() => tick(), 1000), onHide = () => { track(document.hidden ? 'away' : 'back'); if (document.hidden) void saveNow(); else ticked.current = performance.now(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onHide); };
  }, []);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || asking || map || (e.target as HTMLElement).closest('textarea, input[type=range]')) return;
    const option = 'abcd'.indexOf(e.key.toLowerCase()), radio = (e.target as HTMLElement).closest('input');
    if (e.key === 'ArrowLeft' && !radio) move(at - 1);
    else if (e.key === 'ArrowRight' && !radio) move(at + 1);
    else if (!isHidden(state) && screen.questions.length === 1 && e.key.length === 1 && option >= 0 && option < first.options.length) reply(first.id, { choice: option });
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  /** Text the learner marks with the mouse shows where they looked for a clue. */
  const onSelect = (e: ReactPointerEvent) => {
    const text = getSelection()?.toString().trim().slice(0, SELECTION_KEPT);
    if (text && !(e.target as HTMLElement).closest('textarea') && state.trace.at(-1)?.[3] !== text) track('select', screen.key, text);
  };

  const canNote = !isSw(screen.part), content = Boolean(screen.passage || screen.image || screen.audio);
  const grid = <QuestionGrid screens={run.screens} current={screen} onJump={jump} />;
  return (
    <div className="flex h-dvh flex-col pt-[env(safe-area-inset-top)]">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-1.5">
        <h1 className="truncate font-semibold">{run.title}</h1>
        <Button variant="soft" data-leave onClick={onLeave}>Thoát</Button>
      </header>
      <div className="relative flex items-center justify-between gap-2 border-b px-4 py-1.5 shadow-xs">
        <p className="text-sm font-semibold tracking-wide text-link">{skillOf(screen.part)}<span className="ml-2 font-normal tracking-normal whitespace-nowrap text-muted-foreground tabular-nums max-[359px]:hidden lg:hidden">Câu {first.n}{screen.questions.length > 1 && `-${screen.questions.at(-1)!.n}`}</span></p>
        <div className="flex items-center gap-3">
          {run.mode === 'exam' && <p data-clock className={cn('flex items-center gap-1.5 font-semibold whitespace-nowrap tabular-nums', left < 0 ? 'text-bad' : 'text-link')} role="timer"><Clock className="size-4" />{clock(left)}</p>}
          <Button data-submit onClick={() => setAsking(true)}>Nộp bài</Button>
        </div>
        <div className="absolute bottom-0 left-0 h-0.5 bg-primary" style={{ width: `${(100 * (at + 1)) / run.screens.length}%` }} />
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {tabs && (
            <div role="tablist" className="grid grid-cols-2 border-b lg:hidden">
              {([['text', 'Bài đọc'], ['questions', 'Câu hỏi']] as const).map(([id, label]) => <button key={id} type="button" role="tab" data-tab={id} aria-selected={tab === id} className="min-h-11 border-b-2 border-transparent font-medium text-muted-foreground aria-selected:border-primary aria-selected:text-link" onClick={() => setTab(id)}>{label}</button>)}
            </div>
          )}
          <div ref={pane} data-screen={screen.key} className={cn('min-h-0 flex-1 lg:grid lg:grid-cols-2 lg:overflow-hidden', !tabs && 'max-lg:overflow-y-auto')} data-scroll onPointerUp={onSelect}>
            <div className="max-lg:contents lg:flex lg:min-h-0 lg:flex-col lg:border-r lg:bg-muted">
            <section data-scroll className={cn('space-y-4 bg-muted p-4 lg:block lg:overflow-y-auto lg:p-6', content && 'lg:min-h-0 lg:flex-1', tabs && 'max-lg:h-full max-lg:overflow-y-auto', tabs && tab !== 'text' && 'max-lg:hidden')}>
              <h2 className="text-lg font-semibold text-link" lang="en">{DIRECTIONS[screen.part]}</h2>
              {isListening(screen.part) && <ListeningAudio key={screen.key} screen={screen} />}
              {screen.image && <Picture key={screen.image} src={screen.image} />}
              {screen.passage && <Passage text={screen.passage} header={!isSw(screen.part)} />}
            </section>
            {canNote && <Note key={screen.key} screen={screen} className={cn('hidden px-6 pb-6 lg:flex', content ? 'h-52 shrink-0 border-t pt-4' : 'min-h-0 flex-1')} />}
            </div>
            <section data-scroll className={cn('p-4 lg:block lg:overflow-y-auto lg:p-6', tabs && 'max-lg:h-full max-lg:overflow-y-auto', tabs && tab !== 'questions' && 'max-lg:hidden')}>
              <h2 className="mb-5 hidden text-lg font-semibold text-link lg:block" lang="en">Question</h2>
              <div className="space-y-8">{screen.questions.map((q) => <QuestionPanel key={q.id} screen={screen} question={q} />)}</div>
              {canNote && <Note key={screen.key} screen={screen} className="mt-6 flex h-44 lg:hidden" />}
            </section>
          </div>
          <footer className="flex items-center justify-between gap-2 border-t px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:justify-end">
            <Button variant="outline" data-back disabled={!at} onClick={() => move(at - 1)}><ChevronLeft />Câu trước</Button>
            <Button variant="soft" size="icon" data-map aria-label="Danh sách câu" className="lg:order-last" onClick={() => { if (matchMedia('(min-width: 1024px)').matches) setSide(!side); else setMap(true); }}><List /></Button>
            <Button data-next disabled={at === last} onClick={() => move(at + 1)}>Câu sau<ChevronRight /></Button>
          </footer>
        </div>
        {side && <aside className="hidden w-65 shrink-0 overflow-y-auto border-l bg-muted p-4 lg:block">{grid}</aside>}
      </div>

      <Dialog side open={map} onClose={() => setMap(false)} title="Danh sách câu">{grid}</Dialog>
      <Dialog open={asking} onClose={() => setAsking(false)} title="Nộp bài?">
        <p data-blanks>{blanks ? `Còn ${blanks} câu chưa làm. Câu bỏ trống tính là sai.` : 'Bạn đã làm hết các câu.'}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setAsking(false)}>Làm tiếp</Button>
          <Button data-confirm onClick={onSubmit}>Nộp bài</Button>
        </div>
      </Dialog>
    </div>
  );
}

function Note({ screen, className }: { screen: Screen; className: string }) {
  const text = useExam((s) => s.notes[screen.key] ?? ''), exercise = useExam((s) => s.run?.exercise), { n } = screen.questions[0], last = screen.questions.at(-1)!.n;
  return (
    <label className={cn('flex-col gap-2', className)}>
      <span className="font-semibold">Note câu {n}{last > n && `-${last}`}</span>
      <Textarea data-note value={text} maxLength={5000} className="min-h-0 flex-1 resize-none" placeholder={exercise ? 'Chỗ trống cần nghĩa gì? Từ nào bạn không biết? Ghi "không hiểu" cũng được' : 'Bạn đang nghĩ gì? Ví dụ: không hiểu từ nào, phân vân A với C, chọn vì thấy chữ gì'} onFocus={() => track('note')} onChange={(e) => writeNote(screen.key, e.target.value)} />
    </label>
  );
}

function Picture({ src }: { src: string }) {
  const [failed, setFailed] = useState(0);
  if (failed % 2) return <div className="space-y-2"><p className="text-bad">Không tải được hình. Kiểm tra mạng rồi thử lại.</p><Button variant="outline" onClick={() => setFailed(failed + 1)}>Thử lại</Button></div>;
  // eslint-disable-next-line @next/next/no-img-element -- pictures come from the question bank, with unknown sizes
  return <img src={src} alt="Hình của câu hỏi" className="max-lg:max-h-[38dvh] max-h-[60dvh] max-w-full rounded-md bg-white" onError={() => setFailed(failed + 1)} />;
}

function QuestionGrid({ screens, current, onJump }: { screens: Screen[]; current: Screen; onJump: (id: string) => void }) {
  const { answers, flags } = useExam();
  return [...Map.groupBy(screens, (s) => s.part)].map(([part, list]) => {
    const questions = list.flatMap((s) => s.questions), here = new Set(current.questions.map((q) => q.id));
    return (
      <section key={part} className="mb-5 border-b pb-5 last:border-0">
        <h3 className="mb-2 flex justify-between text-sm font-semibold"><span>{partName(part)}</span><span className="font-normal text-muted-foreground tabular-nums">{questions.filter((q) => !isBlank(answers[q.id])).length}/{questions.length}</span></h3>
        <div className="grid grid-cols-5 gap-1.5">
          {questions.map((q) => {
            const done = !isBlank(answers[q.id]), flagged = flags.includes(q.id);
            return (
              <button key={q.id} type="button" data-jump={q.id} data-done={done || undefined} aria-current={here.has(q.id) || undefined} aria-label={[`Câu ${q.n}`, done ? 'đã làm' : 'chưa làm', flagged && 'đã đánh dấu'].filter(Boolean).join(', ')} onClick={() => onJump(q.id)}
                className="relative grid h-11 place-items-center rounded-md border bg-background text-sm text-muted-foreground tabular-nums outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 aria-current:border-2 aria-current:border-link aria-current:font-semibold aria-current:text-link data-done:border-primary data-done:bg-primary data-done:text-primary-foreground">
                {q.n}{flagged && <Flag className="absolute top-0.5 right-0.5 size-3 fill-bad text-bad" />}
              </button>
            );
          })}
        </div>
      </section>
    );
  });
}
