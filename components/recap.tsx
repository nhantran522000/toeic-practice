import type { ReactNode } from 'react';
import { COLOR_NAMES } from '../lib/client.ts';
import type { Color, StepLog } from '../lib/types.ts';

const quote = (words: string[]) => words.map((w) => `“${w}”`).join(', '), colorName = (c: Color) => COLOR_NAMES[c].toLowerCase();
const sentences = (...parts: (string | false)[]) => parts.filter(Boolean).join('. ');

/** Summary of the recorded steps of one answer. */
export function Recap({ steps }: { steps?: StepLog }) {
  if (!steps) return null;
  const { kind, color, clue, eliminate, meaning } = steps, rows: [title: string, ok: boolean | null, text: ReactNode][] = [];
  if (kind) rows.push(['Đoán dạng', kind.correct, kind.correct ? kind.expected : `bạn chọn ${kind.chosen}, đúng là ${kind.expected}`]);
  if (color) {
    const wrong = color.wrong.map(([word, used, right]) => `“${word}” là ${colorName(right)}, không phải ${colorName(used)}`).join('; ');
    const missed = color.missed.map(([word, right]) => `“${word}” (${colorName(right)})`).join(', ');
    rows.push(['Tô từ loại', color.correct, sentences(wrong && `nhầm ${wrong}`, missed && `sót ${missed}`) || 'đủ']);
  }
  if (clue) rows.push(['Dấu hiệu', clue.correct, sentences(clue.missed.length > 0 && `sót ${quote(clue.missed)}`, clue.extra.length > 0 && `thừa ${quote(clue.extra)}`) || 'đúng chỗ']);
  if (eliminate.list.length) rows.push(['Loại đáp án', !eliminate.wrong, eliminate.wrong ? 'loại nhầm đáp án đúng' : `loại đúng ${eliminate.list.length} đáp án`]);
  if (meaning) rows.push(['Nghĩa đáp án', null, 'đã mở xem nghĩa']);
  return (
    <ul className="recap">
      {rows.map(([title, ok, text]) => <li key={title}><b className={ok === null ? '' : ok ? 'good' : 'bad'}>{title}{ok === null ? '' : ok ? ' ✓' : ' ✗'}</b> {text}</li>)}
    </ul>
  );
}
