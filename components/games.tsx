// The two games: match words with meanings, and choose between a few answers.
// No clock and no score; a wrong tap gives a hint and another try.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LETTERS, answeredQuestions, canSpeak, device, loadAllTests, loadWords, speak } from '../lib/client.ts';
import { PIECES, choiceCount, pickDuels, pickPairs, pictureOf, roundsPlayed, shuffled, type Duel, type Pair } from '../lib/games.ts';
import { dayOf } from '../lib/rules.ts';
import { allEvents, record } from '../lib/store.ts';
import type { LogEvent, PlayEvent, TestEntry } from '../lib/types.ts';
import { Frame, Loading, type BarProps } from './frame.tsx';
import { useScrollTop, useStopwatch } from './hooks.ts';
import { Picture, pictureName } from './picture.tsx';
import { English, Prompt, Sentence } from './text.tsx';

export type Game = PlayEvent['game'];
export const GAMES: Game[] = ['match', 'duel'];
export const gameName = (game: Game, events: LogEvent[]) => (game === 'match' ? 'Ghép cặp' : `Chọn 1 trong ${choiceCount(events)}`);
type Play = (item: Pick<PlayEvent, 'item' | 'firstTry' | 'seconds' | 'choices'>) => void;
interface RoundProps<T> { items: T[]; bar: BarProps; onPlay: Play; onDone: () => void }

export function Games({ game, index, onHome }: { game: Game; index: TestEntry[]; onHome: () => void }) {
  const [round, setRound] = useState(0);
  return <Round key={round} game={game} index={index} onHome={onHome} onAgain={() => setRound(round + 1)} />;
}

function Round({ game, index, onHome, onAgain }: { game: Game; index: TestEntry[]; onHome: () => void; onAgain: () => void }) {
  const [items, setItems] = useState<{ pairs: Pair[]; duels: Duel[] }>(), [attempt] = useState(() => crypto.randomUUID()), [done, setDone] = useState(false), [name] = useState(() => gameName(game, allEvents()));
  const finished = useRef(false); // a double tap must not count the round twice
  useEffect(() => {
    let active = true;
    const load = async () => (game === 'match'
      ? { pairs: pickPairs(allEvents(), await answeredQuestions(), await loadWords()), duels: [] }
      : { pairs: [], duels: pickDuels(allEvents(), await loadAllTests(index)) });
    void load().then((loaded) => { if (active) setItems(loaded); });
    return () => { active = false; };
  }, [game, index]);

  const base = () => ({ id: crypto.randomUUID(), t: Date.now(), device: device(), attempt, game });
  const props = {
    bar: { left: 'Dừng', middle: name, onLeave: onHome },
    onPlay: (item: Parameters<Play>[0]) => void record({ ...base(), type: 'play', ...item }),
    onDone: () => {
      if (finished.current) return;
      finished.current = true;
      void record({ ...base(), type: 'round' }).then(() => setDone(true));
    },
  };
  if (!items) return <Loading />;
  if (done) return <Finished onHome={onHome} onAgain={onAgain} />;
  if (!items.pairs.length && !items.duels.length) return <Nothing onHome={onHome} />;
  return game === 'match' ? <Match items={items.pairs} {...props} /> : <Duels items={items.duels} {...props} />;
}

function Match({ items, bar, onPlay, onDone }: RoundProps<Pair>) {
  const timer = useStopwatch(), [meanings] = useState(() => shuffled(items));
  const [word, setWord] = useState<Pair>(), [meaning, setMeaning] = useState<Pair>(), [matched, setMatched] = useState<Pair[]>([]), [missed, setMissed] = useState<Pair[]>([]), [hint, setHint] = useState<Pair>();
  const tap = (side: 'word' | 'meaning', pair: Pair) => {
    const w = side === 'word' ? pair : word, m = side === 'meaning' ? pair : meaning;
    setHint(undefined);
    if (!w || !m) { setWord(w); setMeaning(m); return; }
    setWord(undefined);
    setMeaning(undefined);
    if (w !== m) { setMissed([...missed, w]); setHint(w); return; }
    if (canSpeak()) speak(w.word);
    onPlay({ item: w.word, firstTry: !missed.includes(w), seconds: timer.lap() });
    setMatched([...matched, w]);
  };
  const column = (side: 'word' | 'meaning', list: Pair[], picked: Pair | undefined) => (
    <div>{list.map((p) => <button key={p.word} data-side={side} data-pair={p.word} disabled={matched.includes(p)} aria-pressed={picked === p} onClick={() => tap(side, p)}>{side === 'word' ? <English>{p.word}</English> : p.meaning}</button>)}</div>
  );
  const complete = matched.length === items.length;
  return (
    <Frame bar={bar} actions={complete && <button className="btn" data-next onClick={onDone}>Nhận mảnh ghép</button>}>
      <p className="hint">{complete ? 'Ghép xong hết rồi!' : 'Chạm một từ, rồi chạm nghĩa của nó.'}</p>
      <div className="pairs">{column('word', items, word)}{column('meaning', meanings, meaning)}</div>
      <div className="game-hint" role="status">{hint && (hint.sentence ? <><p>Chưa khớp. Xem từ này trong câu:</p><Sentence text={hint.sentence} decorations={[]} /></> : <p>Chưa khớp, thử nghĩa khác cho <English>{hint.word}</English> nhé.</p>)}</div>
    </Frame>
  );
}

function Duels({ items, bar, onPlay, onDone }: RoundProps<Duel>) {
  const [queue, setQueue] = useState(() => items.map((duel) => ({ duel, repeat: false }))), [turn, setTurn] = useState(0);
  const [{ duel, repeat }] = queue;
  const next = (missed: boolean) => {
    const rest = [...queue.slice(1), ...(missed && !repeat ? [{ duel, repeat: true }] : [])];
    if (!rest.length) { onDone(); return; }
    setQueue(rest);
    setTurn(turn + 1);
  };
  return <DuelCard key={turn} duel={duel} bar={bar} onPlay={(item) => { if (!repeat) onPlay(item); }} onNext={next} />;
}

function DuelCard({ duel: { id, question, options }, bar, onPlay, onNext }: { duel: Duel; bar: BarProps; onPlay: Play; onNext: (missed: boolean) => void }) {
  const timer = useStopwatch(), [wrong, setWrong] = useState<number[]>([]), [solved, setSolved] = useState(false);
  const clues = question.marks.filter((m) => m.clue), note = clues.find((m) => m.note)?.note ?? question.steps[1];
  const choose = (option: number) => {
    if (solved) return;
    if (option !== question.answer) { setWrong([...wrong, option]); return; }
    setSolved(true);
    onPlay({ item: id, firstTry: !wrong.length, seconds: timer.lap(), choices: options.length });
  };
  const sentence = question.text.replace(/_{3,}|-{5,}/, question.options[question.answer][0]);
  let message: ReactNode = null;
  if (solved) message = <><p><b>{question.explanation}</b></p>{canSpeak() && <button className="btn secondary" onClick={() => speak(sentence)}>Nghe câu</button>}</>;
  else if (wrong.length) message = <p>Chưa phải. Gợi ý: {note}</p>;
  return (
    <Frame bar={bar} actions={solved && <button className="btn" data-next onClick={() => onNext(wrong.length > 0)}>Tiếp</button>}>
      <div className="question">
        <Prompt question={question} marks={clues.map((m) => ({ ...m, color: '' }))} />
        <div className="options" data-question={question.n}>
          {/* The original letters stay, because explanations refer to them. */}
          {options.map((i) => <button key={i} data-option={i} disabled={wrong.includes(i)} className={solved && i === question.answer ? 'right' : ''} onClick={() => choose(i)}><b>{LETTERS[i]}</b><English>{question.options[i][0]}</English></button>)}
        </div>
      </div>
      <div className="game-hint" role="status">{message}</div>
    </Frame>
  );
}

const ENOUGH = 5;
function Finished({ onHome, onAgain }: { onHome: () => void; onAgain: () => void }) {
  useScrollTop();
  const events = allEvents(), rounds = roundsPlayed(events), { pieces } = pictureOf(rounds);
  const today = events.filter((e) => e.type === 'round' && dayOf(e.t) === dayOf(new Date())).length;
  return (
    <div className="page finished">
      <h1>{pieces === PIECES ? `Mở xong tranh: ${pictureName(rounds)}` : 'Thêm một mảnh ghép!'}</h1>
      <Picture rounds={rounds} />
      <p>{today >= ENOUGH ? `Hôm nay bạn đã chơi ${today} lượt, vậy là đủ rồi.` : 'Chơi tiếp hay nghỉ đều được, mảnh ghép không mất.'}</p>
      <div className="row"><button className="btn secondary" data-again onClick={onAgain}>Chơi tiếp</button><button className="btn" data-rest onClick={onHome}>Nghỉ</button></div>
    </div>
  );
}
function Nothing({ onHome }: { onHome: () => void }) {
  return <div className="page"><h1>Chưa có gì để chơi</h1><p style={{ margin: '10px 0 20px' }}>Làm vài câu Part 5 trước, app sẽ lấy từ và dạng câu từ đó.</p><button className="btn" onClick={onHome}>Về trang chủ</button></div>;
}
