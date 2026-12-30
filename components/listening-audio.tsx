// Plays a recording by itself, once, like in the test: no pause, no going back.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { markHeard, markPlaying, playsOnce, useExam } from '../lib/exam-state.ts';
import { play, player } from '../lib/player.ts';
import type { Screen } from '../lib/types.ts';
import { Button } from './ui/button.tsx';

export function ListeningAudio({ screen }: { screen: Screen }) {
  const heard = useExam((s) => s.heard.includes(screen.key)), [state, setState] = useState<'loading' | 'playing' | 'blocked' | 'failed'>('loading');
  const [progress, setProgress] = useState(0), stop = useRef<AbortController>(null), { key, audio } = screen, once = playsOnce(screen);

  const start = useCallback(() => {
    stop.current?.abort();
    const control = (stop.current = new AbortController());
    play(audio!, () => { setState('playing'); if (once) markPlaying(key); }, control.signal)
      .then(() => markHeard(key), (error: Error) => { if (error.name !== 'AbortError') setState(error.name === 'NotAllowedError' ? 'blocked' : 'failed'); });
  }, [audio, key, once]);
  useEffect(() => {
    if (useExam.getState().heard.includes(key)) return;
    start();
    const timer = setInterval(() => { const { currentTime, duration } = player(); setProgress(duration ? currentTime / duration : 0); }, 250);
    return () => { clearInterval(timer); stop.current?.abort(); };
  }, [key, start]);

  if (heard) return <p data-sound="done" className="flex items-center gap-2 text-muted-foreground"><Volume2 className="size-5" />Đã phát xong. Mỗi bài chỉ nghe một lần.</p>;
  if (state === 'blocked') return <Button data-sound="blocked" onClick={start}><Volume2 />Bấm để nghe</Button>;
  if (state === 'failed') return <div data-sound="failed" className="space-y-2"><p className="text-bad">Không tải được âm thanh. Kiểm tra mạng rồi thử lại.</p><Button variant="outline" onClick={start}>Thử lại</Button></div>;
  return (
    <div data-sound={state} className="flex items-center gap-3" role="status" aria-label="Đang phát âm thanh">
      <Volume2 className="size-5 shrink-0 text-link" />
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-border"><div className="h-full bg-primary transition-[width] duration-250 ease-linear" style={{ width: `${progress * 100}%` }} /></div>
    </div>
  );
}
