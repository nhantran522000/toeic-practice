import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { loadBank, sourcesOf, type Bank } from '../lib/client.ts';
import { currentFocus, dayOf, mistakes, nextRound } from '../lib/progress.ts';
import { splitId } from '../lib/screens.ts';
import { getServerSnapshot, getSnapshot, recordingUrl, subscribe } from '../lib/store.ts';
import { nextWords, unspoiled, vocabularyMisses, wordsToLearn } from '../lib/words.ts';

export const useStore = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
export const useBank = () => useQuery({ queryKey: ['bank'], queryFn: loadBank, staleTime: Infinity });

/** The current time in whole minutes, for texts that depend on the day. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  return now;
}
/** The next practice round: words, then questions. When the words' tests cannot be loaded there are no words, and the questions can still be practised. */
export function useRound(bank: Bank) {
  const { events } = useStore(), today = dayOf(useNow()), focus = useMemo(() => currentFocus(events), [events]), parts = focus.LR;
  const missed = useMemo(() => vocabularyMisses(events, parts).map((m) => m.question), [events, parts]), tests = [...new Set(missed.map((q) => splitId(q)[0]))].sort();
  const { data, isPending } = useQuery({ queryKey: ['words', ...tests], queryFn: () => sourcesOf(bank, missed), staleTime: Infinity, placeholderData: keepPreviousData });
  const round = useMemo(() => {
    const words = data ? nextWords(wordsToLearn(events, data, parts), today) : [], open = mistakes(events, today);
    return { words, questions: nextRound(data ? unspoiled(open, words, events, data, today) : open, [...focus.LR, ...focus.SW]) };
  }, [events, data, parts, focus, today]);
  return { ...round, loading: isPending };
}
export function useRecording(id?: string) {
  const { data } = useQuery({ queryKey: ['recording', id], queryFn: () => recordingUrl(id!), enabled: Boolean(id), staleTime: Infinity });
  return data;
}
