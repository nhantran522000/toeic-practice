// The easiest mode: a question starts as in the real test. The guide is a note beside or below it: first
// the clue and the formula, then the wrong options are crossed out so only the answer is left.
import { useEffect, useRef, useState } from 'react';
import { LETTERS } from '../lib/client.ts';
import { guideFor, type GuideStep } from '../lib/easy.ts';
import { excerpt } from '../lib/practice.ts';
import { Frame, Notice } from './frame.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import type { AskProps } from './steps.tsx';
import { English, Prompt, Solution, Source, highlight, meaningText, passageMarks } from './text.tsx';

/** One guide step, written in the page next to the question. */
function Note({ step: { title, formula, lines, tip }, clue }: { step: GuideStep; clue?: string }) {
  return (
    <section>
      <h2>{title}</h2>
      {clue && <p><mark className="clue en" lang="en">{clue}</mark></p>}
      {formula && <p className="formula">{formula}</p>}
      {lines.map((line) => <p key={line}>{line}</p>)}
      {tip && <p className="tip"><b>Mẹo:</b> {tip}</p>}
    </section>
  );
}

export function AskEasy({ group, question, bar, onGraded, onNext, onFinish }: AskProps) {
  const { answer } = question, { clue, steps } = guideFor(question, group.part), timer = useStopwatch(), notes = useRef<HTMLElement>(null);
  const [shown] = useState(() => excerpt(group, question) ?? group);
  /** Guide steps seen so far: 1 shows the clues and meanings, 2 crosses out the wrong options. */
  const [seen, setSeen] = useState(0);
  const [full, setFull] = useState(false), [chosen, setChosen] = useState(false), [result, setResult] = useState<{ choice: number; correct: boolean; message: string }>();
  const clues = seen > 0 || Boolean(result), dropped = (option: number) => seen > 1 && option !== answer;
  useEffect(() => { if (seen) notes.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [seen]);

  const choose = async (choice: number) => {
    if (chosen || !question.options[choice] || dropped(choice)) return;
    setChosen(true);
    const correct = choice === answer;
    setResult({ choice, correct, message: await onGraded({ choice, correct, seconds: timer.lap(), hints: seen }) });
  };
  const advance = () => (seen < 2 ? setSeen(seen + 1) : void choose(answer));
  useKeys((key) => {
    if (key.length === 1) { if (!result) void choose('abcd'.indexOf(key)); } else if (key === 'Enter' || key === 'ArrowRight') { if (result) onNext(); else if (!chosen) advance(); }
  });

  // The whole passage at first, as in the test; the excerpt once the evidence is known.
  const isExcerpt = clues && shown.passage !== group.passage, { passage } = isExcerpt && !full ? shown : group;
  const source = passage && <Source text={passage} full={full} onToggle={isExcerpt ? () => setFull(!full) : undefined} decorations={clues ? highlight(passage, passageMarks(question)) : undefined} />;
  const layout = group.passage ? 'split passage-last' : '';

  if (result) {
    return (
      <Frame key="solution" bar={bar} layout={layout} actions={<>{onFinish && <button className="btn secondary" data-finish onClick={onFinish}>Kết thúc ở đây</button>}<button className="btn" data-next onClick={onNext}>Câu tiếp</button></>}>
        <div><Notice good={result.correct}>{result.message}</Notice><Solution group={group} question={question} choice={result.choice} withPassage={false} brief={seen > 1} /></div>
        {source}
      </Frame>
    );
  }

  const note = seen > 0 && <aside ref={notes} className="notes" aria-live="polite">{steps.slice(0, seen).map((step, i) => <Note key={step.title} step={step} clue={i ? undefined : clue} />)}</aside>;
  return (
    <Frame key="question" bar={bar} layout={layout || (seen ? 'noted' : '')} actions={<button className="btn" data-guide disabled={chosen} onClick={advance}>{['Hướng dẫn', 'Loại đáp án', `Chọn ${LETTERS[answer]}`][seen]}</button>}>
      <div>
        <Prompt question={question} marks={clues ? question.marks : []} />
        <div className="options" data-question={question.n}>
          {question.options.map((o, i) => (
            <button key={i} data-option={i} className={dropped(i) ? 'dropped' : ''} disabled={chosen || dropped(i)} onClick={() => choose(i)}>
              <b>{LETTERS[i]}</b><span><English>{o[0]}</English>{clues && <small>{meaningText(o)}</small>}</span>
            </button>
          ))}
        </div>
        {group.passage && note}
      </div>
      {group.passage ? source : note}
    </Frame>
  );
}
