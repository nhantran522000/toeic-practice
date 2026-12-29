// Step-by-step mode: name the question kind, colour the words, find the clues, then eliminate
// and choose. Every step is graded, corrected on screen, and recorded.
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { COLOR_NAMES, LETTERS, device, numberOf, settings, sum } from '../lib/client.ts';
import { VOCABULARY, cluesFor, expectedColors, gradeClues, gradeColors, kindOf, kindsFor, splitUnits, type ClueSearch } from '../lib/grading.ts';
import { allEvents, record } from '../lib/store.ts';
import type { AnswerEvent, Color, DraftEvent, Group, Part, Question, StepLog, Test } from '../lib/types.ts';
import { AskEasy } from './easy.tsx';
import { Frame, Loading, Notice, type BarProps } from './frame.tsx';
import type { Run } from './home.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import { MapButton, MapDrawer, QuestionTools } from './question-map.tsx';
import { Recap } from './recap.tsx';
import { English, Passage, PlainOptions, Prompt, Sentence, Solution, highlight, meaningText, passageMarks, tappable, type Decoration } from './text.tsx';

const COLORS: Color[] = ['y', 'b', 'g', 'p'];
type StageName = 'kind' | 'color' | 'clue' | 'choose';
export type Graded = Pick<AnswerEvent, 'choice' | 'correct' | 'seconds' | 'steps' | 'hints'>;

export interface AskProps {
  group: Group; question: Question; bar: BarProps;
  /** Records the answer and returns the feedback message. */
  onGraded: (result: Graded) => Promise<string>;
  onNext: () => void;
  onFinish?: () => void;
}
interface StageProps {
  group: Group; question: Question; bar: BarProps; trail: ReactNode; search: ClueSearch; colors: Map<number, Color>; steps: StepLog;
  lap: () => number; onNext: () => void;
}

/** Take one question through every step. */
export function AskInSteps({ group, question, bar, onGraded, onNext, onFinish }: AskProps) {
  const { part } = group, timer = useStopwatch();
  const [{ search, colors, sequence }] = useState(() => {
    const search = cluesFor(group, question), colors = expectedColors(question);
    const wantsColors = part === 5 && kindOf(question.kind, part) !== VOCABULARY && settings.coloring && colors.size > 0;
    const sequence: StageName[] = ['kind', ...(wantsColors ? ['color' as const] : []), ...(search.clues.length ? ['clue' as const] : []), 'choose'];
    return { search, colors, sequence };
  });
  const [at, setAt] = useState(0), [steps, setSteps] = useState<StepLog>({ eliminate: { list: [], wrong: false }, meaning: false });
  const [review, setReview] = useState<{ choice: number; correct: boolean; message: string }>();

  if (review) return <Review {...{ group, question, bar, steps, onNext, onFinish }} {...review} />;

  const titles: Record<StageName, string> = { kind: 'Dạng câu', color: 'Tô từ loại', clue: part === 7 ? 'Bằng chứng' : 'Dấu hiệu', choose: 'Chọn đáp án' };
  const trail = (
    <p className="trail">
      {sequence.map((name, i) => {
        const done = i < at && name !== 'choose' ? steps[name] : undefined;
        return <span key={name} className={i === at ? 'current' : done ? (done.correct ? 'good' : 'bad') : ''}>{i + 1}. {titles[name]}{done && (done.correct ? ' ✓' : ' ✗')}</span>;
      })}
    </p>
  );
  const stage: StageProps = { group, question, bar, trail, search, colors, steps, lap: timer.lap, onNext: () => { timer.reset(); setAt(at + 1); } };
  const keep = (result: Partial<StepLog>) => setSteps({ ...steps, ...result });

  switch (sequence[at]) {
    case 'kind': return <KindStage {...stage} onDone={(kind) => keep({ kind })} />;
    case 'color': return <ColorStage {...stage} onDone={(color) => keep({ color })} />;
    case 'clue': return <ClueStage {...stage} onDone={(clue) => keep({ clue })} />;
    default: return (
      <ChooseStage {...stage} onDone={async (choice, dropped, meaning) => {
        const correct = choice === question.answer, all: StepLog = { ...steps, choose: { seconds: timer.lap() }, eliminate: { list: dropped, wrong: dropped.includes(question.answer) }, meaning };
        const message = await onGraded({ choice, correct, seconds: timer.total(), steps: all });
        setSteps(all);
        setReview({ choice, correct, message });
      }} />
    );
  }
}

const NextButton = ({ onNext, disabled }: { onNext: () => void; disabled?: boolean }) => <button className="btn" data-next disabled={disabled} onClick={onNext}>Tiếp</button>;
const splitLayout = (part: Part) => (part === 5 ? '' : 'split passage-last');
const ClueList = ({ search }: { search: ClueSearch }) => search.clues.map((c, i) => <p key={i} className="en small" lang="en"><mark className="clue">{c.text}</mark></p>);

function KindStage({ group: { part }, question, bar, trail, steps, lap, onNext, onDone }: StageProps & { onDone: (kind: StepLog['kind']) => void }) {
  const kinds = kindsFor(part), expected = kindOf(question.kind, part), result = steps.kind;
  const choose = (chosen: string) => { if (!result) onDone({ chosen, expected, correct: chosen === expected, seconds: lap() }); };
  useKeys((key) => {
    if (result) { if (key === 'Enter') onNext(); } else if (kinds[Number(key) - 1]) choose(kinds[Number(key) - 1]);
  });
  return (
    <Frame bar={bar} actions={<NextButton onNext={onNext} disabled={!result} />}>
      <div>
        {trail}
        <p className="hint">{part === 7 ? 'Đọc câu hỏi trước. Đây là dạng gì?' : `Câu ${question.n}: chỉ nhìn 4 đáp án. Đây là dạng gì?`}</p>
        {part === 7 && <Prompt question={question} />}
        <PlainOptions question={question} />
        <div className="kinds">{kinds.map((k) => <button key={k} data-kind={k} className={!result ? '' : k === expected ? 'right' : k === result.chosen ? 'wrong' : ''} onClick={() => choose(k)}>{k}</button>)}</div>
        {result && <Notice good={result.correct}>{result.correct ? 'Đúng dạng.' : `Đây là dạng ${expected}.`}</Notice>}
      </div>
    </Frame>
  );
}

function ColorStage({ question, bar, trail, colors, steps, lap, onNext, onDone }: StageProps & { onDone: (color: StepLog['color']) => void }) {
  const pens = COLORS.filter((c) => [...colors.values()].includes(c)), result = steps.color;
  const [pen, setPen] = useState(pens[0]), [painted, setPainted] = useState(new Map<number, Color>());
  const remaining = (color: Color) => [...colors].filter(([i, c]) => c === color && painted.get(i) !== c).length;
  const paint = (unit: number) => {
    const next = new Map(painted);
    if (next.get(unit) === pen) next.delete(unit); else next.set(unit, pen);
    setPainted(next);
  };
  const check = () => onDone({ ...gradeColors(question, painted), seconds: lap() });
  useKeys((key) => { if (key === 'Enter') (result ? onNext : check)(); });
  const unitClass = (i: number) => (result ? `${colors.get(i) ?? ''}${colors.has(i) && painted.get(i) !== colors.get(i) ? ' missed' : ''}` : painted.get(i) ?? '');

  return (
    <Frame bar={bar} actions={result ? <NextButton onNext={onNext} /> : <><button className="btn secondary" data-skip onClick={onNext}>Bỏ qua</button><button className="btn" data-next onClick={check}>Kiểm tra</button></>}>
      <div className="words">
        {trail}
        <p className="hint" id="progress">{result ? 'Từ loại theo mẫu' : `Tô từ loại, còn ${sum(pens.map(remaining))} từ`}</p>
        <Sentence text={question.text} decorations={tappable(splitUnits(question.text, 'word'), unitClass, result ? undefined : paint)} />
        {!result && (
          <div className="pens">
            {pens.map((c) => <button key={c} className={c} data-pen={c} aria-pressed={c === pen} onClick={() => setPen(c)}><i /><span>{COLOR_NAMES[c]}: {remaining(c) ? `còn ${remaining(c)}` : 'đủ'}</span></button>)}
          </div>
        )}
        {result && <Notice good={result.correct}>{result.correct ? 'Tô đúng.' : 'Đã sửa lại theo mẫu. Viền đứt là từ bạn sót hoặc nhầm.'}</Notice>}
        <PlainOptions question={question} />
      </div>
    </Frame>
  );
}

export function ClueStage({ group, question, bar, trail, search, colors, steps, lap, onNext, onDone, solution }: StageProps & { onDone: (clue: StepLog['clue']) => void; solution?: ReactNode }) {
  const { part } = group, { text, units, clues } = search, result = steps.clue;
  const [tapped, setTapped] = useState(new Set<number>());
  const toggle = (unit: number) => {
    const next = new Set(tapped);
    if (!next.delete(unit)) next.add(unit);
    setTapped(next);
  };
  const check = () => { onDone({ ...gradeClues(search, tapped, part), seconds: lap() }); scrollTo(0, 0); };
  useKeys((key) => { if (key === 'Enter') (result ? onNext : check)(); });

  // Once graded, show each clue where the learner tapped it, or else at its first place.
  const shown = result ? clues.map((c) => ({ units: c.places.find((p) => p.some((i) => tapped.has(i))) ?? c.places[0], missed: result.missed.includes(c.text) })) : [];
  const unitClass = (i: number) => {
    const clue = result ? shown.some((c) => c.units.includes(i)) : tapped.has(i);
    return [steps.color && colors.get(i), clue && 'clue', shown.some((c) => c.missed && c.units.includes(i)) && 'missed'].filter(Boolean).join(' ');
  };
  const decorations: Decoration[] = tappable(units, unitClass, result ? undefined : toggle);
  const hint = part === 7
    ? (result ? 'Bằng chứng nằm ở' : `Bấm vào câu trong bài chứa bằng chứng. Cần tìm ${clues.length} chỗ.`)
    : (result ? 'Dấu hiệu là' : `Bấm vào từ là dấu hiệu để chọn đáp án. Đã trúng ${clues.length - gradeClues(search, tapped, part).missed.length}/${clues.length}.`);

  return (
    <Frame bar={bar} layout={splitLayout(part)} actions={result ? <NextButton onNext={onNext} /> : <button className="btn" data-next onClick={check}>Kiểm tra</button>}>
      <div className={part === 7 ? '' : 'words'}>
        {trail}
        <p className="hint" id="progress">{hint}</p>
        {part === 5 ? <Sentence text={text} decorations={decorations} /> : <Prompt question={question} />}
        {result && <Notice good={result.correct}>{result.correct ? 'Đúng chỗ.' : 'Chưa đúng chỗ, đã gạch lại giúp bạn.'}</Notice>}
        {result && part !== 5 && <ClueList search={search} />}
        {result && solution ? solution : <PlainOptions question={question} />}
      </div>
      {part !== 5 && <Passage text={text} decorations={decorations} className={part === 6 ? 'words' : 'sentences'} />}
    </Frame>
  );
}

function ChooseStage({ group, question, bar, trail, search, steps, onDone }: StageProps & { onDone: (choice: number, dropped: number[], meaning: boolean) => void }) {
  const { part } = group;
  const [dropped, setDropped] = useState<number[]>([]), [meaning, setMeaning] = useState(false), [chosen, setChosen] = useState(false);
  const marks = question.marks.filter((m) => m.clue || (steps.color && m.color)).map((m) => ({ text: m.text, clue: m.clue, color: steps.color ? m.color : ('' as const) }));
  const choose = (option: number, list = dropped) => {
    if (chosen || list.includes(option)) return;
    setChosen(true);
    onDone(option, list, meaning);
  };
  const drop = (option: number) => {
    const next = dropped.includes(option) ? dropped.filter((o) => o !== option) : [...dropped, option];
    setDropped(next);
    if (next.length === 3) choose([0, 1, 2, 3].find((o) => !next.includes(o))!, next);
  };
  useKeys((key) => { const option = 'abcd'.indexOf(key); if (option >= 0) choose(option); });

  return (
    <Frame bar={bar} layout={splitLayout(part)}>
      <div>
        {trail}
        <p className="hint" id="progress">{dropped.length ? `Còn ${4 - dropped.length} đáp án. Loại tiếp hoặc bấm vào đáp án để chọn.` : 'Loại đáp án bạn chắc là sai, rồi bấm vào đáp án để chọn.'}</p>
        {part === 5 ? <Prompt question={question} marks={marks} /> : <><Prompt question={question} /><ClueList search={search} /></>}
        <div className="options">
          {question.options.map((o, i) => (
            <div key={i} className="option">
              <button data-option={i} className={dropped.includes(i) ? 'dropped' : ''} disabled={chosen} onClick={() => choose(i)}>
                {/* Meanings stay hidden until asked for, so the log can tell missing vocabulary from missing grammar. */}
                <b>{LETTERS[i]}</b><span><English>{o[0]}</English>{meaning && <small>{meaningText(o)}</small>}</span>
              </button>
              <button className="drop" data-drop={i} disabled={chosen} onClick={() => drop(i)}>{dropped.includes(i) ? 'Lấy lại' : 'Loại'}</button>
            </div>
          ))}
        </div>
        {!meaning && <button className="dim" data-meaning style={{ marginTop: 8 }} onClick={() => setMeaning(true)}>Bí nghĩa từ? Xem nghĩa đáp án</button>}
      </div>
      {part !== 5 && <Passage text={group.passage} decorations={highlight(group.passage, passageMarks(question, marks))} />}
    </Frame>
  );
}

function Review({ group, question, bar, steps, choice, correct, message, onNext, onFinish }: Omit<AskProps, 'onGraded'> & { steps: StepLog; choice: number; correct: boolean; message: string }) {
  useKeys((key) => { if (key === 'Enter' || key === 'ArrowRight') onNext(); });
  return (
    <Frame bar={bar} layout={splitLayout(group.part)} actions={<>{onFinish && <button className="btn secondary" data-finish onClick={onFinish}>Kết thúc ở đây</button>}<button className="btn" data-next onClick={onNext}>Câu tiếp</button></>}>
      <div>
        <Notice good={correct}>{message}</Notice>
        <h2>Các bước của bạn</h2>
        <Recap steps={steps} />
        <Solution group={group} question={question} choice={choice} withPassage={false} />
      </div>
      {group.part !== 5 && <Passage text={group.passage} decorations={highlight(group.passage, passageMarks(question))} />}
    </Frame>
  );
}

/** A question answered earlier in this run, opened again from the drawer. */
function Answered({ group, question, bar, answered, onNext }: Pick<AskProps, 'group' | 'question' | 'bar' | 'onNext'> & { answered: AnswerEvent }) {
  useKeys((key) => { if (key === 'Enter' || key === 'ArrowRight') onNext(); });
  return (
    <Frame bar={bar} layout={splitLayout(group.part)} actions={<button className="btn" data-next onClick={onNext}>Câu tiếp</button>}>
      <div><Notice good={answered.correct}>{answered.correct ? 'Bạn đã làm đúng câu này.' : 'Bạn đã làm sai câu này.'}</Notice><Solution group={group} question={question} choice={answered.choice} withPassage={false} /></div>
      {group.part !== 5 && <Passage text={group.passage} decorations={highlight(group.passage, passageMarks(question))} />}
    </Frame>
  );
}

/** One part of a test, question by question: graded step by step, or with hints on request. Answers are saved one by one, so it can be resumed on any device. */
/** The guide of the easiest mode ends by showing the answer; that is not a point. */
const byLearner = (e: AnswerEvent) => e.correct && e.hints !== 2;

export function StepsTest({ run: { attempt, test: testId, part, style = 'steps' }, test, onHome, onResults }: { run: Run; test: Test; onHome: () => void; onResults: (attempt: string) => void }) {
  const queue = test.groups.filter((g) => g.part === part).flatMap((g) => g.questions.map((q): [Group, Question] => [g, q]));
  const answers = () => allEvents().filter((e): e is AnswerEvent => e.type === 'answer' && e.attempt === attempt);
  const saved = allEvents().find((e): e is DraftEvent => e.type === 'draft' && e.attempt === attempt);
  const [flags, setFlags] = useState(saved?.flags ?? []), [map, setMap] = useState(false);
  /** The next question without an answer after `from`, then from the start again. Flagged ones come last. */
  const nextQuestion = (from = -1, later = flags) => {
    const done = new Set(answers().map(numberOf)), open = [...queue.keys()].filter((i) => !done.has(queue[i][1].n)), first = open.filter((i) => !later.includes(queue[i][1].n));
    const rest = first.length ? first : open;
    return { at: rest.find((i) => i > from) ?? rest[0] ?? -1, answered: undefined as AnswerEvent | undefined };
  };
  const [{ at, answered }, setPosition] = useState(() => nextQuestion());
  const base = () => ({ t: Date.now(), device: device(), attempt });

  const finish = async () => {
    const all = answers();
    await record({ ...base(), id: `submit-${attempt}`, type: 'submit', style, test: testId, part, correct: all.filter(byLearner).length, total: all.length, seconds: Math.round(sum(all.map((e) => e.seconds))) });
    onResults(attempt);
  };
  const finished = at < 0, onFinished = useEffectEvent(finish);
  useEffect(() => { if (finished) void onFinished(); }, [finished]);
  if (finished) return <Loading />;

  const [group, question] = queue[at], given = answers(), right = given.filter(byLearner).length;
  const draft = (all: AnswerEvent[], later: number[]): DraftEvent => ({
    ...base(), id: `draft-${attempt}`, type: 'draft', style, test: testId, part, position: 0, flags: later,
    answers: Object.fromEntries(all.map((e) => [numberOf(e), e.choice])), times: { 0: sum(all.map((e) => e.seconds)) },
  });
  /** Flagging a question also leaves it, since there is no other way to skip one here. */
  const flag = () => {
    const off = flags.includes(question.n), next = off ? flags.filter((n) => n !== question.n) : [...flags, question.n];
    setFlags(next);
    void record(draft(given, next));
    if (!off) setPosition(nextQuestion(at, next));
  };
  const jump = (n: number) => {
    setMap(false);
    if (n !== question.n) setPosition({ at: queue.findIndex(([, q]) => q.n === n), answered: given.find((e) => numberOf(e) === n) });
  };
  const save = async (result: Graded) => {
    const answer: AnswerEvent = { ...base(), id: `${attempt}-${question.n}`, type: 'answer', mode: style, question: `${testId}-${question.n}`, part: group.part, kind: question.kind, ...result }, all = [...answers(), answer];
    const later = flags.filter((n) => n !== question.n);
    await record(answer, draft(all, later));
    setFlags(later);
    if (style === 'easy') return !result.correct ? 'Chưa đúng.' : result.hints === 2 ? 'Nhớ dấu hiệu này cho câu sau nhé.' : result.hints ? 'Đúng.' : 'Đúng, tự làm không cần hướng dẫn!';
    return result.correct ? 'Đúng.' : 'Chưa đúng. Từ ngày mai bạn sẽ luyện câu mới cùng dạng.';
  };
  const Ask = style === 'easy' ? AskEasy : AskInSteps, onNext = () => setPosition(nextQuestion(at)), isAnswered = given.some((e) => numberOf(e) === question.n);
  const bar: BarProps = {
    left: 'Tạm nghỉ', middle: <MapButton onOpen={() => setMap(true)} label={`Câu ${question.n}`} note={`làm ${given.length}/${queue.length}`} />, right: given.length ? `đúng ${right}` : '', onLeave: onHome,
    tools: <QuestionTools question={question} flagged={flags.includes(question.n)} onFlag={isAnswered ? undefined : flag} />,
  };
  return (
    <>
      {answered ? <Answered key={question.n} {...{ group, question, bar, answered, onNext }} /> : <Ask key={question.n} group={group} question={question} onGraded={save} onNext={onNext} onFinish={finish} bar={bar} />}
      {map && <MapDrawer groups={test.groups.filter((g) => g.part === part)} chosen={new Set(given.map(numberOf))} flags={flags} current={question.n} onJump={jump} onClose={() => setMap(false)} />}
    </>
  );
}
