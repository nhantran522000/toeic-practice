// Practice after a miss. Fresh questions of the same kind are answered directly, because speed counts;
// a question missed here, or retried from the results, is then taken step by step.
import { useEffect, useState } from 'react';
import { device, findQuestion, loadAllTests, shortDate } from '../lib/client.ts';
import { excerpt, pickSimilar, type Pick } from '../lib/practice.ts';
import { FAST_SECONDS, INTERVALS, ROUND, computeProgress, splitId, type DailyPlan, type SkillState } from '../lib/rules.ts';
import { allEvents, record } from '../lib/store.ts';
import type { Group, Question, TestEntry } from '../lib/types.ts';
import { Frame, LoadError, Loading, Notice, WithTest, type BarProps } from './frame.tsx';
import { useKeys, useScrollTop, useStopwatch } from './hooks.ts';
import { AskInSteps, type Graded } from './steps.tsx';
import { OptionButtons, Passage, Prompt, Solution, highlight, passageMarks } from './text.tsx';

/** `skill` is set for a fresh question and missing for a retry. Retries of fresh questions keep the excerpt. */
interface Item { id: string; skill?: string; short: boolean }
const MISSED = 'Chưa đúng. Cuối lượt bạn làm lại câu này, ngày mai có câu mới cùng dạng.';

export function SimilarSession({ index, rounds, onHome }: { index: TestEntry[]; rounds: DailyPlan['rounds']; onHome: () => void }) {
  const [picks, setPicks] = useState<Pick[]>();
  useEffect(() => {
    let active = true;
    void loadAllTests(index).then((tests) => {
      const { seen } = computeProgress(allEvents()), chosen = new Set(seen);
      const perSkill = rounds.map(({ skill, count }) => {
        const list = pickSimilar(skill, tests, chosen, count);
        for (const p of list) chosen.add(p.id);
        return list;
      });
      // One question of every kind first, then the second ones, so the kind has to be recognised each time.
      if (active) setPicks(Array.from({ length: ROUND }, (_, i) => perSkill.flatMap((list) => list[i] ?? [])).flat());
    });
    return () => { active = false; };
  }, [index, rounds]);
  if (!picks) return <Loading />;
  if (!picks.length) return <LoadError onHome={onHome} />;
  return <Session items={picks.map((p) => ({ ...p, short: true }))} onHome={onHome} />;
}
export const RetrySession = ({ questions, onHome }: { questions: string[]; onHome: () => void }) => <Session items={questions.map((id) => ({ id, short: false }))} onHome={onHome} />;

function Session({ items, onHome }: { items: Item[]; onHome: () => void }) {
  const [attempt] = useState(() => crypto.randomUUID()), [turn, setTurn] = useState(0), [missed, setMissed] = useState(false), [queue, setQueue] = useState(items);
  if (!queue.length) return <Finished count={items.length} onHome={onHome} />;

  const [item] = queue, { id, skill, short } = item, [testId, number] = splitId(id);
  const next = () => {
    setQueue([...queue.slice(1), ...(missed ? [{ id, short }] : [])]); // comes back at the end of this session
    setMissed(false);
    setTurn(turn + 1);
  };
  return (
    <WithTest id={testId} onHome={onHome}>
      {(test) => {
        const [group, question] = findQuestion(test, number), shown = (short && excerpt(group, question)) || group;
        const save = async (result: Graded & { fullPassage?: boolean }) => {
          setMissed(!result.correct);
          await record({ id: crypto.randomUUID(), t: Date.now(), type: 'answer', mode: skill ? 'similar' : 'retry', device: device(), attempt, question: id, part: group.part, kind: question.kind, ...(skill && { skill }), ...result });
        };
        const bar: BarProps = { left: 'Dừng', middle: `${skill ? 'Luyện' : 'Làm lại'}, còn ${queue.length} câu`, right: test.title, onLeave: onHome };
        if (skill) return <DirectAnswer key={turn} {...{ skill, group, shown, question, bar }} onSave={save} onNext={next} />;
        return (
          <AskInSteps key={turn} group={shown} question={question} bar={bar} onNext={next} onGraded={async (result) => {
            await save(result);
            return result.correct ? 'Đúng. Từ ngày mai app đưa câu mới cùng dạng để chắc là bạn hiểu.' : MISSED;
          }} />
        );
      }}
    </WithTest>
  );
}

function Finished({ count, onHome }: { count: number; onHome: () => void }) {
  useScrollTop();
  return (
    <div className="page">
      <h1>Xong {count} câu</h1>
      <p style={{ margin: '10px 0 20px' }}>Dạng nào chưa thạo sẽ có câu mới vào đúng ngày hẹn.</p>
      <button className="btn" onClick={onHome}>Về danh sách đề</button>
    </div>
  );
}

interface DirectProps {
  skill: string; group: Group; question: Question; bar: BarProps;
  /** The group with its passage cut down to the evidence. */
  shown: Group;
  onSave: (result: Graded & { fullPassage?: boolean }) => Promise<void>; onNext: () => void;
}

function DirectAnswer({ skill, group, shown, question, bar, onSave, onNext }: DirectProps) {
  const timer = useStopwatch(), layout = group.passage ? 'split' : '', isExcerpt = shown.passage !== group.passage;
  const [full, setFull] = useState(false), [chosen, setChosen] = useState(false), [result, setResult] = useState<{ choice: number; correct: boolean; text: string }>();
  const { passage } = full ? group : shown;
  const choose = async (choice: number) => {
    if (chosen) return;
    setChosen(true);
    const state = () => computeProgress(allEvents()).skills[skill];
    const seconds = timer.lap(), correct = choice === question.answer, before = state();
    await onSave({ choice, correct, seconds, ...(full && { fullPassage: true }) });
    setResult({ choice, correct, text: feedback(correct, seconds, before, state()) });
  };
  useKeys((key) => {
    if (result) { if (key === 'Enter' || key === 'ArrowRight') onNext(); } else if (key.length === 1 && 'abcd'.includes(key)) void choose('abcd'.indexOf(key));
  });
  const source = passage && (
    <div className="source">
      {isExcerpt && <p className="dim small row between">{full ? 'Cả bài' : 'Đoạn trích quanh bằng chứng'}<button data-full onClick={() => setFull(!full)}>{full ? 'Xem đoạn trích' : 'Xem cả bài'}</button></p>}
      <Passage text={passage} decorations={result && highlight(passage, passageMarks(question))} />
    </div>
  );

  if (!result) {
    return (
      <Frame key="question" bar={bar} layout={layout}>
        {source}
        <div className="question"><Prompt question={question} /><OptionButtons question={question} onPick={choose} /></div>
      </Frame>
    );
  }
  return (
    <Frame key="solution" bar={bar} layout={layout && `${layout} passage-last`} actions={<button className="btn" data-next onClick={onNext}>Tiếp</button>}>
      <div><Notice good={result.correct}>{result.text}</Notice><Solution group={group} question={question} choice={result.choice} withPassage={false} /></div>
      {source}
    </Frame>
  );
}

function feedback(correct: boolean, seconds: number, before: SkillState, after: SkillState) {
  if (!correct) return MISSED;
  if (after.mastered && !before.mastered) return `Đúng. Bạn đã thạo dạng này, qua đủ ${INTERVALS.length} lượt.`;
  if (after.level > before.level) return `Đúng, xong lượt ${after.level}/${INTERVALS.length} của dạng này. Lượt sau ngày ${shortDate(after.due)}.`;
  if (after.streak > before.streak) return `Đúng. Còn ${ROUND - after.streak} câu nữa của dạng này.`;
  if (after.due !== before.due) return `Đúng nhưng mất ${Math.round(seconds)} giây. Lượt cuối cần trong ${FAST_SECONDS} giây, hẹn lại ngày ${shortDate(after.due)}.`;
  return 'Đúng. Dạng này vừa sai hôm nay, nên ngày mai bạn luyện tiếp.';
}
