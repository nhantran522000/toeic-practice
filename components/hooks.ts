import { useEffect, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { loadBank } from '../lib/client.ts';
import { getServerSnapshot, getSnapshot, recordingUrl, subscribe } from '../lib/store.ts';

export const useStore = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
export const useBank = () => useQuery({ queryKey: ['bank'], queryFn: loadBank, staleTime: Infinity });

/** The current time in whole minutes, for texts that depend on the day. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  return now;
}
export function useRecording(id?: string) {
  const { data } = useQuery({ queryKey: ['recording', id], queryFn: () => recordingUrl(id!), enabled: Boolean(id), staleTime: Infinity });
  return data;
}
