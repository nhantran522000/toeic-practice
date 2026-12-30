// Listening, Parts 3 and 4: read the questions, play the talk, answer them all, then read along.
import { useRef, useState } from 'react';
import { LETTERS, device } from '../lib/client.ts';
import { talkTip, type TalkRound } from '../lib/listening.ts';
import { record } from '../lib/store.ts';
import type { ListenEvent } from '../lib/types.ts';
import { Frame, Notice } from './frame.tsx';
import { useKeys, useStopwatch } from './hooks.ts';
import { SLOW } from './listen.tsx';
import { English } from './text.tsx';

const BACK = 5;

const save = (answer: Omit<ListenEvent, 'id' | 't' | 'type' | 'device'>) => void record({ id: crypto.randomUUID(), t: Date.now(), type: 'listen', device: device(), ...answer });

export function TalkScreen({ round, onHome, onNext }: { round: TalkRound; onHome: () => void; onNext: () => void }) {
  const { test, part, talk, questions, again } = round, audio = useRef<HTMLAudioElement>(null), stopAt = useRef(Infinity), timer = useStopwatch(), [attempt] = useState(() => crypto.randomUUID());
  const [choices, setChoices] = useState<Record<number, number>>({}), [checked, setChecked] = useState(false), [read, setRead] = useState(false), [plays, setPlays] = useState(0), [playing, setPlaying] = useState(false), [failed, setFailed] = useState(false), [slow, setSlow] = useState(false);
  const url = (file: string) => `/media/${test.id}/${file}`, complete = plays > 0 && questions.every((q) => choices[q.n] !== undefined), correct = questions.filter((q) => choices[q.n] === q.answer).length;

  const start = () => { setFailed(false); audio.current!.play().catch((e: Error) => { if (e.name !== 'AbortError') setFailed(true); }); };
  const toggle = () => {
    const el = audio.current!;
    stopAt.current = Infinity;
    if (!el.paused) { el.pause(); return; }
    if (el.currentTime === 0 || el.ended) setPlays(plays + 1);
    if (el.error) el.load(); // try again after a lost connection
    start();
  };
  const back = () => { audio.current!.currentTime = Math.max(0, audio.current!.currentTime - BACK); };
  const playLine = (index: number) => {
    const [from, to] = talk.lines[index];
    audio.current!.currentTime = from;
    stopAt.current = to;
    start();
  };
  const check = () => {
    const seconds = Math.round((timer.lap() / questions.length) * 10) / 10;
    audio.current!.pause();
    setChecked(true);
    scrollTo(0, 0);
    for (const q of questions) save({ attempt, question: `${test.id}-${q.n}`, part, choice: choices[q.n], correct: choices[q.n] === q.answer, seconds, plays, read, ...(again && { again }) });
  };
  useKeys((key) => {
    if (key === 'r') toggle();
    else if (key === 'ArrowLeft') back();
    else if (key === 'Enter') { if (checked) onNext(); else if (complete) check(); }
  });

  const line = (index: number) => <p key={index} className="spoken"><button data-line={index} aria-label="Nghe câu này" onClick={() => playLine(index)}>▶</button><English>{talk.lines[index][2]}</English></p>;
  return (
    <Frame bar={{ left: 'Dừng', middle: `Câu ${questions[0].n}-${questions.at(-1)!.n}`, right: `Part ${part}`, onLeave: onHome }}
      actions={checked ? <button className="btn" data-next onClick={onNext}>Đoạn tiếp</button> : complete && <button className="btn" data-check onClick={check}>Xem đáp án</button>}>
      <audio ref={audio} src={url(talk.audio)} preload="auto" onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => { setPlaying(false); if (plays) setFailed(true); }}
        onLoadedMetadata={(e) => { e.currentTarget.playbackRate = slow ? SLOW : 1; }} onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= stopAt.current) { stopAt.current = Infinity; e.currentTarget.pause(); } }} />
      <div className="player talk">
        <button className={`btn ${checked ? 'secondary' : ''}`} data-play onClick={toggle}>{playing ? 'Tạm dừng' : plays ? 'Nghe tiếp' : 'Nghe'}</button>
        <button className="btn secondary" data-back disabled={!plays} onClick={back}>Lùi {BACK} giây</button>
        <button className="btn secondary" data-slow aria-pressed={slow} onClick={() => { setSlow(!slow); audio.current!.playbackRate = slow ? 1 : SLOW; }}>Chậm</button>
      </div>
      {failed && <Notice good={false}>Chưa phát được âm thanh. Phần nghe cần có mạng, kiểm tra rồi bấm Nghe tiếp.</Notice>}
      {checked ? <Notice good={correct === questions.length}>Đúng {correct}/{questions.length}. Nghỉ ở đây cũng được.</Notice> : !plays && <p className="dim" style={{ marginBottom: 14 }}>Đọc trước {questions.length} câu hỏi, rồi bấm Nghe.</p>}
      {/* eslint-disable-next-line @next/next/no-img-element -- served as is, from the private bank */}
      {talk.image && <img className="photo graphic" src={url(talk.image)} alt="Bảng thông tin của đoạn nghe" />}
      {questions.map((q) => (
        <section key={q.n} className="talk-question">
          <p className="prompt en" lang="en"><b className="num">{q.n}.</b> {q.text}</p>
          <div className="options" data-question={q.n}>
            {q.options.map((option, i) => {
              if (!checked) return <button key={i} data-option={i} className={choices[q.n] === i ? 'picked' : ''} aria-pressed={choices[q.n] === i} onClick={() => setChoices({ ...choices, [q.n]: i })}><b>{LETTERS[i]}</b><English>{option}</English></button>;
              const [state, label] = i === q.answer ? ['right', 'Đúng'] : i === choices[q.n] ? ['wrong', 'Bạn chọn'] : ['', ''];
              return <div key={i} className={state}><b>{LETTERS[i]}</b><English>{option}</English>{label && <i>{label}</i>}</div>;
            })}
          </div>
          {checked && <div className="solution">{q.line !== undefined && <><p className="dim small">Máy đoán đáp án nằm ở câu này:</p>{line(q.line)}</>}<p>{talkTip(q.text)}</p></div>}
        </section>
      ))}
      {!checked && !read && plays > 0 && <button className="reveal" data-read onClick={() => setRead(true)}>Khó quá, cho xem chữ</button>}
      {(checked || read) && <section className="transcript"><h2>Lời thoại</h2><p className="dim small">Bấm ▶ để nghe từng câu. Bấm vào từ lạ để xem nghĩa.</p>{talk.lines.map((_, i) => line(i))}</section>}
    </Frame>
  );
}
