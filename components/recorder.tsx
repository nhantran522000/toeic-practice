// One spoken reply with the timing of the real test: listen, prepare, speak. It stops by itself.
import { useEffect, useEffectEvent, useState } from 'react';
import { Check, Mic } from 'lucide-react';
import { clock } from '../lib/client.ts';
import { reply, speech, useExam } from '../lib/exam-state.ts';
import { speakingTimes } from '../lib/parts.ts';
import { play, startRecording } from '../lib/player.ts';
import { saveRecording } from '../lib/store.ts';
import type { Screen } from '../lib/types.ts';
import { Button } from './ui/button.tsx';

type Phase = 'read' | 'listen' | 'prepare' | 'speak' | 'done' | 'failed';
const LABELS = { read: 'Đọc thông tin', listen: 'Nghe câu hỏi', prepare: 'Chuẩn bị', speak: 'Đang ghi âm' };
const SHORTEST = 1000; // ms; anything less is a slip, and the question can be tried again

function countDown(seconds: number, onTick: (left: number) => void, then: () => void, signal: AbortSignal) {
  const until = Date.now() + seconds * 1000;
  const timer = setInterval(() => {
    const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    onTick(left);
    if (!left) { clearInterval(timer); then(); }
  }, 200);
  signal.addEventListener('abort', () => clearInterval(timer));
}

export function Recorder({ screen }: { screen: Screen }) {
  const [question] = screen.questions, times = speakingTimes(question.n), answered = useExam((s) => Boolean(s.answers[question.id]));
  const firstPhase = (): Phase => (answered ? 'done' : times.read ? 'read' : screen.audio ? 'listen' : 'prepare');
  const [phase, setState] = useState<Phase>(firstPhase), secondsOf = (p: Phase) => ({ read: times.read ?? 0, prepare: times.prepare, speak: times.speak, listen: 0, done: 0, failed: 0 })[p];
  const [left, setLeft] = useState(() => secondsOf(phase)), setPhase = (next: Phase) => { setLeft(secondsOf(next)); setState(next); };

  const speak = useEffectEvent(async (signal: AbortSignal) => {
    try {
      const recording = await startRecording(), startedAt = Date.now();
      let ending: Promise<void> | undefined;
      const end = () => (ending ??= (async () => {
        const long = Date.now() - startedAt >= SHORTEST, sound = await recording.stop();
        if (long && sound.size) {
          const id = crypto.randomUUID();
          await saveRecording(id, sound);
          reply(question.id, { recording: id });
        }
        if (speech.finish === end) speech.finish = null;
        if (!signal.aborted) setPhase(long && sound.size ? 'done' : 'prepare');
      })());
      if (signal.aborted) return void recording.stop();
      speech.finish = end;
      signal.addEventListener('abort', () => void end());
      countDown(times.speak, setLeft, () => void end(), signal);
    } catch { if (!signal.aborted) setPhase('failed'); }
  });
  const enter = useEffectEvent((signal: AbortSignal) => {
    if (phase === 'read') countDown(times.read!, setLeft, () => setPhase(screen.audio ? 'listen' : 'prepare'), signal);
    // The question is also on the screen, so a recording that can't be played does not stop the test.
    else if (phase === 'listen') play(screen.audio!, undefined, signal).then(() => setPhase('prepare'), (e: Error) => { if (e.name !== 'AbortError') setPhase('prepare'); });
    else if (phase === 'prepare') countDown(times.prepare, setLeft, () => setPhase('speak'), signal);
    else if (phase === 'speak') void speak(signal);
  });
  useEffect(() => {
    const control = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state only changes later, when a timer or the sound ends
    enter(control.signal);
    return () => control.abort();
  }, [phase]);

  if (phase === 'done') return <p data-phase="done" className="flex items-center gap-2 font-medium text-good"><Check className="size-5" />Đã ghi âm xong câu này.</p>;
  if (phase === 'failed') return (
    <div data-phase="failed" className="space-y-3">
      <p className="text-bad">Không dùng được micro. Cho phép trang này dùng micro trong cài đặt trình duyệt, hoặc bỏ trống câu này và làm tiếp.</p>
      <Button variant="outline" onClick={() => setPhase('prepare')}>Thử lại</Button>
    </div>
  );
  return (
    <div data-phase={phase} className="space-y-4 rounded-lg border p-4 text-center" role="status">
      <p className={phase === 'speak' ? 'flex items-center justify-center gap-2 font-semibold text-bad' : 'font-semibold text-link'}>{phase === 'speak' && <Mic className="size-5" />}{LABELS[phase]}</p>
      {phase !== 'listen' && <p className="text-4xl font-semibold tabular-nums">{clock(left)}</p>}
      {phase === 'prepare' && <Button variant="outline" data-speak onClick={() => setPhase('speak')}>Nói luôn</Button>}
      {phase === 'speak' && <Button variant="outline" data-finish onClick={() => void speech.finish?.()}>Nói xong</Button>}
    </div>
  );
}
