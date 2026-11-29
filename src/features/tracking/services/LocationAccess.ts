import * as Location from 'expo-location';
import Storage from 'expo-sqlite/kv-store';
import { useTrackingStore } from '../state/trackingStore';
import { LocationStatus, deriveLocationStatus } from './MapCamera';

const LAST_LOCATION_KEY = 'last-location';

export type CachedLocation = { latitude: number; longitude: number; timestamp: number };

async function readStatus(): Promise<LocationStatus> {
  const permission = await Location.getForegroundPermissionsAsync();
  const servicesEnabled = permission.granted ? await Location.hasServicesEnabledAsync().catch(() => true) : true;
  return deriveLocationStatus(
    { granted: permission.granted, canAskAgain: permission.canAskAgain, undetermined: permission.status === Location.PermissionStatus.UNDETERMINED },
    servicesEnabled,
  );
}

/** Re-reads the OS permission and location-services state into the store (call on launch and when the app returns to the foreground). */
export async function refreshLocationStatus(): Promise<LocationStatus> {
  try {
    const status = await readStatus();
    useTrackingStore.getState().setLocationStatus(status);
    return status;
  } catch {
    return useTrackingStore.getState().locationStatus;
  }
}

/** Shows the OS permission prompt. Call it from a button, after the explainer. */
export async function requestLocationAccess(): Promise<LocationStatus> {
  try {
    await Location.requestForegroundPermissionsAsync();
  } catch {
    // Fall through: the status read below reports what actually happened.
  }
  return refreshLocationStatus();
}

/** The last fix, stored so a cold start can open near the right place before GPS answers. */
export async function readCachedLocation(): Promise<CachedLocation | null> {
  try {
    // A slow or unavailable store (web, first launch while the database opens) must never delay the first fix.
    const raw = await Promise.race([Storage.getItemAsync(LAST_LOCATION_KEY), new Promise<null>((resolve) => setTimeout(() => resolve(null), 800))]);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedLocation>;
    return typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number' && typeof parsed.timestamp === 'number'
      ? { latitude: parsed.latitude, longitude: parsed.longitude, timestamp: parsed.timestamp }
      : null;
  } catch {
    return null;
  }
}

let lastWrite = 0;
/** Throttled to once every 15 s: this runs from a GPS callback. */
export function cacheLocation(location: CachedLocation): void {
  const now = Date.now();
  if (now - lastWrite < 15_000) return;
  lastWrite = now;
  void Storage.setItemAsync(LAST_LOCATION_KEY, JSON.stringify(location)).catch(() => undefined);
}
