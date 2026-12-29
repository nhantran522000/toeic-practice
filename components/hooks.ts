import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { createStopwatch } from '../lib/client.ts';
import { getServerSnapshot, getSnapshot, subscribe } from '../lib/store.ts';

export const useStore = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

/** Keyboard shortcuts for the current screen. Letters arrive in lower case. */
export function useKeys(handler: (key: string) => void) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (document.querySelector('dialog[open]')) return; // the drawer is in front
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key === 'Enter' && document.activeElement?.closest('button, summary')) return; // the browser already clicks it
    handler(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);
}

/** Scroll to the top on mount and whenever `key` changes. */
export function useScrollTop(key?: unknown) {
  useEffect(() => { scrollTo(0, 0); }, [key]); // braces matter: newer browsers return a promise here
}

export function useStopwatch() {
  const [timer] = useState(createStopwatch);
  useEffect(() => timer.run(), [timer]);
  return timer;
}
