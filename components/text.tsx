// Question text, passages and solutions, with highlighted or tappable ranges.
import { Fragment, memo, type ReactNode } from 'react';
import { LETTERS } from '../lib/client.ts';
import { findPhrase, type Range } from '../lib/grading.ts';
import type { Group, Mark, Option, Question } from '../lib/types.ts';

/** Wraps a range of the raw text. Ranges must not overlap. */
export interface Decoration { range: Range; wrap: (children: ReactNode, key: string) => ReactNode }
export type Highlight = Pick<Mark, 'text' | 'color' | 'clue'> & { strike?: boolean };

export function highlight(text: string, marks: Highlight[]): Decoration[] {
  const taken: Range[] = [];
  return marks.flatMap((m) => {
    const range = findPhrase(text, m.text)[0];
    if (!range || taken.some((r) => range[0] < r[1] && range[1] > r[0])) return [];
    taken.push(range);
    const className = [m.color, m.clue && 'clue', m.strike && 'strike'].filter(Boolean).join(' ');
    return { range, wrap: (children: ReactNode, key: string) => <mark key={key} className={className}>{children}</mark> };
  });
}
/** Every unit becomes a button carrying its index in `data-unit`. */
export const tappable = (units: Range[], className: (unit: number) => string, onTap?: (unit: number) => void): Decoration[] =>
  units.map((range, i) => ({ range, wrap: (children, key) => <button key={key} className={`unit ${className(i)}`} data-unit={i} onClick={onTap && (() => onTap(i))}>{children}</button> }));

/** Blanks are written `[[131]]` in passages and `_____` in sentences. */
const withBlanks = (text: string) =>
  text.split(/(\[\[\d+\]\]|_{3,})/).map((piece, i) => (i % 2 ? <span key={i} className="blank">{piece.match(/\d+/)?.[0] ?? '\u00a0'}</span> : piece));

function RichText({ text, range: [start, end] = [0, text.length], decorations = [] }: { text: string; range?: Range; decorations?: Decoration[] }) {
  const out: ReactNode[] = [];
  let at = start;
  const plain = (to: number) => { if (to > at) out.push(<Fragment key={at}>{withBlanks(text.slice(at, to))}</Fragment>); at = to; };
  for (const { range, wrap } of [...decorations].sort((a, b) => a.range[0] - b.range[0])) {
    const from = Math.max(range[0], start), to = Math.min(range[1], end); // a mark may span lines or table cells
    if (from >= to || !text.slice(from, to).trim()) continue;
    plain(from);
    out.push(wrap(withBlanks(text.slice(from, to)), `d${from}`));
    at = to;
  }
  plain(end);
  return out;
}

type Block = { type: 'line'; range: Range } | { type: 'rule'; range: Range } | { type: 'table'; range: Range; rows: Range[][] };

function tableCells(text: string, [start, end]: Range): Range[] {
  const cells: Range[] = [], line = text.slice(start, end), edges = [...line.matchAll(/\|/g)].map((m) => m.index);
  if (line.trimEnd().endsWith('|')) edges.pop();
  edges.forEach((edge, i) => {
    const from = edge + 1, raw = line.slice(from, edges[i + 1] ?? (line.trimEnd().endsWith('|') ? line.lastIndexOf('|') : line.length));
    const lead = raw.length - raw.trimStart().length;
    cells.push([start + from + lead, start + from + lead + raw.trim().length]);
  });
  return cells;
}
function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let start = 0;
  for (const line of text.split('\n')) {
    const range: Range = [start, start + line.length], last = blocks.at(-1);
    start += line.length + 1;
    if (/^\s*\|/.test(line)) {
      const rows = /[^\s\-|:]/.test(line) ? [tableCells(text, range)] : []; // skip the separator row
      if (last?.type === 'table' && last.range[1] + 1 === range[0]) { last.rows.push(...rows); last.range[1] = range[1]; }
      else blocks.push({ type: 'table', range, rows });
    } else if (/^[-_=*\s]{5,}$/.test(line)) blocks.push({ type: 'rule', range });
    else if (line.trim()) blocks.push({ type: 'line', range });
  }
  return blocks;
}

export const Passage = memo(function Passage({ text, decorations, className = '' }: { text: string; decorations?: Decoration[]; className?: string }) {
  const rich = (range: Range) => <RichText text={text} range={range} decorations={decorations} />;
  return (
    <div className={`passage en ${className}`} lang="en">
      {parseBlocks(text).map((block) => {
        const key = block.range[0];
        if (block.type === 'rule') return <hr key={key} />;
        if (block.type === 'line') return <p key={key}>{rich(block.range)}</p>;
        return (
          <div key={key} className="scroll"><table><tbody>
            {block.rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => (i ? <td key={j}>{rich(cell)}</td> : <th key={j}>{rich(cell)}</th>))}</tr>)}
          </tbody></table></div>
        );
      })}
    </div>
  );
});
/** A passage that may be cut down to the evidence, with a button to see all of it. */
export const Source = ({ text, full, onToggle, decorations }: { text: string; full: boolean; onToggle?: () => void; decorations?: Decoration[] }) => (
  <div className="source">
    {onToggle && <p className="dim small row between">{full ? 'Cả bài' : 'Đoạn trích quanh bằng chứng'}<button data-full onClick={onToggle}>{full ? 'Xem đoạn trích' : 'Xem cả bài'}</button></p>}
    <Passage text={text} decorations={decorations} />
  </div>
);
/** Marks that belong to the passage; those found in the question text are shown there instead. */
export const passageMarks = (question: Question, marks: Highlight[] = question.marks) => marks.filter((m) => !question.text.includes(m.text));

export function Prompt({ question, marks = [] }: { question: Question; marks?: Highlight[] }) {
  if (!question.text.trim()) return <p className="prompt"><b>Câu {question.n}</b></p>;
  return <p className="prompt en" lang="en"><b className="num">{question.n}.</b> <RichText text={question.text} decorations={highlight(question.text, marks)} /></p>;
}
export const Sentence = ({ text, decorations }: { text: string; decorations: Decoration[] }) => <p className="prompt en" lang="en"><RichText text={text} decorations={decorations} /></p>;
export const English = ({ children }: { children: string }) => <span className="en" lang="en">{children}</span>;
/** Sentence options have no part of speech; the data marks them with "ý". */
export const meaningText = ([, pos, meaning]: Option) => (pos === 'ý' ? meaning : `${pos} · ${meaning}`);

export function OptionButtons({ question, picked, onPick }: { question: Question; picked?: number | null; onPick: (option: number) => void }) {
  return (
    <div className="options" data-question={question.n}>
      {question.options.map((o, i) => <button key={i} data-option={i} className={picked === i ? 'picked' : ''} aria-pressed={picked === i} onClick={() => onPick(i)}><b>{LETTERS[i]}</b><English>{o[0]}</English></button>)}
    </div>
  );
}
export const PlainOptions = ({ question }: { question: Question }) => <div className="options">{question.options.map((o, i) => <div key={i}><b>{LETTERS[i]}</b><English>{o[0]}</English></div>)}</div>;

export function Solution({ group, question, choice, withPassage = true, withPrompt = true, brief = false }: { group: Group; question: Question; choice: number | null; withPassage?: boolean; withPrompt?: boolean; brief?: boolean }) {
  const notes = question.marks.filter((m) => m.clue && m.note);
  return (
    <>
      {withPassage && group.passage && <Passage text={group.passage} decorations={highlight(group.passage, passageMarks(question))} />}
      {withPrompt && <Prompt question={question} marks={question.marks} />}
      <div className="options">
        {question.options.map((o, i) => {
          const [state, label] = i === question.answer ? ['right', 'Đúng'] : i === choice ? ['wrong', 'Bạn chọn'] : ['', ''];
          return <div key={i} className={state}><b>{LETTERS[i]}</b><span><English>{o[0]}</English><small>{meaningText(o)}</small></span>{label && <i>{label}</i>}</div>;
        })}
      </div>
      <div className="solution">
        <p className="dim small">{question.kind}</p>
        {!brief && notes.length > 0 && <ul className="clues">{notes.map((m, i) => <li key={i}><mark className="clue en" lang="en">{m.text}</mark> {m.note}</li>)}</ul>}
        {!brief && <ol>{question.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
        <p className="verdict">{question.explanation}</p>
      </div>
    </>
  );
}
