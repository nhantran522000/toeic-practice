// One audio element for the whole app: phones only allow sound from an element that was first started by a tap.
let element: HTMLAudioElement | undefined;
export const player = () => (element ??= new Audio());

/** Plays from the start. Resolves when it has ended, rejects when it can't be played. */
export function play(src: string, onStart?: () => void, signal?: AbortSignal): Promise<void> {
  const audio = player();
  return new Promise((resolve, reject) => {
    const off = new AbortController(), { signal: listening } = off, finish = (then: () => void) => { off.abort(); then(); };
    audio.addEventListener('ended', () => finish(resolve), { signal: listening });
    audio.addEventListener('error', () => finish(() => reject(new Error('sound'))), { signal: listening });
    signal?.addEventListener('abort', () => { audio.pause(); finish(() => reject(new DOMException('stopped', 'AbortError'))); }, { signal: listening });
    audio.src = src;
    audio.play().then(onStart, (error) => finish(() => reject(error)));
  });
}

let sample: string | undefined;
/** Three soft notes, made here so that no file is needed. */
export function testSound() {
  if (sample) return sample;
  const rate = 16000, notes = [523, 659, 784], length = rate * 0.45, view = new DataView(new ArrayBuffer(44 + notes.length * length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, view.byteLength - 8, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, view.byteLength - 44, true);
  notes.forEach((hertz, n) => { for (let i = 0; i < length; i++) view.setInt16(44 + (n * length + i) * 2, 12000 * Math.sin((2 * Math.PI * hertz * i) / rate) * Math.exp((-3 * i) / length), true); });
  return (sample = URL.createObjectURL(new Blob([view], { type: 'audio/wav' })));
}

// MP4 first: it plays on every device, WebM does not.
const TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
export const canRecord = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices);
/** Starts recording; `stop` gives the sound and frees the microphone. */
export async function startRecording(): Promise<{ stop: () => Promise<Blob> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream, { mimeType: TYPES.find((t) => MediaRecorder.isTypeSupported(t)), audioBitsPerSecond: 64000 }), chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<Blob>((resolve) => { recorder.onstop = () => { stream.getTracks().forEach((t) => t.stop()); resolve(new Blob(chunks, { type: recorder.mimeType })); }; });
  recorder.start(1000);
  return { stop: () => { if (recorder.state !== 'inactive') recorder.stop(); return stopped; } };
}
