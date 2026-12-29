// The easiest mode: a question starts as in the real test. The guide, built with driver.js, points at
// the clue and gives the formula, then crosses out the wrong options so only the answer is left.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { driver, type Driver } from 'driver.js';
import { LETTERS } from '../lib/client.ts';
import { guideFor, type GuideStep } from '../lib/easy.ts';
import { excerpt } from '../lib/practice.ts';
import type { Part } from '../lib/types.ts';
import { Frame, Notice } from './frame.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import type { AskProps } from './steps.tsx';
import { English, Prompt, Solution, Source, highlight, meaningText, passageMarks } from './text.tsx';

/** The clue on the page; it may continue in the next line or cell, so its first piece is enough. */
function findClue(clue: string | undefined, part: Part): Element {
  return [...document.querySelectorAll('mark.clue')].find((m) => clue?.startsWith(m.textContent!)) ?? document.querySelector(part === 5 ? '.prompt' : '.passage')!;
}
const escape = (text: string) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const html = ({ formula, lines, tip }: GuideStep) => (formula ? `<p class="formula">${escape(formula)}</p>` : '') + lines.map((line) => `<p>${escape(line)}</p>`).join('') + (tip ? `<p class="tip"><b>Mẹo:</b> ${escape(tip)}</p>` : '');

/** All the options, or only the one left when they fill so much of the screen that the guide would cover it. */
function findOptions(): Element {
  const options = document.querySelector('.options')!;
  return options.clientHeight > innerHeight / 2 ? options.querySelector('[data-option]:not(.dropped)')! : options;
}

export function AskEasy({ group, question, bar, onGraded, onNext, onFinish }: AskProps) {
  const { part } = group, { answer } = question, timer = useStopwatch(), tour = useRef<Driver>(null);
  const [shown] = useState(() => excerpt(group, question) ?? group);
  /** Guide steps seen so far: 1 shows the clues and meanings, 2 crosses out the wrong options. */
  const [seen, setSeen] = useState(0);
  const [full, setFull] = useState(false), [chosen, setChosen] = useState(false), [result, setResult] = useState<{ choice: number; correct: boolean; message: string }>();
  const clues = seen > 0 || Boolean(result), dropped = (option: number) => seen > 1 && option !== answer;
  useEffect(() => () => tour.current?.destroy(), []);

  const choose = async (choice: number, hints = seen) => {
    if (chosen || !question.options[choice] || dropped(choice)) return;
    tour.current?.destroy();
    setChosen(true);
    const correct = choice === answer;
    setResult({ choice, correct, message: await onGraded({ choice, correct, seconds: timer.lap(), hints }) });
  };
  const start = () => {
    const { clue, steps } = guideFor(question, part);
    // The page must show a step's findings before the guide can point at them.
    const reveal = (step: number) => flushSync(() => setSeen((s) => Math.max(s, step)));
    const guide = driver({
      steps: [
        { element: () => findClue(clue, part), disableActiveInteraction: true, popover: { title: steps[0].title, description: html(steps[0]) } },
        { element: findOptions, popover: { showButtons: ['previous', 'next'], title: steps[1].title, description: html(steps[1]) } },
      ],
      popoverClass: 'guide', overlayClickBehavior: 'none', stageRadius: 12, stagePadding: 6, smoothScroll: true, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      showProgress: true, progressText: '{{current}}/{{total}}', nextBtnText: 'Loại đáp án', prevBtnText: 'Lại', doneBtnText: `Chọn ${LETTERS[answer]}`,
      onPopoverRender: ({ closeButton }) => { closeButton.textContent = 'Tự chọn'; closeButton.ariaLabel = 'Đóng hướng dẫn để tự chọn đáp án'; },
      onNextClick: () => { reveal(2); guide.moveNext(); },
      onDoneClick: () => void choose(answer, 2),
      onCloseClick: () => { guide.destroy(); document.querySelector('.options')?.scrollIntoView({ block: 'center' }); },
    });
    tour.current = guide;
    reveal(1);
    guide.drive(seen > 1 ? 1 : 0);
  };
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
        <div><Notice good={result.correct}>{result.message}</Notice><Solution group={group} question={question} choice={result.choice} withPassage={false} brief={seen > 1} /></div>
        {source}
      </Frame>
    );
  }

  return (
    <Frame key="question" bar={bar} layout={layout} actions={<button className="btn" data-guide disabled={chosen} onClick={start}>Hướng dẫn</button>}>
      <div>
        <Prompt question={question} marks={clues ? question.marks : []} />
        <div className="options" data-question={question.n}>
          {question.options.map((o, i) => (
            <button key={i} data-option={i} className={dropped(i) ? 'dropped' : ''} disabled={chosen || dropped(i)} onClick={() => choose(i)}>
              <b>{LETTERS[i]}</b><span><English>{o[0]}</English>{clues && <small>{meaningText(o)}</small>}</span>
            </button>
          ))}
        </div>
      </div>
      {source}
    </Frame>
  );
}
