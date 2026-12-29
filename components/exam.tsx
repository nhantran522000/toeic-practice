// Timed mode: nothing is graded until the test is submitted.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { PART_NAMES, clock, device, sum } from '../lib/client.ts';
import { record } from '../lib/store.ts';
import type { AnswerEvent, DraftEvent, Test } from '../lib/types.ts';
import type { Run } from './home.tsx';
import { useKeys, useScrollTop } from './hooks.ts';
import { MapButton, MapDrawer, QuestionMap, QuestionTools } from './question-map.tsx';
import { OptionButtons, Passage, Prompt } from './text.tsx';

const SECONDS_PER_QUESTION = { 5: 20, 6: 30, 7: 60 }, FULL_TEST_SECONDS = 75 * 60, AUTOSAVE_SECONDS = 15;
const now = () => Date.now();

export function Exam({ run, test, onHome, onResults }: { run: Run; test: Test; onHome: () => void; onResults: (attempt: string) => void }) {
  const groups = test.groups.filter((g) => run.part === 'all' || g.part === run.part), total = sum(groups.map((g) => g.questions.length));
  const target = run.part === 'all' ? FULL_TEST_SECONDS : sum(groups.map((g) => g.questions.length * SECONDS_PER_QUESTION[g.part]));
  const [at, setAt] = useState(Math.min(run.position, groups.length - 1)), [overview, setOverview] = useState(false);
  const [answers, setAnswers] = useState(run.answers), [times, setTimes] = useState(run.times), [flags, setFlags] = useState(run.flags ?? []);
  const [map, setMap] = useState(false), [jumped, setJumped] = useState<{ n: number }>(); // a new object scrolls again
  const last = useRef(0), ticks = useRef(0), closed = useRef(false);
  const spent = sum(Object.values(times)), chosen = Object.keys(answers).length;
  useScrollTop(overview ? 'overview' : at);
  useEffect(() => {
    const question = jumped && document.querySelector(`[data-question="${jumped.n}"]`)?.closest('.question');
    if (question?.previousElementSibling) question.scrollIntoView(); else if (question) scrollTo(0, 0); // the first one starts with its passage
  }, [jumped]);

  const save = (changes: Partial<DraftEvent> = {}) =>
    record({ id: `draft-${run.attempt}`, t: Date.now(), type: 'draft', device: device(), attempt: run.attempt, test: run.test, part: run.part, answers, times, position: at, flags, ...changes });
  /** Stops the clock, so a late autosave can't bring back a finished test. */
  const close = async (work: () => Promise<void>, then: () => void) => {
    if (closed.current) return;
    closed.current = true;
    await work();
    then();
  };

  const tick = useEffectEvent(() => {
    const time = now(), elapsed = Math.min(time - last.current, 2000) / 1000; // the cap ignores time the machine was asleep
    last.current = time;
    if (document.hidden || closed.current) return;
    const next = { ...times, [at]: (times[at] || 0) + elapsed };
    setTimes(next);
    if (++ticks.current % AUTOSAVE_SECONDS === 0) void save({ times: next });
  });
  const onVisibility = useEffectEvent(() => {
    if (document.hidden && !closed.current) void save();
    last.current = Date.now();
  });
  useEffect(() => {
    last.current = Date.now();
    const timer = setInterval(() => tick(), 1000), listener = () => onVisibility();
    document.addEventListener('visibilitychange', listener);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', listener); };
  }, []);

  const go = (position: number) => {
    if (position < 0) return;
    if (position >= groups.length) return setOverview(true);
    setAt(position);
    setOverview(false);
    void save({ position });
  };
  const jump = (n: number) => {
    setMap(false);
    go(groups.findIndex((g) => g.questions.some((q) => q.n === n)));
    setJumped({ n });
  };
  const flag = (n: number) => {
    const next = flags.includes(n) ? flags.filter((f) => f !== n) : [...flags, n];
    setFlags(next);
    void save({ flags: next });
  };
  const pick = (number: number, option: number) => {
    const next = { ...answers, [number]: option };
    setAnswers(next);
    void save({ answers: next });
  };
  const submit = async () => {
    const base = { t: now(), device: device(), attempt: run.attempt };
    const graded = groups.flatMap((g, i) => g.questions.map((q): AnswerEvent => {
      const choice = answers[q.n] ?? null, seconds = Math.round(((times[i] || 0) / g.questions.length) * 10) / 10; // time is measured per passage
      return { ...base, id: `${run.attempt}-${q.n}`, type: 'answer', mode: 'exam', question: `${run.test}-${q.n}`, part: g.part, kind: q.kind, choice, correct: choice === q.answer, seconds };
    }));
    await record(...graded, { ...base, id: `submit-${run.attempt}`, type: 'submit', test: run.test, part: run.part, correct: graded.filter((a) => a.correct).length, total, seconds: Math.round(spent) });
  };

  const group = groups[at], first = group.questions[0].n, end = group.questions.at(-1)!.n;
  useKeys((key) => {
    if (overview) return;
    if (key === 'ArrowLeft') go(at - 1);
    else if (key === 'ArrowRight' || key === 'Enter') go(at + 1);
    else if (group.questions.length === 1 && 'abcd'.includes(key)) pick(first, 'abcd'.indexOf(key));
  });

  const list = { groups, chosen: new Set(Object.keys(answers).map(Number)), flags, onJump: jump };
  if (overview) {
    return (
      <div className="page">
        <h1>{test.title}, {PART_NAMES[run.part]}</h1>
        <p className="dim" style={{ marginTop: 6 }}>{chosen < total ? `Còn ${total - chosen} câu chưa chọn. Câu bỏ trống tính là sai.` : 'Đã chọn đủ tất cả các câu.'}{flags.length > 0 && ` Bạn còn đánh dấu làm sau ${flags.length} câu.`}</p>
        <QuestionMap {...list} />
        <div className="row">
          <button className="btn" data-submit onClick={() => close(submit, () => onResults(run.attempt))}>Nộp bài</button>
          <button className="btn secondary" data-continue onClick={() => setOverview(false)}>Làm tiếp</button>
          <Discard onConfirm={() => close(() => save({ discarded: true }), onHome)} />
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="topbar">
        <button data-leave onClick={() => close(save, onHome)}>Tạm nghỉ</button>
        <MapButton onOpen={() => setMap(true)} label={`Câu ${first === end ? first : `${first}-${end}`}`} note={`chọn ${chosen}/${total}`} />
        <span className="num" title={`Mục tiêu ${clock(target)}`}><span id="clock" className={spent > target ? 'over' : ''}>{clock(spent)}</span><span className="dim small target">/{clock(target)}</span></span>
      </div>
      <main key={at} className={`work ${group.passage ? 'split' : ''}`}>
        {group.passage && <Passage text={group.passage} />}
        <div>{group.questions.map((q) => <div key={q.n} className="question"><QuestionTools question={q} flagged={flags.includes(q.n)} onFlag={() => flag(q.n)} /><Prompt question={q} /><OptionButtons question={q} picked={answers[q.n]} onPick={(option) => pick(q.n, option)} /></div>)}</div>
      </main>
      <div className="bottombar">
        <button className="btn secondary" data-back disabled={!at} onClick={() => go(at - 1)}>Trước</button>
        <button className="btn" data-next onClick={() => go(at + 1)}>{at < groups.length - 1 ? 'Sau' : 'Xem lại và nộp'}</button>
      </div>
      {map && <MapDrawer {...list} current={first} onClose={() => setMap(false)} onReview={() => { setMap(false); setOverview(true); }} />}
    </>
  );
}

function Discard({ onConfirm }: { onConfirm: () => void }) {
  const [asked, setAsked] = useState(false);
  return <button className="dim" data-discard style={{ marginLeft: 'auto' }} onClick={asked ? onConfirm : () => setAsked(true)}>{asked ? 'Bấm lần nữa để bỏ' : 'Bỏ bài này'}</button>;
}
