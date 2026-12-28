import { applyUpdate, showHome } from './home.mjs';
import * as store from './store.mjs';
import { keepScroll, ui } from './ui.mjs';

const CHECK_EVERY = 60000;

addEventListener('keydown', (e) => {
  if (!ui.onKey || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.key === 'Enter' && document.activeElement?.closest?.('button')) return; // the browser already clicks it
  ui.onKey(e.key.length === 1 ? e.key.toLowerCase() : e.key);
});

await store.openStore();
ui.index = await (await fetch('/tests/index.json')).json();
store.onSync(() => { if (ui.screen === 'home') keepScroll(showHome); });
showHome();
store.sync();

let registration;
const whenVisible = () => {
  if (document.hidden) return;
  store.scheduleSync(0);
  registration?.update().catch(() => {});
};
addEventListener('online', () => store.scheduleSync(0));
document.addEventListener('visibilitychange', whenVisible);
setInterval(whenVisible, CHECK_EVERY);

if ('serviceWorker' in navigator) {
  const worker = navigator.serviceWorker;
  let installed = Boolean(worker.controller);
  worker.addEventListener('controllerchange', () => {
    if (installed) applyUpdate();
    installed = true; // the first controller is the initial install, not an update
  });
  registration = await worker.register('/sw.js');
  await worker.ready;
  if (!worker.controller) await new Promise((resolve) => worker.addEventListener('controllerchange', resolve, { once: true }));
  // Fetch everything once through the worker so the whole question bank works offline.
  for (const url of ['/tests/index.json', ...ui.index.map((t) => `/tests/${t.id}.json`)]) await fetch(url).then((r) => r.arrayBuffer()).catch(() => {});
  document.documentElement.dataset.offlineReady = '';
}
