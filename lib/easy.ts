// The easiest mode starts like the real test. Its guide goes straight to the point in two steps:
// the clue with its formula and a tip, then the options that do not fit. Pure functions, no DOM.
import { kindOf } from './grading.ts';
import { tipFor } from './tips.ts';
import type { Part, Question } from './types.ts';

const POS: Record<string, string> = { n: 'danh từ', v: 'động từ', adj: 'tính từ', adv: 'trạng từ', prep: 'giới từ', conj: 'liên từ', pron: 'đại từ', det: 'từ hạn định' };
const letters = (list: number[]) => list.map((i) => 'ABCD'[i]).join(', ');

export interface GuideStep { title: string; formula?: string; lines: string[]; tip?: string }
export interface Guide { clue?: string; steps: [clue: GuideStep, choice: GuideStep] }

export function guideFor(question: Question, part: Part): Guide {
  const { kind, options, answer, steps, marks } = question;
  const clues = marks.filter((m) => m.clue && m.note), group = kindOf(kind, part);
  // The clue with a formula is the one to look at first; in Part 7 the evidence comes after the keywords.
  const clue = ['___', '=>', ' + '].flatMap((sign) => clues.find((m) => m.note.includes(sign)) ?? [])[0] ?? clues.at(part === 7 ? -1 : 0);
  const [formula, ...rest] = clue?.note.split(' | ') ?? [], meanings = rest.map((m) => (m.includes(':') || m.includes('=') ? m : `${clue!.text}: ${m}`));
  const said = formula?.includes('___') && formula.includes('=>'); // the formula already says what step 2 says
  const wrong = options.map((_, i) => i).filter((i) => i !== answer), pos = options[answer][1];
  // Where the part of speech decides, it is named as the reason.
  const other = ['Từ loại', 'Giới từ, liên từ'].includes(group) && POS[pos] ? wrong.filter((i) => options[i][1] !== pos) : [], others = wrong.filter((i) => !other.includes(i));
  const reason = part === 7 ? 'Không khớp với bài' : group === 'Dạng động từ' ? 'Sai dạng' : group === 'Điền câu' ? 'Không nối được ý' : 'Không hợp nghĩa hoặc cách dùng';
  return {
    clue: clue?.text,
    steps: [
      { title: kind, formula, lines: [...meanings, ...(said ? [] : [steps[1]])], tip: tipFor(question, part) },
      { title: `Loại ${letters(wrong)}`, lines: [steps[2], other.length ? `Không phải ${POS[pos]}: ${letters(other)}` : '', others.length ? `${reason}: ${letters(others)}` : ''].filter(Boolean) },
    ],
  };
}
