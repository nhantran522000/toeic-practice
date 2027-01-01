// Three ways in: continue a paused test, take a new one, or practise what went wrong.
import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { device, loadScreens, sourcesOf, titleOf, type Bank } from '../lib/client.ts';
import { startRun } from '../lib/exam-state.ts';
import { ALL_PARTS, SECTIONS } from '../lib/parts.ts';
import { currentFocus, openDraft, roundText, solvedParts, type Mistake } from '../lib/progress.ts';
import { buildScreens, candidatesFor, pickTest, practiceScreens, splitId } from '../lib/screens.ts';
import { isBlank } from '../lib/score.ts';
import { record } from '../lib/store.ts';
import type { Section } from '../lib/types.ts';
import type { Word } from '../lib/words.ts';
import { useStore, useRound } from './hooks.ts';
import { Button } from './ui/button.tsx';
import { WordRound } from './word-round.tsx';

const BOTH: Section[] = ['LR', 'SW'];
export function PracticeHome({ bank, onStart }: { bank: Bank; onStart: () => void }) {
  const { events } = useStore(), [step, setStep] = useState<'start' | 'continue' | 'new'>('start'), [asking, setAsking] = useState<Section>(), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const { words, questions, loading } = useRound(bank), [studying, setStudying] = useState<{ words: Word[]; questions: Mistake[] }>(); // the round that was started, which stays the same while its words are marked
  const focus = currentFocus(events), drafts = { LR: openDraft(events, 'LR'), SW: openDraft(events, 'SW') };
  const done = new Set(events.flatMap((e) => (e.type === 'answer' ? splitId(e.question)[0] : []))), exercise = bank.index.find((t) => t.exercise && !done.has(t.id));
  const paused = BOTH.flatMap((s) => drafts[s] ?? []), describe = (section: Section) => { const d = drafts[section]; return d ? `${titleOf(bank, d.test)}, đã làm ${Object.values(d.answers).filter((a) => !isBlank(a)).length} câu` : 'Không có đề đang dở'; };

  const run = (work: () => Promise<string | void>) => {
    setBusy(true);
    setProblem('');
    work().then((message) => { if (message) setProblem(message); else onStart(); }, () => setProblem('Không tải được đề. Kiểm tra mạng rồi thử lại.')).finally(() => setBusy(false));
  };
  const resume = (section: Section) => run(async () => {
    const draft = drafts[section]!, screens = await loadScreens(bank, draft.test, draft.parts);
    if (!screens.length) return 'Đề này không còn trong kho. Hãy làm đề mới.';
    startRun({ attempt: draft.attempt, mode: 'exam', section, test: draft.test, title: titleOf(bank, draft.test), parts: draft.parts, screens }, draft);
  });
  const begin = (section: Section) => run(async () => {
    const parts = focus[section], test = pickTest(candidatesFor(section, bank.index, bank.listening, bank.sw), solvedParts(events), parts), old = drafts[section];
    if (!test) return 'Chưa có đề nào đủ các Part bạn chọn. Vào Cài đặt để đổi.';
    const screens = await loadScreens(bank, test, parts);
    if (old) await record({ ...old, t: Date.now(), device: device(), discarded: true });
    startRun({ mode: 'exam', section, test, title: titleOf(bank, test), parts, screens });
  });
  const practise = (list: Mistake[]) => run(async () => {
    const ids = new Set(list.map((m) => m.question)), sources = await sourcesOf(bank, [...ids]);
    const screens = practiceScreens([...sources.values()].flatMap((s) => buildScreens(s, ALL_PARTS)), ids).sort((a, b) => ALL_PARTS.indexOf(a.part) - ALL_PARTS.indexOf(b.part));
    if (!screens.length) return 'Những câu này không còn trong kho đề.';
    startRun({ mode: 'practice', section: 'LR', test: '', title: 'Luyện tập', parts: [], screens });
  });
  const exercises = () => run(async () => {
    const { id, title } = exercise!;
    startRun({ mode: 'practice', section: 'LR', test: id, title, parts: [], screens: await loadScreens(bank, id, ALL_PARTS), exercise: true });
  });

  const message = problem && <p role="alert" data-problem className="text-bad">{problem}</p>;
  if (studying) return <WordRound words={studying.words} onLeave={() => setStudying(undefined)} onDone={() => { setStudying(undefined); if (studying.questions.length) practise(studying.questions); }} />;
  if (step === 'start') return (
    <div className="mx-auto max-w-xl space-y-3">
      <Choice name="continue" title="Tiếp tục đề cũ" note={paused.length ? paused.map((d) => titleOf(bank, d.test)).join(', ') : 'Không có đề đang dở'} disabled={busy || !paused.length} onClick={() => { setProblem(''); setStep('continue'); }} />
      <Choice name="new" title="Làm đề mới" note="Chọn ngẫu nhiên một đề chưa giải" disabled={busy} onClick={() => { setProblem(''); setStep('new'); }} />
      <Choice name="practise" title="Luyện tập" note={questions.length ? `${roundText(words.length, questions.length)} từng sai` : words.length ? `${words.length} từ cần ôn` : 'Hôm nay hết câu cần luyện'} disabled={busy || loading || !(words.length || questions.length)} onClick={() => { setProblem(''); if (words.length) setStudying({ words, questions }); else practise(questions); }} />
      <Choice name="exercise" title="Bài tập Claude giao" note={exercise?.title ?? 'Chưa có bài tập mới'} disabled={busy || !exercise} onClick={exercises} />
      {message}
    </div>
  );
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <Button variant="ghost" data-back-start className="-ml-3" onClick={() => { setStep('start'); setAsking(undefined); setProblem(''); }}><ChevronLeft />Quay lại</Button>
      {asking ? (
        <div data-confirm-new className="space-y-4 rounded-lg border p-4">
          <p>Đề đang dở sẽ bị bỏ: {describe(asking)}.</p>
          <div className="flex flex-wrap gap-2"><Button data-discard disabled={busy} onClick={() => begin(asking)}>Bỏ và làm đề mới</Button><Button variant="outline" disabled={busy} onClick={() => resume(asking)}>Làm tiếp đề dở</Button></div>
        </div>
      ) : BOTH.map((section) => (
        <Choice key={section} name={section} title={SECTIONS[section].name} disabled={busy || (step === 'continue' && !drafts[section])} note={step === 'continue' ? describe(section) : SECTIONS[section].long}
          onClick={() => (step === 'continue' ? resume(section) : drafts[section] ? setAsking(section) : begin(section))} />
      ))}
      {message}
    </div>
  );
}
function Choice({ name, title, note, disabled, onClick }: { name: string; title: string; note: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" data-choice={name} disabled={disabled} onClick={onClick} className="block w-full rounded-lg border border-control bg-card p-5 text-left outline-none hover:border-primary hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-55">
      <span className="block text-lg font-semibold">{title}</span><span className="block text-muted-foreground">{note}</span>
    </button>
  );
}
