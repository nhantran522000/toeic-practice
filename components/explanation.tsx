// The answer explained, only after submitting: what was said, or how to find the answer in the text.
import { LETTERS } from '../lib/client.ts';
import { splitId, type Sources } from '../lib/screens.ts';
import { cn } from '../lib/utils.ts';

export function Explanation({ id, sources }: { id: string; sources: Sources }) {
  const n = Number(splitId(id)[1]), read = sources.reading?.groups.flatMap((g) => g.questions).find((q) => q.n === n);
  if (n > 100 && read) return (
    <div className="space-y-3">
      <ul className="space-y-1">{read.options.map(([word, kind, meaning], i) => <li key={i} className={cn(i === read.answer && 'font-semibold')}>{LETTERS[i]}. <span lang="en">{kind === 'ý' ? '' : `${word}: `}</span>{meaning}</li>)}</ul>
      <ol className="list-decimal space-y-1 pl-5">{read.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <p className="font-medium">{read.explanation}</p>
    </div>
  );
  const short = sources.listening?.questions.find((q) => q.n === n);
  if (short) return <div lang="en" className="space-y-1">{short.question && <p className="font-medium">{short.question}</p>}{short.lines.map((l, i) => <p key={i} className={cn(i === short.answer && 'font-semibold')}>{LETTERS[i]}. {l}</p>)}</div>;
  const talk = sources.listening?.talks.find((t) => t.questions.some((q) => q.n === n)), proof = talk?.questions.find((q) => q.n === n)?.line;
  return talk ? <div className="space-y-2">{proof !== undefined && <p>Câu tô nền là chỗ có đáp án.</p>}<p lang="en" className="leading-relaxed">{talk.lines.map(([, , text], i) => <span key={i} className={cn(i === proof && 'rounded-sm bg-good-soft font-semibold')}>{text} </span>)}</p></div> : null;
}
