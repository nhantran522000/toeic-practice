import { useMemo, useState } from 'react';
import { PARTS, PART_NAMES, clock, settings, shortDate, sum } from '../lib/client.ts';
import { computeProgress, dayOf, dueQuestions, splitId, type Progress } from '../lib/rules.ts';
import type { Snapshot } from '../lib/store.ts';
import type { DraftEvent, Part, TestEntry } from '../lib/types.ts';
import { useScrollTop, useStore } from './hooks.ts';

export type Run = Pick<DraftEvent, 'attempt' | 'test' | 'part' | 'answers' | 'times' | 'position' | 'style'>;
interface Props {
  index: TestEntry[];
  onRun: (run: Run) => void;
  onReview: (questions: string[]) => void;
  onResults: (attempt: string) => void;
}

export function Home({ index, onRun, onReview, onResults }: Props) {
  const store = useStore(), progress = useMemo(() => computeProgress(store.events), [store.events]);
  const [openTest, setOpenTest] = useState<string | null>(null);
  useScrollTop();
  const due = dueQuestions(progress, dayOf(new Date())), mastered = Object.values(progress.tests).filter((t) => t.mastered).length;
  const collections = Object.entries(Object.groupBy(index, (t) => t.title.replace(/ Test \d+$/, '')));
  const titleOf = (id: string) => index.find((t) => t.id === id)?.title ?? id;

  return (
    <div className="page">
      <div className="row between"><h1>Luyện đề</h1><span className="dim small num">{mastered}/{index.length} đề đã thạo</span></div>
      <Due due={due} progress={progress} onReview={onReview} />
      {progress.drafts.slice(0, 3).map((d) => (
        <button key={d.attempt} className="task" data-draft={d.attempt} onClick={() => onRun(d)}>
          <span><b>Làm tiếp {titleOf(d.test)}</b><span className="dim small num">{PART_NAMES[d.part]}{d.style === 'steps' ? ', từng bước' : ', thi thử'} · đã chọn {Object.keys(d.answers).length} câu · {clock(sum(Object.values(d.times)))}</span></span>
          <span className="arrow">›</span>
        </button>
      ))}
      {collections.map(([title, tests = []]) => (
        <section key={title} className="collection">
          <h2>{title}</h2>
          {tests.map((t) => <TestRow key={t.id} test={t} progress={progress} open={openTest === t.id} onToggle={() => setOpenTest(openTest === t.id ? null : t.id)} onRun={onRun} onResults={onResults} />)}
        </section>
      ))}
      <p className="dim small" style={{ marginTop: 28 }} id="sync">{syncText(store)}</p>
      <p className="dim small" id="version">Bản {process.env.NEXT_PUBLIC_BUILT_AT}</p>
    </div>
  );
}

function Due({ due, progress, onReview }: { due: string[]; progress: Progress; onReview: Props['onReview'] }) {
  if (due.length) {
    return (
      <button className="task" data-review onClick={() => onReview(due)}>
        <span className="count num">{due.length}</span><span><b>Ôn câu đã sai</b><span className="dim small">Đến hạn hôm nay</span></span><span className="arrow">›</span>
      </button>
    );
  }
  const waiting = Object.values(progress.questions).filter((q) => !q.mastered).map((q) => q.due).sort();
  if (!waiting.length) return null;
  return <p className="dim" style={{ marginTop: 12 }}>Hôm nay không có câu nào phải ôn. {waiting.length} câu đang chờ, gần nhất ngày {shortDate(waiting[0])}.</p>;
}

interface RowProps { test: TestEntry; progress: Progress; onRun: Props['onRun']; onResults: Props['onResults'] }

function TestRow({ open, onToggle, ...row }: RowProps & { open: boolean; onToggle: () => void }) {
  const { test, progress } = row, state = progress.tests[test.id];
  return (
    <div className="test">
      <button data-test={test.id} aria-expanded={open} onClick={onToggle}>
        <span className="name">{test.title.match(/Test \d+$/)?.[0] ?? test.title}{state?.mastered && <> <span className="badge">Thạo</span></>}</span>
        <span className="scores num">
          {PARTS.map((p) => {
            const score = state?.parts[p];
            return <span key={p} className={!score ? '' : score.correct === score.total ? 'perfect' : 'filled'}>{score ? `${score.correct}/${score.total}` : `P${p}`}</span>;
          })}
        </span>
      </button>
      {open && <Parts {...row} />}
    </div>
  );
}

function Parts({ test, progress, onRun, onResults }: RowProps) {
  const [steps, setSteps] = useState(() => settings.stepByStep), [coloring, setColoring] = useState(() => settings.coloring);
  const learning = Object.entries(progress.questions).filter(([id, q]) => splitId(id)[0] === test.id && !q.mastered).length;
  const start = (part: Part | 'all') => onRun({ attempt: crypto.randomUUID(), test: test.id, part, answers: {}, times: {}, position: 0, ...(steps && { style: 'steps' }) });
  const choose = (on: boolean) => { settings.stepByStep = on; setSteps(on); };

  return (
    <div className="parts">
      <div className="switch"><button data-mode="steps" aria-pressed={steps} onClick={() => choose(true)}>Từng bước</button><button data-mode="exam" aria-pressed={!steps} onClick={() => choose(false)}>Thi thử</button></div>
      <p className="dim small">{steps ? 'Đoán dạng, tìm dấu hiệu, loại đáp án, rồi xem giải ngay từng câu.' : 'Có đồng hồ, nộp bài xong mới biết đúng sai.'}</p>
      {steps && <label className="check"><input type="checkbox" checked={coloring} onChange={(e) => { settings.coloring = e.target.checked; setColoring(e.target.checked); }} />Có bước tô từ loại ở Part 5</label>}
      {learning > 0 && <p className="dim small">Còn {learning} câu đang ôn lại.</p>}
      {PARTS.filter((p) => test.counts[p]).map((p) => {
        const score = progress.tests[test.id]?.parts[p];
        return (
          <div key={p} className="row">
            <div><b>Part {p}</b> <span className="dim small num">{test.counts[p]} câu{score && ` · ${score.correct}/${score.total} · ${clock(score.seconds)}`}</span></div>
            {score && <button className="btn secondary" data-results={score.attempt} onClick={() => onResults(score.attempt)}>Xem lại</button>}
            <button className="btn" data-start={p} onClick={() => start(p)}>{score ? 'Làm lại' : 'Làm'}</button>
          </div>
        );
      })}
      {!steps && <div className="row"><div><b>Cả đề</b> <span className="dim small">75 phút</span></div><button className="btn" data-start="all" onClick={() => start('all')}>Làm</button></div>}
    </div>
  );
}

function syncText({ pending, online }: Snapshot) {
  if (online === false) return pending ? `Chưa nối được server, ${pending} mục sẽ tự gửi sau` : 'Chưa nối được server, vẫn làm bài được';
  if (pending) return 'Đang gửi nhật ký…';
  return online ? 'Đã gửi hết nhật ký' : '';
}
