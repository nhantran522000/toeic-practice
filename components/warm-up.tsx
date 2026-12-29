// A few minutes of vocabulary before the questions: recall the meaning, then check.
import { useEffect, useState } from 'react';
import { canSpeak, device, findQuestion, loadTest, loadWords, speak } from '../lib/client.ts';
import { dayOf, splitId } from '../lib/rules.ts';
import { allEvents, record } from '../lib/store.ts';
import type { AnswerEvent, Question } from '../lib/types.ts';
import { WORDS_PER_DAY, warmUp, type Card } from '../lib/words.ts';
import { Frame, Loading } from './frame.tsx';
import { useKeys, useScrollTop } from './hooks.ts';
import { Sentence, highlight } from './text.tsx';

/** Part 5 questions already answered: missed ones first, then the newest. */
async function answeredQuestions(): Promise<Question[]> {
  const latest = new Map<string, AnswerEvent>();
  for (const e of allEvents()) if (e.type === 'answer' && e.part === 5 && e.t >= (latest.get(e.question)?.t ?? 0)) latest.set(e.question, e);
  const missed = new Set(allEvents().flatMap((e) => (e.type === 'answer' && !e.correct ? e.question : [])));
  const list = [...latest.values()].sort((a, b) => Number(missed.has(b.question)) - Number(missed.has(a.question)) || b.t - a.t);
  const questions = await Promise.all(list.map(async (e) => { const [test, n] = splitId(e.question); return loadTest(test).then((t) => findQuestion(t, n)[1], () => []); }));
  return questions.flat();
}

export function WarmUp({ onHome }: { onHome: () => void }) {
  const [cards, setCards] = useState<Card[]>(), [queue, setQueue] = useState<Card[]>([]), [shown, setShown] = useState(false), [attempt] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let active = true;
    void Promise.all([answeredQuestions(), loadWords()]).then(([questions, dictionary]) => {
      if (!active) return;
      const list = warmUp(allEvents(), questions, dictionary, dayOf(new Date()));
      setCards(list);
      setQueue(list);
    });
    return () => { active = false; };
  }, []);
  const [card] = queue;
  const answer = (known: boolean) => {
    setShown(false);
    setQueue([...queue.slice(1), ...(known ? [] : [card])]); // forgotten words come back at the end
    void record({ id: crypto.randomUUID(), t: Date.now(), type: 'word', device: device(), attempt, word: card.word, sentence: card.sentence, known });
  };
  useKeys((key) => {
    if (!card) return;
    if (!shown) { if (key === 'Enter' || key === ' ') setShown(true); } else if (key === '1') answer(false); else if (key === '2' || key === 'Enter') answer(true);
  });

  if (!cards) return <Loading />;
  if (!card) return <Finished count={cards.length} onHome={onHome} />;
  return (
    <Frame key={card.word} bar={{ left: 'Dừng', middle: `Còn ${queue.length} từ`, onLeave: onHome }}
      actions={shown ? <><button className="btn secondary" data-forgotten onClick={() => answer(false)}>Chưa nhớ</button><button className="btn" data-known onClick={() => answer(true)}>Nhớ rồi</button></> : <button className="btn" data-show onClick={() => setShown(true)}>Xem nghĩa</button>}>
      <p className="hint">Đọc to từ và câu, rồi thử nhớ nghĩa.</p>
      <h1 className="en" lang="en" data-word>{card.word}</h1>
      {card.sentence && <div className="example"><Sentence text={card.sentence} decorations={highlight(card.sentence, [{ text: card.sentence.match(new RegExp(`\\b${card.word}\\b`, 'i'))?.[0] ?? card.word, color: 'y', clue: false }])} /></div>}
      {canSpeak() && <div className="row"><button className="btn secondary" onClick={() => speak(card.word)}>Nghe từ</button>{card.sentence && <button className="btn secondary" onClick={() => speak(card.sentence)}>Nghe câu</button>}</div>}
      {shown && <ul className="meanings" role="status">{card.meanings.map((m) => <li key={m}>{m}</li>)}</ul>}
    </Frame>
  );
}

function Finished({ count, onHome }: { count: number; onHome: () => void }) {
  useScrollTop();
  return (
    <div className="page">
      <h1>{count ? `Xong ${count} từ` : 'Hôm nay chưa có từ nào'}</h1>
      <p style={{ margin: '10px 0 20px' }}>{count ? 'Đứng dậy đi lại vài phút rồi làm câu mới.' : `Khi làm bài, bấm vào từ lạ để xem nghĩa. Hôm sau từ đó sẽ vào đây, mỗi ngày tối đa ${WORDS_PER_DAY} từ.`}</p>
      <button className="btn" onClick={onHome}>Về danh sách đề</button>
    </div>
  );
}
