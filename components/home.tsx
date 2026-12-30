import { useMemo, useState } from 'react';
import { PARTS, PART_NAMES, clock, settings, shortDate, sum } from '../lib/client.ts';
import { DAILY_LIMIT, computeProgress, dailyPlan, dayOf, splitId, type DailyPlan, type Progress } from '../lib/rules.ts';
import type { Snapshot } from '../lib/store.ts';
import { PIECES, pictureOf, roundsPlayed } from '../lib/games.ts';
import { WORDS_PER_DAY } from '../lib/words.ts';
import { LISTEN_PARTS, firstAnswers, listenScore, nextRound, roundFor, type Round } from '../lib/listening.ts';
import type { DraftEvent, ListenTest, LogEvent, Part, Style, TestEntry } from '../lib/types.ts';
import { GAMES, gameName, type Game } from './games.tsx';
import { useScrollTop, useStore } from './hooks.ts';
import { Picture } from './picture.tsx';

export type Run = Pick<DraftEvent, 'attempt' | 'test' | 'part' | 'answers' | 'times' | 'position' | 'flags' | 'style'>;
interface Props {
  index: TestEntry[];
  listening: ListenTest[];
  onListen: (round: Round) => void;
  onRun: (run: Run) => void;
  onPractise: (rounds: DailyPlan['rounds']) => void;
  onFind: () => void;
  onWords: () => void;
  onGame: (game: Game) => void;
  onResults: (attempt: string) => void;
}

export function Home({ index, listening, onListen, onRun, onPractise, onFind, onWords, onGame, onResults }: Props) {
  const store = useStore(), progress = useMemo(() => computeProgress(store.events), [store.events]);
  const [openTest, setOpenTest] = useState<string | null>(null), heard = useMemo(() => firstAnswers(store.events), [store.events]);
  useScrollTop();
  const mastered = Object.values(progress.tests).filter((t) => t.mastered).length;
  const tests = allTests(index, listening), collections = Object.entries(Object.groupBy(tests, (t) => t.title.replace(/ Test \d+$/, '')));
  const titleOf = (id: string) => index.find((t) => t.id === id)?.title ?? id;

  return (
    <div className="page">
      <div className="row between"><h1>Luyện đề</h1><span className="dim small num">{tests.length} đề · đã thạo {mastered}</span></div>
      <Play events={store.events} onGame={onGame} />
      <ListenTask tests={listening} events={store.events} onListen={onListen} />
      <Practice progress={progress} events={store.events} onPractise={onPractise} onFind={onFind} onWords={onWords} />
      {progress.drafts.slice(0, 3).map((d) => (
        <button key={d.attempt} className="task" data-draft={d.attempt} onClick={() => onRun(d)}>
          <span><b>Làm tiếp {titleOf(d.test)}</b><span className="dim small num">{PART_NAMES[d.part]}, {MODES[d.style ?? 'exam'].name.toLowerCase()} · đã chọn {Object.keys(d.answers).length} câu · {clock(sum(Object.values(d.times)))}</span></span>
          <span className="arrow">›</span>
        </button>
      ))}
      {collections.map(([title, tests = []]) => (
        <section key={title} className="collection">
          <h2>{title}</h2>
          {tests.map((t) => <TestRow key={t.id} test={t} recordings={listening.find((l) => l.id === t.id)} heard={heard} onListen={onListen} progress={progress} open={openTest === t.id} onToggle={() => setOpenTest(openTest === t.id ? null : t.id)} onRun={onRun} onResults={onResults} />)}
        </section>
      ))}
      <p className="dim small" style={{ marginTop: 28 }} id="sync">{syncText(store)}</p>
      <p className="dim small" id="version">Bản {process.env.NEXT_PUBLIC_BUILT_AT}</p>
    </div>
  );
}

/** Some tests only have listening so far. The listening file lists every test in order. */
const allTests = (index: TestEntry[], listening: ListenTest[]): TestEntry[] => listening.length ? [...listening.map(({ id, title }) => index.find((t) => t.id === id) ?? { id, title, counts: { 5: 0, 6: 0, 7: 0 } }), ...index.filter((t) => !listening.some((l) => l.id === t.id))] : index;
const LISTEN_NAMES = { 1: 'nghe và xem tranh', 2: 'nghe câu hỏi, chọn câu đáp', 3: 'nghe hội thoại, trả lời 3 câu', 4: 'nghe bài nói, trả lời 3 câu' };

function ListenTask({ tests, events, onListen }: { tests: ListenTest[]; events: LogEvent[]; onListen: Props['onListen'] }) {
  const round = useMemo(() => nextRound(tests, events), [tests, events]);
  if (!round) return null;
  return (
    <button className="task" data-listen onClick={() => onListen(round)}>
      <span><b>{'talk' in round ? 'Nghe 1 đoạn' : `Nghe ${round.questions.length} câu`}</b><span className="dim small">{round.test.title}, Part {round.part}: {LISTEN_NAMES[round.part]}. Khoảng 3 phút</span></span><span className="arrow">›</span>
    </button>
  );
}

const GAME_NOTES: Record<Game, string> = { match: '5 từ, 5 nghĩa', duel: '5 câu ngắn' };

function Play({ events, onGame }: { events: LogEvent[]; onGame: Props['onGame'] }) {
  if (!events.some((e) => e.type === 'answer')) return null; // the games are made from answered questions
  const rounds = roundsPlayed(events), { picture, pieces } = pictureOf(rounds);
  return (
    <section className="play">
      <Picture rounds={rounds} className="small-picture" />
      <div><h2>Chơi một lượt</h2><p className="dim small">Khoảng 2 phút, không tính giờ. Tranh {picture + 1}: {pieces}/{PIECES} mảnh</p></div>
      <div className="row">{GAMES.map((g) => <button key={g} className="btn" data-game={g} onClick={() => onGame(g)}>{gameName(g, events)}<small>{GAME_NOTES[g]}</small></button>)}</div>
    </section>
  );
}

function Practice({ progress, events, onPractise, onFind, onWords }: { progress: Progress; events: LogEvent[] } & Pick<Props, 'onPractise' | 'onFind' | 'onWords'>) {
  const today = dayOf(new Date()), plan = dailyPlan(progress, events, today), learning = Object.values(progress.skills).filter((s) => !s.mastered);
  const readings = new Set(events.filter((e) => e.type === 'answer' && e.mode === 'find' && dayOf(e.t) === today).map((e) => e.attempt)).size;
  const next = learning.map((s) => s.due).sort()[0];
  const cards = new Set(events.flatMap((e) => (e.type === 'word' && dayOf(e.t) === today ? e.word : []))).size;
  const hasWords = events.some((e) => e.type === 'answer' || e.type === 'lookup');
  if (!hasWords) return null;
  return (
    <details className="more">
      <summary>Luyện thêm khi còn sức</summary>
      {cards < WORDS_PER_DAY && (
        <button className="task" data-words onClick={onWords}>
          <span><b>Khởi động từ vựng</b><span className="dim small">Khoảng 5 phút, từ trong các câu bạn đã làm hoặc đã tra</span></span><span className="arrow">›</span>
        </button>
      )}
      {plan.total > 0 ? (
        <button className="task" data-practise onClick={() => onPractise(plan.rounds)}>
          <span className="count num">{plan.total}</span><span><b>Luyện câu mới cùng dạng</b><span className="dim small">Từ {plan.rounds.length} dạng bạn từng sai. Làm xong là nghỉ được.</span></span><span className="arrow">›</span>
        </button>
      ) : learning.length > 0 && (
        <p className="dim" style={{ marginTop: 12 }}>{plan.waiting ? `Hôm nay đã luyện đủ ${DAILY_LIMIT} câu. Nghỉ thôi, mai luyện tiếp.` : `Hôm nay không có dạng nào phải luyện. ${learning.length} dạng đang chờ, gần nhất ngày ${shortDate(next)}.`}</p>
      )}
      <button className="task" data-find onClick={onFind}>
        <span><b>Tìm bằng chứng Part 7</b><span className="dim small">{readings ? `Hôm nay đã làm ${readings} bài. Có thể làm thêm.` : 'Mỗi ngày một bài ngắn, chỉ cần tìm câu chứa bằng chứng'}</span></span><span className="arrow">›</span>
      </button>
    </details>
  );
}

interface RowProps { test: TestEntry; recordings?: ListenTest; heard: ReturnType<typeof firstAnswers>; onListen: Props['onListen']; progress: Progress; onRun: Props['onRun']; onResults: Props['onResults'] }

function TestRow({ open, onToggle, ...row }: RowProps & { open: boolean; onToggle: () => void }) {
  const { test, recordings, heard, progress } = row, state = progress.tests[test.id];
  return (
    <div className="test">
      <button data-test={test.id} aria-expanded={open} onClick={onToggle}>
        <span className="name">{test.title.match(/Test \d+$/)?.[0] ?? test.title}{state?.mastered && <> <span className="badge">Thạo</span></>}</span>
        <span className="scores num">
          {recordings && LISTEN_PARTS.map((p) => {
            const { done, correct, total } = listenScore(recordings, p, heard);
            return <span key={p} className={!done ? '' : correct === total ? 'perfect' : 'filled'}>{done ? `${correct}/${done}` : `P${p}`}</span>;
          })}
          {PARTS.filter((p) => test.counts[p]).map((p) => {
            const score = state?.parts[p];
            return <span key={p} className={!score ? '' : score.correct === score.total ? 'perfect' : 'filled'}>{score ? `${score.correct}/${score.total}` : `P${p}`}</span>;
          })}
        </span>
      </button>
      {open && <Parts {...row} />}
    </div>
  );
}

type ModeName = Style | 'exam';
const MODES: Record<ModeName, { name: string; note: string }> = {
  easy: { name: 'Dễ nhất', note: 'Lúc đầu như đề thật. Bí thì bấm Hướng dẫn, app chỉ dấu hiệu, công thức, rồi loại đáp án sai. Không tính điểm.' },
  steps: { name: 'Từng bước', note: 'Đoán dạng, tìm dấu hiệu, loại đáp án, rồi xem giải ngay từng câu.' },
  exam: { name: 'Thi thử', note: 'Có đồng hồ, nộp bài xong mới biết đúng sai.' },
};

function Parts(props: RowProps) {
  const { test, recordings, heard, onListen } = props, canRead = PARTS.some((p) => test.counts[p]);
  return (
    <div className="parts">
      {recordings && <h3>Nghe</h3>}
      {recordings && LISTEN_PARTS.map((p) => {
        const { total, done, correct } = listenScore(recordings, p, heard);
        return (
          <div key={p} className="row">
            <div><b>Part {p}</b> <span className="dim small num">{total} câu{done > 0 && ` · đã nghe ${done}, đúng ${correct}`}</span></div>
            <button className="btn" data-listen-part={p} onClick={() => onListen(roundFor(recordings, p, heard))}>{!done ? 'Nghe' : done < total ? 'Nghe tiếp' : correct < total ? 'Nghe lại câu sai' : 'Nghe lại'}</button>
          </div>
        );
      })}
      {canRead ? <ReadingParts {...props} /> : <p className="dim small">Đề này mới có phần Nghe.</p>}
    </div>
  );
}

function ReadingParts({ test, recordings, progress, onRun, onResults }: RowProps) {
  const [mode, setMode] = useState(() => settings.mode), [coloring, setColoring] = useState(() => settings.coloring);
  const learning = new Set(Object.entries(progress.openMisses).filter(([id]) => splitId(id)[0] === test.id).map(([, skill]) => skill)).size;
  const start = (part: Part | 'all') => onRun({ attempt: crypto.randomUUID(), test: test.id, part, answers: {}, times: {}, position: 0, ...(mode !== 'exam' && { style: mode }) });
  const choose = (next: ModeName) => { settings.saveMode(next); setMode(next); };

  return (
    <>
      {recordings && <h3>Đọc</h3>}
      <div className="switch">{(Object.keys(MODES) as ModeName[]).map((m) => <button key={m} data-mode={m} aria-pressed={m === mode} onClick={() => choose(m)}>{MODES[m].name}</button>)}</div>
      <p className="dim small">{MODES[mode].note}</p>
      {mode === 'steps' && <label className="check"><input type="checkbox" checked={coloring} onChange={(e) => { settings.coloring = e.target.checked; setColoring(e.target.checked); }} />Có bước tô từ loại ở Part 5</label>}
      {learning > 0 && <p className="dim small">Còn {learning} dạng sai trong đề này đang luyện.</p>}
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
      {mode === 'exam' && <div className="row"><div><b>Cả đề</b> <span className="dim small">75 phút</span></div><button className="btn" data-start="all" onClick={() => start('all')}>Làm</button></div>}
    </>
  );
}

function syncText({ pending, online }: Snapshot) {
  if (online === false) return pending ? `Chưa nối được server, ${pending} mục sẽ tự gửi sau` : 'Chưa nối được server, vẫn làm bài được';
  if (pending) return 'Đang gửi nhật ký…';
  return online ? 'Đã gửi hết nhật ký' : '';
}
