// Before a test with sound or speaking: try the speakers and the microphone. The tap here also allows sound on phones.
import { useState } from 'react';
import { Mic, Play } from 'lucide-react';
import { canRecord, play, player, startRecording, testSound } from '../lib/player.ts';
import { Button } from './ui/button.tsx';
import { Card, CardTitle } from './ui/card.tsx';

const TRY_MS = 3000;
export function Checks({ microphone, onStart, onLeave }: { microphone: boolean; onStart: () => void; onLeave: () => void }) {
  const [volume, setVolume] = useState(() => player().volume), [mic, setMic] = useState<'idle' | 'recording' | 'playing' | 'good' | 'failed'>('idle');
  const tryMicrophone = async () => {
    try {
      if (!canRecord()) throw new Error('unsupported');
      setMic('recording');
      const recording = await startRecording();
      await new Promise((resolve) => setTimeout(resolve, TRY_MS));
      const url = URL.createObjectURL(await recording.stop());
      setMic('playing');
      await play(url);
      setMic('good');
    } catch { setMic('failed'); }
  };
  const busy = mic === 'recording' || mic === 'playing';
  return (
    <main className="mx-auto w-full max-w-xl space-y-4 p-4 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-12">
      <Card className="space-y-3">
        <CardTitle>Kiểm tra âm thanh</CardTitle>
        <p>Bấm nút nghe thử rồi chỉnh âm lượng cho vừa.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" data-try-sound disabled={busy} onClick={() => void play(testSound()).catch(() => {})}><Play />Nghe thử</Button>
          <input type="range" min="0" max="1" step="0.05" value={volume} aria-label="Âm lượng" className="h-11 min-w-32 flex-1 accent-primary" onChange={(e) => { player().volume = Number(e.target.value); setVolume(Number(e.target.value)); }} />
        </div>
      </Card>
      {microphone && (
        <Card className="space-y-3">
          <CardTitle>Kiểm tra micro</CardTitle>
          <p>Bấm nút, nói vài từ trong 3 giây, app sẽ phát lại cho bạn nghe.</p>
          <Button variant="outline" data-try-microphone disabled={busy} onClick={() => void tryMicrophone()}><Mic />{mic === 'recording' ? 'Đang ghi âm' : mic === 'playing' ? 'Đang phát lại' : 'Thử micro'}</Button>
          {mic === 'good' && <p>Nghe thấy giọng mình là được. Chưa nghe rõ thì thử lại.</p>}
          {mic === 'failed' && <p data-microphone-failed className="text-bad">Không dùng được micro. Vào cài đặt trình duyệt, cho phép trang này dùng micro. Bạn vẫn vào thi được, nhưng câu nói sẽ bị trống.</p>}
        </Card>
      )}
      <div className="flex justify-between gap-3">
        <Button variant="ghost" onClick={onLeave}>Để sau</Button>
        <Button data-begin disabled={busy} onClick={() => { void play(testSound()).catch(() => {}); player().pause(); onStart(); }}>Bắt đầu</Button>
      </div>
    </main>
  );
}
