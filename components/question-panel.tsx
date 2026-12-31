import { Flag } from 'lucide-react';
import { LETTERS } from '../lib/client.ts';
import { isHidden, reply, screenAt, toggleFlag, track, useExam } from '../lib/exam-state.ts';
import { isSpeaking, isSw } from '../lib/parts.ts';
import { cn } from '../lib/utils.ts';
import type { ExamQuestion, Screen } from '../lib/types.ts';
import { Recorder } from './recorder.tsx';
import { Button } from './ui/button.tsx';
import { English } from './text.tsx';
import { Textarea } from './ui/input.tsx';

export const Number = ({ children }: { children: number }) => <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-semibold text-link tabular-nums">{children}</span>;
export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export function QuestionPanel({ screen, question }: { screen: Screen; question: ExamQuestion }) {
  const flagged = useExam((s) => s.flags.includes(question.id)), hidden = useExam(isHidden);
  return (
    <div data-question={question.id} className="flex gap-3">
      <Number>{question.n}</Number>
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex min-h-9 items-start justify-between gap-2">
          <p className="pt-1.5 font-semibold whitespace-pre-line">{question.text && <English>{question.text}</English>}</p>
          <button type="button" data-flag={question.id} aria-pressed={flagged} aria-label={`Đánh dấu câu ${question.n}`} className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent aria-pressed:text-bad" onClick={() => toggleFlag(question.id)}>
            <Flag className={cn('size-5', flagged && 'fill-current')} />
          </button>
        </div>
        {isSpeaking(question.part) ? <Recorder key={question.id} screen={screen} /> : isSw(question.part) ? <Writing question={question} /> : hidden ? <Reveal /> : <Options question={question} />}
      </div>
    </div>
  );
}

function Reveal() {
  const noted = useExam((s) => Boolean(s.notes[screenAt(s).key]?.trim()));
  return (
    <div className="space-y-3">
      <p>Ghi nghĩa tiếng Việt cần điền vào ô note trước, rồi mở đáp án.</p>
      <Button variant="outline" data-reveal disabled={!noted} onClick={() => track('reveal')}>Xem đáp án A, B, C, D</Button>
    </div>
  );
}

function Options({ question }: { question: ExamQuestion }) {
  const answer = useExam((s) => s.answers[question.id]), chosen = answer && 'choice' in answer ? answer.choice : null;
  return (
    <div role="radiogroup" aria-label={`Câu ${question.n}`} className="space-y-2">
      {question.options.map((text, i) => (
        <label key={i} className="flex min-h-11 items-center gap-3 rounded-md border px-4 py-2.5 hover:bg-accent has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
          <input type="radio" name={question.id} data-option={i} checked={chosen === i} className="size-4 shrink-0 accent-primary" onChange={() => reply(question.id, { choice: i })} />
          <span className="min-w-0">{LETTERS[i]}{text && <>. <English>{text}</English></>}</span>
        </label>
      ))}
    </div>
  );
}

function Writing({ question }: { question: ExamQuestion }) {
  const answer = useExam((s) => s.answers[question.id]), text = answer && 'text' in answer ? answer.text : '';
  return (
    <div className="space-y-1.5">
      <Textarea lang="en" aria-label={`Bài viết câu ${question.n}`} value={text} rows={question.part === 'W1' ? 3 : 12} maxLength={15000} spellCheck={false} autoCorrect="off" autoCapitalize="off" autoComplete="off" onChange={(e) => reply(question.id, { text: e.target.value })} />
      <p data-words className="text-right text-sm text-muted-foreground tabular-nums">{wordCount(text)} từ</p>
    </div>
  );
}
