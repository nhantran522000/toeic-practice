// The easiest mode: a question starts as in the real test. Each tap on "Bước tiếp" first says how to
// think about a step, and the next tap shows its result, so there is always something to try first.
import { useState } from 'react';
import { LETTERS } from '../lib/client.ts';
import { easyHints, guidedSteps } from '../lib/easy.ts';
import { excerpt } from '../lib/practice.ts';
import { Frame, Notice } from './frame.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import type { AskProps } from './steps.tsx';
import { English, Prompt, Solution, Source, highlight, meaningText, passageMarks } from './text.tsx';

export function AskEasy({ group, question, bar, onGraded, onNext, onFinish }: AskProps) {
  const { part } = group, timer = useStopwatch();
  const [{ hints, steps, shown }] = useState(() => ({ hints: easyHints(question), steps: guidedSteps(question.kind, part), shown: excerpt(group, question) ?? group }));
  const [taps, setTaps] = useState(0), [full, setFull] = useState(false), [chosen, setChosen] = useState(false), [result, setResult] = useState<{ choice: number; correct: boolean; message: string }>();
  const known = Math.max(0, taps - 1), clueKnown = known >= 2 || Boolean(result), dropped = known >= 4 ? hints.dropped : [];
  const choose = async (choice: number) => {
    if (chosen || !question.options[choice] || dropped.includes(choice)) return;
    setChosen(true);
    const correct = choice === question.answer;
    setResult({ choice, correct, message: await onGraded({ choice, correct, seconds: timer.lap(), hints: taps }) });
  };
  const next = () => { if (taps <= steps.length) { setTaps(taps + 1); scrollTo(0, 0); } };
  useKeys((key) => {
    if (result) { if (key === 'Enter' || key === 'ArrowRight') onNext(); } else if (key === 'Enter' || key === 'ArrowRight') next(); else if (key.length === 1) void choose('abcd'.indexOf(key));
  });

  // The whole passage at first, as in the test; the excerpt once the evidence is known.
  const isExcerpt = clueKnown && shown.passage !== group.passage, { passage } = isExcerpt && !full ? shown : group;
  const source = passage && <Source text={passage} full={full} onToggle={isExcerpt ? () => setFull(!full) : undefined} decorations={clueKnown ? highlight(passage, passageMarks(question)) : undefined} />;
  const layout = group.passage ? 'split passage-last' : '';

  if (result) {
    return (
      <Frame key="solution" bar={bar} layout={layout} actions={<>{onFinish && <button className="btn secondary" data-finish onClick={onFinish}>Kết thúc ở đây</button>}<button className="btn" data-next onClick={onNext}>Câu tiếp</button></>}>
        <div><Notice good={result.correct}>{result.message}</Notice><Solution group={group} question={question} choice={result.choice} withPassage={false} /></div>
        {source}
      </Frame>
    );
  }

  const finding = (step: number) => (
    <div key={step} className="finding" data-finding={step + 1}>
      <b>{step + 1}. {steps[step].title}</b>
      {step === 0 && <p>Dạng câu: {hints.kind}</p>}
      {step === 1 && hints.notes.length > 0 && <ul className="clues">{hints.notes.map((n, i) => <li key={i}><mark className="clue en" lang="en">{n.text}</mark><br />{n.note}</li>)}</ul>}
      {(step === 2 ? hints.steps.slice(2) : step < 2 ? [hints.steps[step]] : []).filter(Boolean).map((line) => <p key={line}>{line}</p>)}
      {step === 3 && <p>Loại {hints.dropped.map((i) => LETTERS[i]).join(' và ')}. {part === 7 ? 'So 2 đáp án còn lại với bằng chứng rồi chọn.' : 'Đặt 2 đáp án còn lại vào chỗ trống, đọc to cả câu rồi chọn.'}</p>}
    </div>
  );
  const current = steps[taps - 1];
  return (
    <Frame key="question" bar={bar} layout={layout} actions={taps <= steps.length && <button className="btn" data-next onClick={next}>{taps ? 'Xem kết quả, qua bước tiếp' : 'Bước tiếp'}</button>}>
      <div>
        {taps > 0 && (
          <div className="guide" role="status">
            {known > 0 && finding(known - 1)}
            {current && <div data-think={taps}><b>Bước {taps}/{steps.length}: {current.title}</b><p className="dim small">Bạn thử nghĩ:</p><ul>{current.think.map((t) => <li key={t}>{t}</li>)}</ul></div>}
          </div>
        )}
        <Prompt question={question} marks={clueKnown || (part === 7 && known) ? question.marks : []} />
        <div className="options" data-question={question.n}>
          {question.options.map((o, i) => (
            <button key={i} data-option={i} className={dropped.includes(i) ? 'dropped' : ''} disabled={chosen || dropped.includes(i)} onClick={() => choose(i)}>
              <b>{LETTERS[i]}</b><span><English>{o[0]}</English>{clueKnown && <small>{meaningText(o)}</small>}</span>
            </button>
          ))}
        </div>
        {taps === 0 && <p className="dim small" style={{ marginTop: 12 }}>Biết thì chọn luôn. Bí thì bấm Bước tiếp.</p>}
        {known > 1 && <div className="solution"><p className="dim small">Đã tìm được{hints.steps.concat(hints.notes.map((n) => n.note)).some((t) => t.includes('___')) && ', chỗ ___ là chỗ trống hoặc đáp án'}</p>{steps.slice(0, known - 1).map((_, i) => finding(i))}</div>}
      </div>
      {source}
    </Frame>
  );
}
