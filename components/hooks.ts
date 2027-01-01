import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { loadBank, sourcesOf, type Bank } from '../lib/client.ts';
import { currentFocus, dayOf } from '../lib/progress.ts';
import { splitId } from '../lib/screens.ts';
import { getServerSnapshot, getSnapshot, recordingUrl, subscribe } from '../lib/store.ts';
import { nextWords, vocabularyMisses, wordsToLearn } from '../lib/words.ts';

export const useStore = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
export const useBank = () => useQuery({ queryKey: ['bank'], queryFn: loadBank, staleTime: Infinity });

/** The current time in whole minutes, for texts that depend on the day. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  return now;
}
/** The words of the next practice round. When their tests cannot be loaded there are none, and the questions can still be practised. */
export function useWords(bank: Bank) {
  const { events } = useStore(), today = dayOf(useNow()), parts = useMemo(() => currentFocus(events).LR, [events]);
  const questions = useMemo(() => vocabularyMisses(events, parts).map((m) => m.question), [events, parts]), tests = [...new Set(questions.map((q) => splitId(q)[0]))].sort();
  const { data, isPending } = useQuery({ queryKey: ['words', ...tests], queryFn: () => sourcesOf(bank, questions), staleTime: Infinity, placeholderData: keepPreviousData });
  const words = useMemo(() => (data ? nextWords(wordsToLearn(events, data, parts), today) : []), [events, data, parts, today]);
  return { words, loading: isPending };
}
export function useRecording(id?: string) {
  const { data } = useQuery({ queryKey: ['recording', id], queryFn: () => recordingUrl(id!), enabled: Boolean(id), staleTime: Infinity });
  return data;
}
