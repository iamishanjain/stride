import * as Location from 'expo-location';
import React from 'react';
import { Activity } from '../tracking/types/tracking.types';
import { setPlaceName } from '../../database/repositories/ActivityRepository';
import { formatPlaceName } from './place';

const GAP_MS = 1500; // reverse geocoding is rate-limited by the OS (about 50 requests a minute on iOS)
const memory = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const queue: (() => Promise<void>)[] = [];
let running = false;

async function drain(): Promise<void> {
  if (running) return;
  running = true;
  while (queue.length) {
    const job = queue.shift()!;
    await job();
    if (queue.length) await new Promise((resolve) => setTimeout(resolve, GAP_MS));
  }
  running = false;
}

/** Resolves "City, Region" for a start point. One request at a time, cached by activity, never throws; "" means unknown. */
export function resolvePlace(id: string, latitude: number, longitude: number): Promise<string> {
  const cached = memory.get(id);
  if (cached != null) return Promise.resolve(cached);
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  const promise = new Promise<string>((resolve) => {
    queue.push(async () => {
      let name = '';
      try {
        const [address] = await Location.reverseGeocodeAsync({ latitude, longitude });
        name = formatPlaceName(address) ?? '';
      } catch {
        name = '';
      }
      memory.set(id, name);
      pending.delete(id);
      void setPlaceName(id, name).catch(() => undefined);
      resolve(name);
    });
    void drain();
  });
  pending.set(id, promise);
  return promise;
}

/** The place for a card: stored value first, otherwise resolved lazily from the first GPS point (never blocks rendering). */
export function usePlaceName(activity: Pick<Activity, 'id' | 'placeName' | 'points'>): string | null {
  const [resolved, setResolved] = React.useState<string | null>(null);
  const start = activity.points[0];
  const known = activity.placeName ?? memory.get(activity.id) ?? resolved;
  React.useEffect(() => {
    if (activity.placeName != null || memory.has(activity.id) || !start) return;
    let active = true;
    void resolvePlace(activity.id, start.latitude, start.longitude).then((name) => { if (active) setResolved(name); });
    return () => { active = false; };
  }, [activity.id, activity.placeName, start]);
  return known ? known : null;
}
