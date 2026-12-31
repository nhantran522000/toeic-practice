// The answer explained, only after submitting: what was said, or how to find the answer in the text.
import { LETTERS } from '../lib/client.ts';
import { solutionOf, splitId, type Sources } from '../lib/screens.ts';
import { cn } from '../lib/utils.ts';
import type { Mark } from '../lib/types.ts';
import { English, markClass } from './text.tsx';

const COLOR_NAMES = { y: 'danh từ', b: 'động từ', g: 'tính từ', p: 'trạng từ' };
const plain: Mark = { text: '', color: '', clue: false, strike: false, note: '' };
/** The clues with their notes, and what the pens used above mean. */
function Clues({ marks }: { marks: Mark[] }) {
  const clues = marks.filter((m) => m.clue && m.note), colors = (['y', 'b', 'g', 'p'] as const).filter((c) => marks.some((m) => m.color === c));
  return (
    <>
      {clues.length > 0 && <ul data-clues className="space-y-1.5">{clues.map((m, i) => <li key={i}><mark className={markClass([m])}><English>{m.text.replace(/^[|\s]+|[|\s]+$/g, '').replace(/\s*\|\s*/g, ' · ')}</English></mark>: {m.note}</li>)}</ul>}
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
        {colors.map((color) => <span key={color}><mark className={cn(markClass([{ ...plain, color }]), 'px-1')}>{COLOR_NAMES[color]}</mark></span>)}
        {marks.some((m) => m.clue) && <span><mark className={markClass([{ ...plain, clue: true }])}>dấu hiệu</mark></span>}
        {marks.some((m) => m.strike) && <span><mark className={markClass([{ ...plain, strike: true }])}>bỏ qua</mark></span>}
      </p>
    </>
  );
}

export function Explanation({ id, sources }: { id: string; sources: Sources }) {
  const n = Number(splitId(id)[1]), read = solutionOf(id, sources);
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
