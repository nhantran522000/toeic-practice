// The easiest mode: a question starts as in the real test. The guide, built with driver.js, points at
// one place at a time and explains how to think; it can be skipped to answer, and continued later.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { driver, type Driver } from 'driver.js';
import { LETTERS, settings } from '../lib/client.ts';
import { guideSteps, type GuideStep, type Revealed, type Target } from '../lib/easy.ts';
import { excerpt } from '../lib/practice.ts';
import type { GuideLevel, Part, Question } from '../lib/types.ts';
import { Frame, Notice } from './frame.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import type { AskProps } from './steps.tsx';
import { English, Prompt, Solution, Source, highlight, meaningText, passageMarks } from './text.tsx';

const LEVELS: [name: string, note: string][] = [
  ['0. Chi tiết', 'Đi từng bước nhỏ, chỉ vào từng dấu hiệu.'],
  ['1. Gọn', '4 bước, mỗi bước cho xem luôn kết quả.'],
  ['2. Chỉ gợi ý', '4 câu hỏi để bạn tự nghĩ, không cho xem kết quả.'],
];

function find(target: Target, part: Part, { n }: Question): Element {
  const one = (selector: string) => document.querySelector(selector);
  const prompt = () => (part === 6 && [...document.querySelectorAll('.passage .blank')].find((b) => b.textContent === String(n))?.closest('p, td, th')) || one('.prompt')!;
  if (target === 'options') return one('.options')!;
  if (target === 'question') return one('.prompt')!;
  if (target === 'context') return (part === 7 && one('.passage')) || prompt();
  if ('option' in target) return one(`[data-option="${target.option}"]`)!;
  // A clue may continue in the next line or cell, so its first piece is enough.
  return [...document.querySelectorAll('mark.clue')].find((m) => target.clue.startsWith(m.textContent!)) ?? find('context', part, { n } as Question);
}

const escape = (text: string) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const html = ({ lines, think }: GuideStep) => [
  think && '<p class="dim">Bạn thử nghĩ:</p>', ...lines.map((line) => `<p>${escape(line)}</p>`),
  lines.some((line) => line.includes('___')) && '<p class="dim">Chỗ ___ là chỗ trống hoặc đáp án.</p>',
].filter(Boolean).join('');

export function AskEasy({ group, question, bar, onGraded, onNext, onFinish }: AskProps) {
  const { part } = group, timer = useStopwatch(), tour = useRef<Driver>(null);
  const [shown] = useState(() => excerpt(group, question) ?? group), [level, setLevel] = useState(() => settings.guide);
  const [at, setAt] = useState(-1), [seen, setSeen] = useState<Revealed>({ hints: 0, clues: false, dropped: [] });
  const [full, setFull] = useState(false), [chosen, setChosen] = useState(false), [result, setResult] = useState<{ choice: number | null; correct: boolean; message: string }>();
  const steps = guideSteps(question, part, level), clues = seen.clues || Boolean(result);
  useEffect(() => () => tour.current?.destroy(), []);

  /** `null` gives up and shows the solution. */
  const choose = async (choice: number | null, hints = seen.hints) => {
    if (chosen || (choice !== null && (!question.options[choice] || seen.dropped.includes(choice)))) return;
    tour.current?.destroy();
    setChosen(true);
    const correct = choice === question.answer;
    setResult({ choice, correct, message: await onGraded({ choice, correct, seconds: timer.lap(), hints, ...(hints && { level }) }) });
  };
  const start = () => {
    const last = steps.length - 1;
    // The page must show a step's findings before the guide can point at them.
    const reveal = (i: number) => flushSync(() => {
      const { hints, clues, dropped } = steps[i];
      setAt(i);
      setSeen((s) => ({ hints: Math.max(s.hints, hints), clues: s.clues || clues, dropped: dropped.length > s.dropped.length ? dropped : s.dropped }));
    });
    const go = (i: number) => { reveal(i); guide.moveTo(i); };
    const guide = driver({
      steps: steps.map((step, i) => ({
        element: () => find(step.target, part, question), disableActiveInteraction: i < last,
        popover: { title: step.title, description: html(step), nextBtnText: i === last ? 'Xem đáp án' : 'Tiếp' },
      })),
      popoverClass: 'guide', overlayClickBehavior: 'none', stageRadius: 12, stagePadding: 6, smoothScroll: true, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      showProgress: true, progressText: '{{current}}/{{total}}', prevBtnText: 'Lại', doneBtnText: 'Xem đáp án',
      onPopoverRender: ({ closeButton }) => { closeButton.textContent = 'Bỏ qua'; closeButton.ariaLabel = 'Bỏ qua hướng dẫn để chọn đáp án'; },
      onNextClick: () => { const i = guide.getActiveIndex()!; if (i < last) go(i + 1); },
      onDoneClick: () => void choose(null, Math.max(seen.hints, steps[last].hints)),
      onPrevClick: () => { const i = guide.getActiveIndex()!; if (i) go(i - 1); },
      onCloseClick: () => { guide.destroy(); document.querySelector('.options')?.scrollIntoView({ block: 'center' }); },
    });
    tour.current = guide;
    const first = Math.max(at, 0);
    reveal(first);
    guide.drive(first);
  };
  const changeLevel = (next: GuideLevel) => { settings.saveGuide(next); setLevel(next); setAt(-1); };
  useKeys((key) => {
    if (key.length === 1) { if (!result) void choose('abcd'.indexOf(key)); } else if (tour.current?.isActive()) return; // the guide has its own arrow keys
    else if (key === 'Enter' || key === 'ArrowRight') { if (result) onNext(); else if (!chosen) start(); }
  });

  // The whole passage at first, as in the test; the excerpt once the evidence is known.
  const isExcerpt = clues && shown.passage !== group.passage, { passage } = isExcerpt && !full ? shown : group;
  const source = passage && <Source text={passage} full={full} onToggle={isExcerpt ? () => setFull(!full) : undefined} decorations={clues ? highlight(passage, passageMarks(question)) : undefined} />;
  const layout = group.passage ? 'split passage-last' : '';

  if (result) {
    return (
      <Frame key="solution" bar={bar} layout={layout} actions={<>{onFinish && <button className="btn secondary" data-finish onClick={onFinish}>Kết thúc ở đây</button>}<button className="btn" data-next onClick={onNext}>Câu tiếp</button></>}>
        <div><Notice good={result.correct}>{result.message}</Notice><Solution group={group} question={question} choice={result.choice} withPassage={false} /></div>
        {source}
      </Frame>
    );
  }

  const findings = steps.slice(0, at + 1).filter((s) => !s.think && !s.dropped.length);
  return (
    <Frame key="question" bar={bar} layout={layout} actions={<button className="btn" data-guide disabled={chosen} onClick={start}>{at < 0 ? 'Hướng dẫn' : 'Xem tiếp hướng dẫn'}</button>}>
      <div>
        <Prompt question={question} marks={clues ? question.marks : []} />
        <div className="options" data-question={question.n}>
          {question.options.map((o, i) => (
            <button key={i} data-option={i} className={seen.dropped.includes(i) ? 'dropped' : ''} disabled={chosen || seen.dropped.includes(i)} onClick={() => choose(i)}>
              <b>{LETTERS[i]}</b><span><English>{o[0]}</English>{clues && <small>{meaningText(o)}</small>}</span>
            </button>
          ))}
        </div>
        {findings.length > 0 && <div className="solution"><p className="dim small">Đã tìm được</p>{findings.map((s, i) => <div key={i} className="finding"><b>{s.title}</b>{s.lines.map((line) => <p key={line}>{line}</p>)}</div>)}</div>}
        <div className="levels">
          <p className="dim small">Biết thì chọn luôn. Bí thì bấm Hướng dẫn.</p>
          <div className="switch" role="group" aria-label="Mức hướng dẫn">{LEVELS.map(([name], i) => <button key={name} data-level={i} aria-pressed={level === i} onClick={() => changeLevel(i as GuideLevel)}>{name}</button>)}</div>
          <p className="dim small">{LEVELS[level][1]}</p>
        </div>
      </div>
      {source}
    </Frame>
  );
}
