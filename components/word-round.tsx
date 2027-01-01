// The words at the start of a practice round: remember the meaning, look, and say whether it was right.
import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { device } from '../lib/client.ts';
import { record } from '../lib/store.ts';
import type { Word } from '../lib/words.ts';
import { Button } from './ui/button.tsx';
import { Card } from './ui/card.tsx';

/** Every look is saved at once, so leaving early loses nothing. */
export function WordRound({ words, onDone, onLeave }: { words: Word[]; onDone: () => void; onLeave: () => void }) {
  const [at, setAt] = useState(0), [open, setOpen] = useState(false), { word, partOfSpeech, meaning, sentence } = words[at];
  const mark = (known: boolean) => {
    void record({ type: 'recall', id: `recall-${crypto.randomUUID()}`, t: Date.now(), device: device(), attempt: 'words', word, known });
    if (at + 1 === words.length) return onDone();
    setAt(at + 1);
    setOpen(false);
  };
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <Button variant="ghost" data-leave-words className="-ml-3" onClick={onLeave}><ChevronLeft />Quay lại</Button>
      <Card className="space-y-5">
        <p className="text-muted-foreground tabular-nums">Từ {at + 1}/{words.length}</p>
        <p lang="en" data-word={word} className="text-3xl font-semibold wrap-break-word">{word}</p>
        {open ? (
          <>
            <div data-meaning className="space-y-2">
              <p><span className="text-muted-foreground">({partOfSpeech})</span> <span className="font-semibold">{meaning}</span></p>
              {sentence && <p lang="en">{sentence}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Button variant="outline" data-unknown onClick={() => mark(false)}>Chưa nhớ</Button>
              <Button variant="outline" data-known onClick={() => mark(true)}>Nhớ</Button>
            </div>
          </>
        ) : <Button className="w-full" data-show-meaning onClick={() => setOpen(true)}>Xem nghĩa</Button>}
      </Card>
    </div>
  );
}
