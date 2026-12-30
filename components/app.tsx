'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BookOpen, ChartColumn, Settings as Gear } from 'lucide-react';
import { savedAccount, type Account } from '../lib/auth-client.ts';
import { bankFiles, type Bank } from '../lib/client.ts';
import { openStore, scheduleSync, sync } from '../lib/store.ts';
import { Dashboard } from './dashboard.tsx';
import { Exam } from './exam.tsx';
import { useBank, useStore } from './hooks.ts';
import { Login } from './login.tsx';
import { PracticeHome } from './practice-home.tsx';
import { Results } from './results.tsx';
import { Settings } from './settings.tsx';
import { Button } from './ui/button.tsx';

// Requests are always tried: without a connection the service worker answers from its cache.
const queries = new QueryClient({ defaultOptions: { queries: { networkMode: 'always', retry: false, refetchOnWindowFocus: false } } });
type Page = 'dashboard' | 'practice' | 'settings';
type Screen = { name: Page } | { name: 'exam' } | { name: 'results'; attempt: string; from: Page };
const MENU = [['dashboard', 'Dashboard', ChartColumn], ['practice', 'Luyện đề', BookOpen], ['settings', 'Cài đặt', Gear]] as const;
const CHECK_EVERY = 60000;

export function App() {
  const [account, setAccount] = useState<Account | null>(), [opened, setOpened] = useState(false);
  useEffect(() => {
    let active = true;
    const saved = savedAccount();
    const ready = saved ? openStore(saved.id, saved.role === 'admin') : Promise.resolve();
    void ready.then(() => { if (active) { setAccount(saved); setOpened(true); } });
    return () => { active = false; };
  }, []);
  if (!opened) return <p className="p-6 text-muted-foreground">Đang tải…</p>;
  return <QueryClientProvider client={queries}>{account ? <Home account={account} /> : <Login />}</QueryClientProvider>;
}

function Home({ account }: { account: Account }) {
  const bank = useBank(), { signedOut } = useStore(), [screen, setScreen] = useState<Screen>({ name: 'dashboard' }), updateReady = useRef(false);
  const idle = screen.name !== 'exam' && screen.name !== 'results';
  /** A new version is installed: reload now if nothing is open, otherwise on the way back. */
  const onUpdate = useEffectEvent(() => { updateReady.current = true; if (idle) location.reload(); });
  const show = (name: Page) => { scrollTo(0, 0); if (updateReady.current) location.reload(); else setScreen({ name }); };
  const showResults = (attempt: string, from: Page) => { scrollTo(0, 0); setScreen({ name: 'results', attempt, from }); };

  const loaded = bank.data;
  useEffect(() => {
    if (!loaded || process.env.NODE_ENV !== 'production') return;
    let registration: ServiceWorkerRegistration | undefined;
    void installWorker(loaded, () => onUpdate()).then((r) => { registration = r; }, () => {});
    const look = () => { if (!document.hidden) registration?.update().catch(() => {}); }, timer = setInterval(look, CHECK_EVERY);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [loaded]);
  useEffect(() => {
    void sync();
    const refresh = () => { if (!document.hidden) scheduleSync(0); }, timer = setInterval(refresh, CHECK_EVERY);
    addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);

  if (screen.name === 'exam') return <Exam onLeave={() => show('practice')} onResults={(attempt) => showResults(attempt, 'practice')} />;
  if (signedOut) return <Login expired />;
  if (screen.name === 'results' && loaded) return <Results key={screen.attempt} bank={loaded} attempt={screen.attempt} onHome={() => show(screen.from)} />;
  const page = idle ? screen.name as Page : 'dashboard';
  return (
    <div className="lg:flex">
      <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t bg-background pb-[env(safe-area-inset-bottom)] lg:sticky lg:inset-auto lg:top-0 lg:flex lg:h-dvh lg:w-56 lg:shrink-0 lg:flex-col lg:gap-1 lg:border-t-0 lg:border-r lg:bg-muted lg:p-3">
        {MENU.map(([name, label, Icon]) => (
          <button key={name} type="button" data-page={name} aria-current={page === name ? 'page' : undefined} onClick={() => show(name)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:font-semibold aria-[current=page]:text-link lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3 lg:text-base lg:hover:bg-accent lg:aria-[current=page]:bg-accent">
            <Icon className="size-5" />{label}
          </button>
        ))}
      </nav>
      <main className="mx-auto w-full max-w-5xl min-w-0 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 lg:p-8">
        <h1 className="mb-4 text-2xl font-semibold">{MENU.find(([name]) => name === page)![1]}</h1>
        <SyncNote />
        {page === 'settings' ? <Settings account={account} /> : loaded ? (
          page === 'dashboard' ? <Dashboard bank={loaded} onResults={(attempt) => showResults(attempt, 'dashboard')} /> : <PracticeHome bank={loaded} onStart={() => setScreen({ name: 'exam' })} />
        ) : bank.isError ? <div className="space-y-3"><p>Không tải được kho đề. Kiểm tra mạng hoặc Tailscale rồi thử lại.</p><Button onClick={() => void bank.refetch()}>Thử lại</Button></div> : <p className="text-muted-foreground">Đang tải…</p>}
        {page === 'settings' && <p className="mt-6 text-center text-sm text-muted-foreground">Bản {process.env.NEXT_PUBLIC_BUILT_AT}</p>}
      </main>
    </div>
  );
}
/** Says so when work is still only on this device. */
function SyncNote() {
  const { pending, online } = useStore();
  return online === false && pending > 0 ? <p data-unsent className="mb-4 rounded-md bg-accent p-3">Chưa gửi được {pending} mục lên máy chủ. Bài vẫn nằm trên máy này và sẽ tự gửi khi có mạng.</p> : null;
}

async function installWorker(bank: Bank, onUpdate: () => void) {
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
    // Fetch everything once through the worker so every reading test works offline.
    for (const file of bankFiles(bank)) await fetch(`/tests/${file}.json`).then((r) => r.arrayBuffer()).catch(() => {});
    document.documentElement.dataset.offlineReady = '';
  });
  return registration;
}
