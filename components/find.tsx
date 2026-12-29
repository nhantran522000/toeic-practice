// A short unseen passage a day: tap the sentence that proves the answer, without having to choose one.
import { useEffect, useState } from 'react';
import { device, loadAllTests } from '../lib/client.ts';
import { cluesFor } from '../lib/grading.ts';
import { countWords, pickReading, readingLength } from '../lib/practice.ts';
import { computeProgress } from '../lib/rules.ts';
import { allEvents, record } from '../lib/store.ts';
import type { Group, Question, StepLog, TestEntry } from '../lib/types.ts';
import { LoadError, Loading, type BarProps } from './frame.tsx';
import { useScrollTop, useStopwatch } from './hooks.ts';
import { ClueStage } from './steps.tsx';
import { Solution } from './text.tsx';

export function FindEvidence({ index, onHome }: { index: TestEntry[]; onHome: () => void }) {
  const [reading, setReading] = useState<ReturnType<typeof pickReading>>(), [attempt] = useState(() => crypto.randomUUID());
  const [at, setAt] = useState(0), [right, setRight] = useState(0);
  useEffect(() => {
    let active = true;
    void loadAllTests(index).then((tests) => {
      const events = allEvents();
      if (active) setReading(pickReading(tests, computeProgress(events).seen, readingLength(events)));
    });
    return () => { active = false; };
  }, [index]);
  if (reading === undefined) return <Loading />;
  if (!reading) return <LoadError onHome={onHome} />;

  const { test, group, questions } = reading, question = questions[at];
  if (!question) return <Finished right={right} total={questions.length} onHome={onHome} />;
  const save = async (clue: NonNullable<StepLog['clue']>) => {
    if (clue.correct) setRight(right + 1);
    await record({
      id: `${attempt}-${question.n}`, t: Date.now(), type: 'answer', mode: 'find', device: device(), attempt, question: `${test}-${question.n}`, part: 7, kind: question.kind,
      choice: null, correct: clue.correct, seconds: clue.seconds, steps: { clue, eliminate: { list: [], wrong: false }, meaning: false },
    });
  };
  const bar: BarProps = { left: 'Dừng', middle: `Tìm bằng chứng ${at + 1}/${questions.length}`, right: `${countWords(group.passage)} từ`, onLeave: onHome };
  return <FindOne key={question.n} group={group} question={question} bar={bar} onSave={save} onNext={() => setAt(at + 1)} />;
}

function FindOne({ group, question, bar, onSave, onNext }: { group: Group; question: Question; bar: BarProps; onSave: (clue: NonNullable<StepLog['clue']>) => Promise<void>; onNext: () => void }) {
  const timer = useStopwatch(), [search] = useState(() => cluesFor(group, question)), [steps, setSteps] = useState<StepLog>({ eliminate: { list: [], wrong: false }, meaning: false });
  return (
    <ClueStage group={group} question={question} bar={bar} trail={null} search={search} colors={new Map()} steps={steps} lap={timer.lap} onNext={onNext}
      onDone={(clue) => { if (clue && !steps.clue) { setSteps({ ...steps, clue }); void onSave(clue); } }}
      solution={<Solution group={group} question={question} choice={null} withPassage={false} withPrompt={false} />} />
  );
}

function Finished({ right, total, onHome }: { right: number; total: number; onHome: () => void }) {
  useScrollTop();
  return (
    <div className="page">
      <h1>Tìm đúng {right}/{total} chỗ</h1>
      <p style={{ margin: '10px 0 20px' }}>Mỗi ngày bạn tìm đúng từ 70%, bài hôm sau sẽ dài thêm một chút.</p>
      <button className="btn" onClick={onHome}>Về danh sách đề</button>
    </div>
  );
}
