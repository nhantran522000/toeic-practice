// Passages and question text. Blanks are written `[[131]]` in passages and `_____` in sentences; tables as | a | b |.
import { Fragment, memo } from 'react';
import { cn } from '../lib/utils.ts';

const withBlanks = (text: string) =>
  text.split(/(\[\[\d+\]\]|_{3,})/).map((piece, i) => (i % 2 ? <span key={i} className="mx-0.5 inline-block min-w-14 border-b-2 border-link px-1 text-center font-semibold text-link">{piece.match(/\d+/)?.[0] ?? '\u00a0'}</span> : <Fragment key={i}>{piece}</Fragment>));
export const English = ({ children, className }: { children: string; className?: string }) => <span lang="en" className={className}>{withBlanks(children)}</span>;

type Block = { type: 'line'; text: string } | { type: 'rule' } | { type: 'table'; rows: string[][] };
function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.split('\n')) {
    const last = blocks.at(-1);
    if (/^\s*\|/.test(line)) {
      const rows = /[^\s\-|:]/.test(line) ? [line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())] : []; // skip the separator row
      if (last?.type === 'table') last.rows.push(...rows); else blocks.push({ type: 'table', rows });
    } else if (/^[-_=*\s]{5,}$/.test(line)) blocks.push({ type: 'rule' });
    else if (line.trim()) blocks.push({ type: 'line', text: line });
  }
  return blocks;
}

/** `header`: the first row of a table holds its column names. */
export const Passage = memo(function Passage({ text, header = true, className }: { text: string; header?: boolean; className?: string }) {
  return (
    <div lang="en" className={cn('space-y-1.5 leading-relaxed', className)}>
      {parseBlocks(text).map((block, key) => {
        if (block.type === 'rule') return <hr key={key} className="my-4" />;
        if (block.type === 'line') return <p key={key}>{withBlanks(block.text)}</p>;
        return (
          <div key={key} className="overflow-x-auto"><table className="my-2 w-full border-collapse text-left [&_td]:border [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:px-2 [&_th]:py-1.5"><tbody>
            {block.rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => (i || !header ? <td key={j}>{withBlanks(cell)}</td> : <th key={j}>{withBlanks(cell)}</th>))}</tr>)}
          </tbody></table></div>
        );
      })}
    </div>
  );
});
