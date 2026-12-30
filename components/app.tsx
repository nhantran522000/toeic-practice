'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { loadListening } from '../lib/client.ts';
import { firstAnswers, nextRound, roundFor, type Round } from '../lib/listening.ts';
import type { DailyPlan } from '../lib/rules.ts';
import { allEvents, openStore, scheduleSync, sync } from '../lib/store.ts';
import type { ListenTest, TestEntry } from '../lib/types.ts';
import { Exam } from './exam.tsx';
import { FindEvidence } from './find.tsx';
import { LoadError, Loading, WithTest } from './frame.tsx';
import { Games, type Game } from './games.tsx';
import { WordLookup } from './lookup.tsx';
import { Listen } from './listen.tsx';
import { TalkScreen } from './talk.tsx';
import { Home, type Run } from './home.tsx';
import { Results } from './results.tsx';
import { RetrySession, SimilarSession } from './review.tsx';
import { StepsTest } from './steps.tsx';
import { WarmUp } from './warm-up.tsx';

type Screen =
  | { name: 'home' }
  | { name: 'run'; run: Run }
  | { name: 'similar'; rounds: DailyPlan['rounds'] }
  | { name: 'find' }
  | { name: 'words' }
  | { name: 'listen'; id: string; round: Round }
  | { name: 'game'; game: Game }
  | { name: 'retry'; questions: string[] }
  | { name: 'results'; attempt: string };

const CHECK_EVERY = 60000;

export function App() {
  const [index, setIndex] = useState<TestEntry[] | 'error'>(), [listening, setListening] = useState<ListenTest[]>([]), [screen, setScreen] = useState<Screen>({ name: 'home' });
  const updateReady = useRef(false);

  /** A new version is installed: reload now if idle, otherwise on the next visit to the home screen. */
  const onUpdate = useEffectEvent(() => {
    updateReady.current = true;
    if (screen.name === 'home') location.reload();
  });
  const goHome = () => { if (updateReady.current) location.reload(); else setScreen({ name: 'home' }); };
  const listen = (round: Round) => setScreen({ name: 'listen', id: crypto.randomUUID(), round });
  const showResults = (attempt: string) => setScreen({ name: 'results', attempt });

  useEffect(() => {
    let registration: ServiceWorkerRegistration | undefined, active = true;
    const refresh = () => {
      if (document.hidden) return;
      scheduleSync(0);
      registration?.update().catch(() => {});
    };
    async function start() {
      await openStore();
      const tests: TestEntry[] = await (await fetch('/tests/index.json')).json();
      const recordings = await loadListening();
      if (!active) return;
      setListening(recordings);
      setIndex(tests);
      void sync();
      if (process.env.NODE_ENV === 'production') registration = await installWorker(tests, () => onUpdate());
    }
    start().catch(() => { if (active) setIndex((current) => current ?? 'error'); });
    addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, CHECK_EVERY);
    return () => { active = false; clearInterval(timer); removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);

  if (!index) return <Loading />;
  if (index === 'error') return <LoadError onHome={() => location.reload()} />;
  // A mock exam has no dictionary, and word cards and pairs must not give the meaning away.
  const lookup = screen.name !== 'home' && screen.name !== 'words' && !(screen.name === 'game' && screen.game === 'match') && !(screen.name === 'run' && !screen.run.style);
  return <>{content(index)}{lookup && <WordLookup />}</>;

  function content(index: TestEntry[]) { switch (screen.name) {
    case 'home': return <Home index={index} listening={listening} onListen={listen} onRun={(run) => setScreen({ name: 'run', run })} onPractise={(rounds) => setScreen({ name: 'similar', rounds })} onFind={() => setScreen({ name: 'find' })} onWords={() => setScreen({ name: 'words' })} onGame={(game) => setScreen({ name: 'game', game })} onResults={showResults} />;
    case 'similar': return <SimilarSession index={index} rounds={screen.rounds} onHome={goHome} />;
    case 'find': return <FindEvidence index={index} onHome={goHome} />;
    case 'game': return <Games game={screen.game} index={index} onHome={goHome} />;
    case 'listen': {
      const { round } = screen;
      if ('talk' in round) return <TalkScreen key={screen.id} round={round} onHome={goHome} onNext={() => listen(roundFor(round.test, round.part, firstAnswers(allEvents())))} />;
      return <Listen key={screen.id} round={round} onHome={goHome} onListen={listen} next={() => nextRound(listening, allEvents())} />;
    }
    case 'words': return <WarmUp onHome={goHome} />;
    case 'retry': return <RetrySession questions={screen.questions} onHome={goHome} />;
    case 'results': return <Results attempt={screen.attempt} onHome={goHome} onRetry={(questions) => setScreen({ name: 'retry', questions })} />;
    case 'run': {
      const { run } = screen, Mode = run.style ? StepsTest : Exam;
      return <WithTest id={run.test} onHome={goHome}>{(test) => <Mode run={run} test={test} onHome={goHome} onResults={showResults} />}</WithTest>;
    }
  } }
}

async function installWorker(tests: TestEntry[], onUpdate: () => void) {
  if (!('serviceWorker' in navigator)) return;
  const worker = navigator.serviceWorker;
  let installed = Boolean(worker.controller);
  worker.addEventListener('controllerchange', () => {
    if (installed) onUpdate();
    installed = true; // the first controller is the initial install, not an update
  });
  const registration = await worker.register('/sw.js');
  void worker.ready.then(async () => {
    if (!worker.controller) await new Promise((resolve) => worker.addEventListener('controllerchange', resolve, { once: true }));
    // Fetch everything once through the worker so the whole question bank works offline.
    for (const file of ['index', 'words', 'listening', ...tests.map((t) => t.id)]) await fetch(`/tests/${file}.json`).then((r) => r.arrayBuffer()).catch(() => {});
    document.documentElement.dataset.offlineReady = '';
  });
  return registration;
}
