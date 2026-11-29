export type CachedBackdrop = {
  imageUri: string;
  /** Route points as fractions of the snapshot, keyed `lat,lon`, so a cache hit can rebuild its projector. */
  fractions: Record<string, [number, number]>;
};

export type SnapshotKeyInput = {
  activityId: string;
  styleId: string;
  width: number;
  height: number;
  /** A user-chosen map frame. Omit for "fit the route". */
  region?: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number } | null;
};

const round = (value: number, digits: number) => value.toFixed(digits);

/** Same activity, style, size and frame means the same picture. Region numbers are rounded so tiny drift still hits. */
export function snapshotKey({ activityId, styleId, width, height, region }: SnapshotKeyInput): string {
  const frame = region ? `${round(region.latitude, 4)},${round(region.longitude, 4)},${round(region.latitudeDelta, 4)},${round(region.longitudeDelta, 4)}` : 'fit';
  return `${activityId}|${styleId}|${Math.round(width)}x${Math.round(height)}|${frame}`;
}

const MAX_ENTRIES = 24;
const cache = new Map<string, CachedBackdrop>();

/** In-memory LRU: snapshots are large files, so only the most recent ones are kept. */
export function getCachedBackdrop(key: string): CachedBackdrop | null {
  const hit = cache.get(key);
  if (!hit) return null;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

export function putCachedBackdrop(key: string, value: CachedBackdrop): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
}

export function clearBackdropCache(): void {
  cache.clear();
}
