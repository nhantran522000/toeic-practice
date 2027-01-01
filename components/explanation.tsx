// The answer explained, only after submitting: what was said, or how to find the answer in the text.
import { LETTERS } from '../lib/client.ts';
import { solutionOf, splitId, type Sources } from '../lib/screens.ts';
import { cn } from '../lib/utils.ts';
import type { Guide, Mark, Question } from '../lib/types.ts';
import { English, markClass } from './text.tsx';

const COLOR_NAMES = { y: 'danh từ', b: 'động từ', g: 'tính từ', p: 'trạng từ' };
const plain: Mark = { text: '', color: '', clue: false, strike: false, note: '' };
/** What the pens used in the question mean. */
function Legend({ marks }: { marks: Mark[] }) {
  const colors = (['y', 'b', 'g', 'p'] as const).filter((c) => marks.some((m) => m.color === c));
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {colors.map((color) => <span key={color}><mark className={cn(markClass([{ ...plain, color }]), 'px-1')}>{COLOR_NAMES[color]}</mark></span>)}
      {marks.some((m) => m.clue) && <span><mark className={markClass([{ ...plain, clue: true }])}>dấu hiệu</mark></span>}
      {marks.some((m) => m.strike) && <span><mark className={markClass([{ ...plain, strike: true }])}>bỏ qua</mark></span>}
    </p>
  );
}
function Clues({ marks }: { marks: Mark[] }) {
  const clues = marks.filter((m) => m.clue && m.note);
  return (
    <>
      {clues.length > 0 && <ul data-clues className="space-y-1.5">{clues.map((m, i) => <li key={i}><mark className={markClass([m])}><English>{m.text.replace(/^[|\s]+|[|\s]+$/g, '').replace(/\s*\|\s*/g, ' · ')}</English></mark>: {m.note}</li>)}</ul>}
      <Legend marks={marks} />
    </>
  );
}

const withEnglish = (text: string) => text.split(/\*([^*]+)\*/).map((piece, i) => (i % 2 ? <em key={i} lang="en">{piece}</em> : piece));
/** How to find the answer, in the order to think during the test. */
function GuideView({ question: { kind, options, answer, marks }, guide }: { question: Question; guide: Guide }) {
  return (
    <div data-guide className="space-y-4">
      <div><p className="font-semibold">1. Loại câu: {kind}</p><p>{withEnglish(guide.why)}</p></div>
      <div>
        <p className="font-semibold">2. Công thức từng đáp án</p>
        <ul data-formulas className="space-y-1">{guide.formulas.map((formula, i) => <li key={i} className={cn(i === answer && 'font-semibold')}>{LETTERS[i]}. <span lang="en">{options[i][0]}</span>{formula.startsWith('+') ? ' ' : ': '}{withEnglish(formula)}</li>)}</ul>
      </div>
      <div>
        <p className="font-semibold">3. Dấu hiệu</p>
        <ul className="list-disc space-y-1.5 pl-5">{guide.clues.map((c, i) => <li key={i}><mark className={markClass([{ ...plain, clue: true }])}><English>{c.text}</English></mark>: {withEnglish(c.note)}</li>)}</ul>
      </div>
      <div>
        {guide.drop.length > 0 && (
          <>
            <p className="font-semibold">4. Loại dần</p>
            <ul className="list-disc space-y-1 pl-5">{guide.drop.map((d, i) => <li key={i}>Loại {[...d.options].join(', ')}: {withEnglish(d.reason)}</li>)}</ul>
          </>
        )}
        <p className="font-semibold">{guide.drop.length > 0 ? 'Chọn' : 'Chọn luôn'} {withEnglish(guide.pick)}</p>
      </div>
      {guide.translation && <p>Dịch câu: {withEnglish(guide.translation)}</p>}
      <Legend marks={marks} />
    </div>
  );
}

export function Explanation({ id, sources }: { id: string; sources: Sources }) {
  const n = Number(splitId(id)[1]), read = solutionOf(id, sources);
  if (read?.guide) return <GuideView question={read} guide={read.guide} />;
  if (read) return (
    <div className="space-y-3">
      <ul className="space-y-1">{read.options.map(([word, kind, meaning], i) => <li key={i} className={cn(i === read.answer && 'font-semibold')}>{LETTERS[i]}. <span lang="en">{kind === 'ý' ? '' : `${word}: `}</span>{meaning}</li>)}</ul>
      <ol className="list-decimal space-y-1 pl-5">{read.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <p className="font-medium">{read.explanation}</p>
      <Clues marks={read.marks} />
    </div>
  );
  const short = sources.listening?.questions.find((q) => q.n === n);
  if (short) return <div lang="en" className="space-y-1">{short.question && <p className="font-medium">{short.question}</p>}{short.lines.map((l, i) => <p key={i} className={cn(i === short.answer && 'font-semibold')}>{LETTERS[i]}. {l}</p>)}</div>;
  const talk = sources.listening?.talks.find((t) => t.questions.some((q) => q.n === n)), proof = talk?.questions.find((q) => q.n === n)?.line;
  return talk ? <div className="space-y-2">{proof !== undefined && <p>Câu tô nền là chỗ có đáp án.</p>}<p lang="en" className="leading-relaxed">{talk.lines.map(([, , text], i) => <span key={i} className={cn(i === proof && 'rounded-sm bg-good-soft font-semibold')}>{text} </span>)}</p></div> : null;
}
