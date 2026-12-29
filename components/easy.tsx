// The easiest mode: one screen per question with every hint shown, two wrong options crossed out,
// and only the answer left to tap.
import { useState } from 'react';
import { LETTERS } from '../lib/client.ts';
import { easyHints } from '../lib/easy.ts';
import { excerpt } from '../lib/practice.ts';
import { Frame, Notice } from './frame.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import type { AskProps } from './steps.tsx';
import { English, Prompt, Solution, Source, meaningText, passageMarks, highlight } from './text.tsx';

export function AskEasy({ group, question, bar, onGraded, onNext, onFinish }: AskProps) {
  const timer = useStopwatch(), [hints] = useState(() => easyHints(question)), [shown] = useState(() => excerpt(group, question) ?? group);
  const [full, setFull] = useState(false), [chosen, setChosen] = useState(false), [result, setResult] = useState<{ choice: number; correct: boolean; message: string }>();
  const choose = async (choice: number) => {
    if (chosen || !question.options[choice] || hints.dropped.includes(choice)) return;
    setChosen(true);
    const correct = choice === question.answer;
    setResult({ choice, correct, message: await onGraded({ choice, correct, seconds: timer.lap() }) });
  };
  useKeys((key) => {
    if (result) { if (key === 'Enter' || key === 'ArrowRight') onNext(); } else if (key.length === 1) void choose('abcd'.indexOf(key));
  });
  const { passage } = full ? group : shown;
  const source = passage && <Source text={passage} full={full} onToggle={shown.passage === group.passage ? undefined : () => setFull(!full)} decorations={highlight(passage, passageMarks(question))} />;
  const layout = group.passage ? 'split passage-last' : '';

  if (result) {
    return (
      <Frame key="solution" bar={bar} layout={layout} actions={<>{onFinish && <button className="btn secondary" data-finish onClick={onFinish}>Kết thúc ở đây</button>}<button className="btn" data-next onClick={onNext}>Câu tiếp</button></>}>
        <div><Notice good={result.correct}>{result.message}</Notice><Solution group={group} question={question} choice={result.choice} withPassage={false} /></div>
        {source}
      </Frame>
    );
  }
  return (
    <Frame key="question" bar={bar} layout={layout}>
      <div>
        <p className="hint">{hints.kind}</p>
        <Prompt question={question} marks={question.marks} />
        <div className="options" data-question={question.n}>
          {question.options.map((o, i) => (
            <button key={i} data-option={i} className={hints.dropped.includes(i) ? 'dropped' : ''} disabled={chosen || hints.dropped.includes(i)} onClick={() => choose(i)}>
              <b>{LETTERS[i]}</b><span><English>{o[0]}</English><small>{meaningText(o)}</small></span>
            </button>
          ))}
        </div>
        <div className="solution" data-hints>
          <p className="dim small">Gợi ý, chỗ ___ là đáp án</p>
          {hints.notes.length > 0 && <ul className="clues">{hints.notes.map((n, i) => <li key={i}><mark className="clue en" lang="en">{n.text}</mark> {n.note}</li>)}</ul>}
          <ol>{hints.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </div>
      </div>
      {source}
    </Frame>
  );
}
