// Due reviews are answered directly, because speed counts. Retries go step by step.
import { useState } from 'react';
import { device, findQuestion, shortDate } from '../lib/client.ts';
import { FAST_SECONDS, computeProgress, splitId, type ReviewState } from '../lib/rules.ts';
import { allEvents, record } from '../lib/store.ts';
import type { Group, Question } from '../lib/types.ts';
import { Frame, Notice, WithTest, type BarProps } from './frame.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import { AskInSteps, type Graded } from './steps.tsx';
import { OptionButtons, Passage, Prompt, Solution, highlight, passageMarks } from './text.tsx';

export type ReviewMode = 'review' | 'retry';
const MISSED = 'Chưa đúng. Câu này sẽ quay lại cuối lượt và ngày mai.';

export function ReviewSession({ questions, mode, onHome }: { questions: string[]; mode: ReviewMode; onHome: () => void }) {
  const [attempt] = useState(() => crypto.randomUUID()), [turn, setTurn] = useState(0), [missed, setMissed] = useState(false);
  const [queue, setQueue] = useState(() => questions.map((id): [string, ReviewMode] => [id, mode]));
  if (!queue.length) {
    return (
      <div className="page">
        <h1>Xong {questions.length} câu</h1>
        <p style={{ margin: '10px 0 20px' }}>Câu nào chưa thạo sẽ tự quay lại đúng ngày hẹn.</p>
        <button className="btn" onClick={onHome}>Về danh sách đề</button>
      </div>
    );
  }

  const [id, how] = queue[0], [testId, number] = splitId(id);
  const next = () => {
    setQueue([...queue.slice(1), ...(missed ? [[id, 'retry'] as [string, ReviewMode]] : [])]); // comes back at the end of this session
    setMissed(false);
    setTurn(turn + 1);
  };
  return (
    <WithTest id={testId} onHome={onHome}>
      {(test) => {
        const [group, question] = findQuestion(test, number);
        const save = async (result: Graded) => {
          setMissed(!result.correct);
          await record({ id: crypto.randomUUID(), t: Date.now(), type: 'answer', mode: how, device: device(), attempt, question: id, part: group.part, kind: question.kind, ...result });
        };
        const bar: BarProps = { left: 'Dừng', middle: `${how === 'retry' ? 'Làm lại' : 'Ôn'}, còn ${queue.length} câu`, right: test.title, onLeave: onHome };
        if (how === 'review') return <DirectAnswer key={turn} {...{ id, group, question, bar }} onSave={save} onNext={next} />;
        return (
          <AskInSteps key={turn} group={group} question={question} bar={bar} onNext={next} onGraded={async (result) => {
            await save(result);
            return result.correct ? 'Đúng. Ngày mai câu này sẽ quay lại để chắc là bạn nhớ.' : MISSED;
          }} />
        );
      }}
    </WithTest>
  );
}

interface DirectProps { id: string; group: Group; question: Question; bar: BarProps; onSave: (result: Graded) => Promise<void>; onNext: () => void }

function DirectAnswer({ id, group, question, bar, onSave, onNext }: DirectProps) {
  const timer = useStopwatch(), layout = group.passage ? 'split' : '';
  const [chosen, setChosen] = useState(false), [result, setResult] = useState<{ choice: number; correct: boolean; text: string }>();
  const choose = async (choice: number) => {
    if (chosen) return;
    setChosen(true);
    const state = () => computeProgress(allEvents()).questions[id];
    const seconds = timer.lap(), correct = choice === question.answer, before = state();
    await onSave({ choice, correct, seconds });
    setResult({ choice, correct, text: feedback(correct, seconds, before, state()) });
  };
  useKeys((key) => {
    if (result) { if (key === 'Enter' || key === 'ArrowRight') onNext(); } else if (key.length === 1 && 'abcd'.includes(key)) void choose('abcd'.indexOf(key));
  });

  if (!result) {
    return (
      <Frame key="question" bar={bar} layout={layout}>
        {group.passage && <Passage text={group.passage} />}
        <div className="question"><Prompt question={question} /><OptionButtons question={question} onPick={choose} /></div>
      </Frame>
    );
  }
  return (
    <Frame key="solution" bar={bar} layout={layout} actions={<button className="btn" data-next onClick={onNext}>Tiếp</button>}>
      {group.passage && <Passage text={group.passage} decorations={highlight(group.passage, passageMarks(question))} />}
      <div><Notice good={result.correct}>{result.text}</Notice><Solution group={group} question={question} choice={result.choice} withPassage={false} /></div>
    </Frame>
  );
}

function feedback(correct: boolean, seconds: number, before: ReviewState, after: ReviewState) {
  if (!correct) return MISSED;
  if (after.mastered) return 'Đúng 3 lần, câu này đã thạo.';
  if (after.level === before.level) return `Đúng nhưng mất ${Math.round(seconds)} giây. Cần trong ${FAST_SECONDS} giây, hẹn lại ngày ${shortDate(after.due)}.`;
  return `Đúng ${after.level}/3 lần. Gặp lại ngày ${shortDate(after.due)}.`;
}
