// Passages and question text. Blanks are written `[[131]]` in passages and `_____` in sentences; tables as | a | b |.
import { Fragment, memo } from 'react';
import { pieces, type PlacedMark, type Range } from '../lib/marks.ts';
import { cn } from '../lib/utils.ts';
import type { Mark } from '../lib/types.ts';

const COLORS = { y: 'bg-noun', b: 'bg-verb', g: 'bg-adjective', p: 'bg-adverb' };
export function markClass(marks: Mark[]) {
  const color = marks.find((m) => m.color)?.color;
  return cn('box-decoration-clone rounded-xs bg-transparent text-inherit', color && COLORS[color], marks.some((m) => m.clue) && 'border-b-3 border-bad pb-0.5', marks.some((m) => m.strike) && 'text-muted-foreground line-through');
}

const withBlanks = (text: string) =>
  text.split(/(\[\[\d+\]\]|_{3,})/).map((piece, i) => (i % 2 ? <span key={i} className="mx-0.5 inline-block min-w-14 border-b-2 border-link px-1 text-center font-semibold text-link">{piece.match(/\d+/)?.[0] ?? '\u00a0'}</span> : <Fragment key={i}>{piece}</Fragment>));
const marked = (text: string, range: Range, marks: PlacedMark[]) =>
  pieces(text, range, marks).map((piece, i) => (piece.marks.length ? <mark key={i} className={markClass(piece.marks)}>{withBlanks(piece.text)}</mark> : <Fragment key={i}>{withBlanks(piece.text)}</Fragment>));
const NO_MARKS: PlacedMark[] = [];
export const English = ({ children, marks = NO_MARKS, className }: { children: string; marks?: PlacedMark[]; className?: string }) => <span lang="en" className={className}>{marked(children, [0, children.length], marks)}</span>;

/** Lines and cells are kept as places in the text, so that marks can be found in them. */
type Block = { type: 'line'; range: Range } | { type: 'rule' } | { type: 'table'; rows: Range[][] };
function cellsOf(line: string, at: number): Range[] {
  const cells: Range[] = [], from = line.indexOf('|') + 1, to = line.trimEnd().replace(/\|$/, '').length;
  let start = from;
  for (const cell of line.slice(from, to).split('|')) {
    const lead = cell.length - cell.trimStart().length;
    cells.push([at + start + lead, at + start + lead + cell.trim().length]);
    start += cell.length + 1;
  }
  return cells;
}
function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let at = 0;
  for (const line of text.split('\n')) {
    const last = blocks.at(-1);
    if (/^\s*\|/.test(line)) {
      const rows = /[^\s\-|:]/.test(line) ? [cellsOf(line, at)] : []; // skip the separator row
      if (last?.type === 'table') last.rows.push(...rows); else blocks.push({ type: 'table', rows });
    } else if (/^[-_=*\s]{5,}$/.test(line)) blocks.push({ type: 'rule' });
    else if (line.trim()) blocks.push({ type: 'line', range: [at, at + line.length] });
    at += line.length + 1;
  }
  return blocks;
}

/** `header`: the first row of a table holds its column names. */
export const Passage = memo(function Passage({ text, header = true, marks = NO_MARKS, className }: { text: string; header?: boolean; marks?: PlacedMark[]; className?: string }) {
  return (
    <div lang="en" className={cn('space-y-1.5 leading-relaxed', className)}>
      {parseBlocks(text).map((block, key) => {
        if (block.type === 'rule') return <hr key={key} className="my-4" />;
        if (block.type === 'line') return <p key={key}>{marked(text, block.range, marks)}</p>;
        return (
          <div key={key} className="overflow-x-auto"><table className="my-2 w-full border-collapse wrap-break-word text-left [&_td]:border [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:px-2 [&_th]:py-1.5"><tbody>
            {block.rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => (i || !header ? <td key={j}>{marked(text, cell, marks)}</td> : <th key={j}>{marked(text, cell, marks)}</th>))}</tr>)}
          </tbody></table></div>
        );
      })}
    </div>
  );
});
