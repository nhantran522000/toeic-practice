import { useState, type ReactNode } from 'react';
import { LETTERS, PART_NAMES, clock, findQuestion, numberOf } from '../lib/client.ts';
import { causeOfMiss } from '../lib/grading.ts';
import { splitId } from '../lib/rules.ts';
import type { AnswerEvent, SubmitEvent, Test } from '../lib/types.ts';
import { WithTest } from './frame.tsx';
import { useScrollTop, useStore } from './hooks.ts';
import { QuestionTools } from './question-map.tsx';
import { Recap } from './recap.tsx';
import { Solution } from './text.tsx';

function countBy(list: string[]) {
  const counts = new Map<string, number>();
  for (const x of list) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}
const Row = ({ label, children }: { label: string; children: ReactNode }) => <><span>{label}</span><span>{children}</span></>;

export function Results({ attempt, onHome, onRetry }: { attempt: string; onHome: () => void; onRetry: (questions: string[]) => void }) {
  const events = useStore().events.filter((e) => e.attempt === attempt), submit = events.find((e): e is SubmitEvent => e.type === 'submit');
  const answers = events.filter((e): e is AnswerEvent => e.type === 'answer').sort((a, b) => numberOf(a) - numberOf(b));
  const wrong = answers.filter((e) => !e.correct), shown = answers.filter((e) => e.correct && e.hints === 2), right = answers.filter((e) => e.correct && !shown.includes(e)); // shown: the guide gave the answer
  useScrollTop();
  return (
    <WithTest id={splitId(answers[0].question)[0]} onHome={onHome}>
      {(test) => (
        <div className="page">
          <button className="dim" data-home onClick={onHome}>‹ Danh sách đề</button>
          <p className="dim">{test.title}, {PART_NAMES[submit?.part ?? answers[0].part]}</p>
          <p className="score num">{right.length}<small>/{answers.length}</small></p>
          <p className="dim num" style={{ margin: '6px 0 18px' }}>{clock(submit?.seconds ?? 0)}</p>
          <StepStats answers={answers} />
          {submit?.style === 'easy' && <div className="stats num"><Row label="Tự làm đúng">{right.filter((e) => !e.hints).length} câu</Row><Row label="Đúng sau khi xem công thức">{right.filter((e) => e.hints === 1).length} câu</Row><Row label="Xem hết hướng dẫn">{shown.length} câu</Row></div>}
          {wrong.length ? (
            <>
              <button className="btn" data-retry onClick={() => onRetry(wrong.map((e) => e.question))}>Làm lại {wrong.length} câu sai</button>
              {submit?.style !== 'easy' && <p className="dim small" style={{ marginTop: 8 }}>Từ ngày mai app đưa câu mới cùng dạng, cho tới khi bạn thạo dạng đó.</p>}
              <WeakKinds answers={answers} />
              <h2>Câu sai</h2>
              {wrong.map((e) => <Item key={e.id} answer={e} test={test} />)}
            </>
          ) : !shown.length && <p className="notice good">Đúng hết.</p>}
          {shown.length > 0 && <details className="item"><summary><b>Xem hết hướng dẫn ({shown.length})</b></summary><div>{shown.map((e) => <Item key={e.id} answer={e} test={test} />)}</div></details>}
          {right.length > 0 && <details className="item"><summary><b>Câu đúng ({right.length})</b></summary><div>{right.map((e) => <Item key={e.id} answer={e} test={test} />)}</div></details>}
        </div>
      )}
    </WithTest>
  );
}

function Item({ answer, test }: { answer: AnswerEvent; test: Test }) {
  const [opened, setOpened] = useState(false), [group, question] = findQuestion(test, numberOf(answer)); // solutions are drawn on first open
  const note = answer.correct ? '' : answer.choice == null ? 'bỏ trống' : `${LETTERS[answer.choice]}, đúng ${LETTERS[question.answer]}`;
  return (
    <details className="item" data-item={question.n} onToggle={(e) => { e.stopPropagation(); if (e.currentTarget.open) setOpened(true); }}>
      <summary><b className="num">{question.n}</b><span className="clip en" lang="en">{question.text || question.options[question.answer][0]}</span><span className="dim small">{note}</span></summary>
      <div>{opened && <><QuestionTools question={question} /><Recap steps={answer.steps} /><Solution group={group} question={question} choice={answer.choice} /></>}</div>
    </details>
  );
}

function WeakKinds({ answers }: { answers: AnswerEvent[] }) {
  const name = (e: AnswerEvent) => e.kind.replace(/\s*\(.*/, ''), total = new Map(countBy(answers.map(name)));
  return (
    <div className="stats num">
      <b>Dạng hay sai</b><span />
      {countBy(answers.filter((e) => !e.correct).map(name)).slice(0, 5).map(([kind, n]) => <Row key={kind} label={kind}>{n}/{total.get(kind)} sai</Row>)}
    </div>
  );
}

function StepStats({ answers }: { answers: AnswerEvent[] }) {
  const logs = answers.flatMap((e) => e.steps ?? []);
  if (!logs.length) return null;
  const ratio = (step: 'kind' | 'color' | 'clue') => { const list = logs.flatMap((s) => s[step] ?? []); return list.length ? `${list.filter((s) => s.correct).length}/${list.length} đúng` : ''; };
  const rows = [
    ['Đoán dạng câu', ratio('kind')], ['Tô từ loại', ratio('color')], ['Tìm dấu hiệu', ratio('clue')],
    ['Loại nhầm đáp án đúng', `${logs.filter((s) => s.eliminate.wrong).length} câu`], ['Phải xem nghĩa', `${logs.filter((s) => s.meaning).length} câu`],
  ].filter(([, value]) => value);
  const causes = countBy(answers.filter((e) => e.steps).flatMap((e) => causeOfMiss(e) ?? []));
  return (
    <div className="stats num">
      <b>Từng bước của bạn</b><span />
      {rows.map(([label, value]) => <Row key={label} label={label}>{value}</Row>)}
      {causes.length > 0 && <><b style={{ marginTop: 8 }}>Vì sao sai</b><span /></>}
      {causes.map(([cause, n]) => <Row key={cause} label={cause}>{n} câu</Row>)}
    </div>
  );
}
