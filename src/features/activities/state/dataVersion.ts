import { create } from 'zustand';
import { useTrackingStore } from '../../tracking/state/trackingStore';

/** Bumped whenever stored activities change outside of recording (delete, undo), so every list and total reloads. */
export const useDataVersion = create<{ version: number; bump: () => void }>((set) => ({ version: 0, bump: () => set((s) => ({ version: s.version + 1 })) }));

/** One key that changes when a run has just been saved or the data was edited. */
export function useRefreshKey(): string {
  const finished = useTrackingStore((state) => (state.status === 'finished' ? `finished:${state.activityId}` : 'idle'));
  const version = useDataVersion((state) => state.version);
  return `${finished}:${version}`;
}
