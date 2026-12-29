// Tap a word to see its meaning. Plain text can be tapped at any time; words inside buttons
// (answers, tappable words) need the lookup button first, because a tap there already does something.
import { useEffect, useEffectEvent, useState } from 'react';
import { canSpeak, device, loadWords, speak } from '../lib/client.ts';
import { record } from '../lib/store.ts';
import { WORD, lookUp, sentenceWith } from '../lib/words.ts';

/** The word drawn at a point, or null when the point is beside the text. */
function wordAt(element: Element, x: number, y: number): string | null {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const m of node.nodeValue!.matchAll(WORD)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      for (const r of range.getClientRects()) if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top && y <= r.bottom) return m[0];
    }
  }
  return null;
}

export function WordLookup() {
  const [armed, setArmed] = useState(false), [found, setFound] = useState<{ word: string; meanings: string[] }>();
  const onClick = useEffectEvent((e: MouseEvent) => {
    const target = e.target as Element;
    if (target.closest('[data-lookup]')) return;
    setFound(undefined);
    const english = target.closest('[lang=en]') ?? (armed ? target.querySelector('[lang=en]') : null);
    if (!english || (!armed && target.closest('button, summary')) || getSelection()?.toString()) return;
    const word = wordAt(english, e.clientX, e.clientY);
    if (armed) { e.preventDefault(); e.stopPropagation(); }
    if (!word) return;
    setArmed(false);
    const block = target.closest('p, td, th'), inAnswers = target.closest('.options');
    const sentence = block && !inAnswers ? sentenceWith((block.textContent ?? '').replace(/^\s*\d+\.\s/, '').replaceAll('\u00a0', '_____'), word) : '';
    void loadWords().then((dictionary) => {
      const meanings = lookUp(dictionary, word);
      setFound({ word, meanings });
      return record({ id: crypto.randomUUID(), t: Date.now(), type: 'lookup', device: device(), attempt: '', word: word.toLowerCase(), sentence, found: meanings.length > 0 });
    });
  });
  useEffect(() => {
    const listener = (e: MouseEvent) => onClick(e);
    document.addEventListener('click', listener, true);
    return () => document.removeEventListener('click', listener, true);
  }, []);

  if (!found) return <button className="lookup" data-lookup aria-pressed={armed} onClick={() => setArmed(!armed)}>{armed ? 'Bấm vào một từ' : 'Tra từ'}</button>;
  return (
    <div className="sheet" data-lookup role="status">
      <div className="row between">
        <b className="en" lang="en">{found.word}</b>
        <span className="row">{canSpeak() && <button onClick={() => speak(found.word)}>Nghe</button>}<button data-close onClick={() => setFound(undefined)}>Đóng</button></span>
      </div>
      {found.meanings.length ? <ul>{found.meanings.map((m) => <li key={m}>{m}</li>)}</ul> : <p>Từ này chưa có trong từ điển.</p>}
    </div>
  );
}
