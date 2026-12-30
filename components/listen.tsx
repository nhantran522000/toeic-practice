// Listening, Parts 1 and 2: play, choose, then read what was said.
import { useRef, useState } from 'react';
import { LETTERS, device } from '../lib/client.ts';
import { listenTips, type Round, type ShortRound } from '../lib/listening.ts';
import { record } from '../lib/store.ts';
import type { ListenQuestion } from '../lib/types.ts';
import { Frame, Notice } from './frame.tsx';
import { useKeys, useScrollTop, useStopwatch } from './hooks.ts';
import { English } from './text.tsx';

export const SLOW = 0.75;

export function Listen({ round, onHome, onListen, next }: { round: ShortRound; onHome: () => void; onListen: (round: Round) => void; next: () => Round | null }) {
  const { test, part, questions, again } = round, audio = useRef<HTMLAudioElement>(null), timer = useStopwatch(), [attempt] = useState(() => crypto.randomUUID());
  const [at, setAt] = useState(0), [choice, setChoice] = useState<number>(), [read, setRead] = useState(false), [plays, setPlays] = useState(0), [playing, setPlaying] = useState(false), [failed, setFailed] = useState(false), [slow, setSlow] = useState(false), [missed, setMissed] = useState<ListenQuestion[]>([]);
  const q = questions[at], answered = choice !== undefined, url = (file: string) => `/media/${test.id}/${file}`;

  /** Called straight from a tap, because phones refuse to play sound otherwise. */
  const play = (question: ListenQuestion, rate = slow ? SLOW : 1) => {
    const el = audio.current!;
    el.src = url(question.audio);
    el.defaultPlaybackRate = el.playbackRate = rate;
    setFailed(false);
    el.play().catch((e: Error) => { if (e.name !== 'AbortError') setFailed(true); });
  };
  const listen = () => { setPlays(plays + 1); play(q); };
  const choose = (option: number) => {
    if (answered || option >= q.lines.length || !(plays || read)) return;
    const correct = option === q.answer;
    setChoice(option);
    if (!correct) setMissed([...missed, q]);
    void record({ id: crypto.randomUUID(), t: Date.now(), type: 'listen', device: device(), attempt, question: `${test.id}-${q.n}`, part, choice: option, correct, seconds: timer.lap(), plays, read, ...(again && { again }) });
  };
  const advance = () => {
    const following = questions[at + 1];
    audio.current!.pause();
    setAt(at + 1);
    if (!following) return;
    setChoice(undefined);
    setRead(false);
    setPlays(1);
    timer.reset();
    play(following);
  };
  useKeys((key) => {
    if (!q) return;
    if (key === 'r') listen();
    else if (key === 'Enter') { if (answered) advance(); } else if ('1234'.includes(key)) choose(Number(key) - 1);
    else if ('abcd'.includes(key)) choose('abcd'.indexOf(key));
  });

  if (!q) return <Finished round={round} missed={missed} onHome={onHome} onListen={onListen} next={next} />;
  const text = answered || read, listenLabel = playing ? 'Đang nghe…' : plays ? 'Nghe lại' : 'Nghe';
  return (
    <>
    {/* Outside the frame, which is replaced for each question: phones only trust the player that was tapped. */}
    <audio ref={audio} onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => { setPlaying(false); setFailed(true); }} />
    <Frame key={at} bar={{ left: 'Dừng', middle: `Nghe ${at + 1}/${questions.length}`, right: `Part ${part}`, onLeave: onHome }} actions={answered && <button className="btn" data-next onClick={advance}>{at + 1 < questions.length ? 'Câu tiếp' : 'Xong'}</button>}>
      {/* eslint-disable-next-line @next/next/no-img-element -- served as is, from the private bank */}
      {q.image && <img className="photo" src={url(q.image)} alt={`Tranh câu ${q.n}`} />}
      <div className="player">
        <button className={`btn ${answered ? 'secondary' : ''}`} data-play onClick={listen}>{listenLabel}</button>
        <button className="btn secondary" data-slow aria-pressed={slow} onClick={() => { setSlow(!slow); if (audio.current) audio.current.playbackRate = slow ? 1 : SLOW; }}>Đọc chậm</button>
      </div>
      {failed && <Notice good={false}>Chưa phát được âm thanh. Phần nghe cần có mạng, kiểm tra rồi bấm Nghe lại.</Notice>}
      {answered && <Notice good={choice === q.answer}>{choice === q.answer ? 'Đúng rồi!' : `Chưa đúng. Đáp án là ${LETTERS[q.answer]}.`}</Notice>}
      {text && q.question && <p className="prompt en" lang="en">{q.question}</p>}
      <div className={`options ${text ? '' : 'letters'}`} data-question={q.n}>
        {q.lines.map((line, i) => {
          if (!answered) return <button key={i} data-option={i} disabled={!plays && !read} onClick={() => choose(i)}><b>{LETTERS[i]}</b>{read && <English>{line}</English>}</button>;
          const [state, label] = i === q.answer ? ['right', 'Đúng'] : i === choice ? ['wrong', 'Bạn chọn'] : ['', ''];
          return <div key={i} className={state}><b>{LETTERS[i]}</b><English>{line}</English>{label && <i>{label}</i>}</div>;
        })}
      </div>
      {!text && plays > 0 && <button className="reveal" data-read onClick={() => setRead(true)}>Khó quá, cho xem chữ</button>}
      {answered && <div className="solution">{listenTips(q).map((tip) => <p key={tip}>{tip}</p>)}<p className="dim small">Bấm Nghe lại và nhìn theo chữ một lần. Bấm vào từ lạ để xem nghĩa.</p></div>}
    </Frame>
    </>
  );
}

function Finished({ round, missed, onHome, onListen, next }: { round: ShortRound; missed: ListenQuestion[]; onHome: () => void; onListen: (round: Round) => void; next: () => Round | null }) {
  useScrollTop();
  const total = round.questions.length, following = next();
  return (
    <div className="page finished">
      <h1>Nghe xong {total} câu</h1>
      <p style={{ marginTop: 14 }}>Đúng <b className="num">{total - missed.length}/{total}</b> câu. {missed.length ? 'Nghe lại câu sai một lần rồi nghỉ là đủ.' : 'Giỏi lắm!'}</p>
      <div className="row">
        <button className="btn secondary" data-home onClick={onHome}>Nghỉ</button>
        {missed.length > 0 && <button className="btn" data-missed onClick={() => onListen({ ...round, questions: missed, again: true })}>Nghe lại {missed.length} câu sai</button>}
        {following && <button className={`btn ${missed.length ? 'secondary' : ''}`} data-more onClick={() => onListen(following)}>Nghe lượt nữa</button>}
      </div>
    </div>
  );
}
