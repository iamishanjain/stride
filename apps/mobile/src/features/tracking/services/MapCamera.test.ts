import { ACTIVITY_TYPES } from '../config/activityTypes';
import {
  LAST_KNOWN_MAX_AGE_MS,
  accuracyRadius,
  deriveLocationStatus,
  isUsableLastKnown,
  markerRotation,
  nextFollowState,
  shouldMoveCamera,
  zoomDeltaForSpeed,
} from './MapCamera';

const NOW = 1_800_000_000_000;
const fix = (over: Partial<{ timestamp: number; accuracy: number | null; latitude: number }> = {}) => ({ latitude: 26.9, longitude: 75.8, timestamp: NOW - 10_000, accuracy: 20, ...over });

describe('isUsableLastKnown', () => {
  it('accepts a recent, accurate fix', () => expect(isUsableLastKnown(fix(), NOW)).toBe(true));
  it('rejects stale, inaccurate, missing and invalid fixes', () => {
    expect(isUsableLastKnown(fix({ timestamp: NOW - LAST_KNOWN_MAX_AGE_MS - 1 }), NOW)).toBe(false);
    expect(isUsableLastKnown(fix({ accuracy: 900 }), NOW)).toBe(false);
    expect(isUsableLastKnown(null, NOW)).toBe(false);
    expect(isUsableLastKnown(fix({ latitude: NaN }), NOW)).toBe(false);
    expect(isUsableLastKnown(fix({ timestamp: NOW + 10 * 60_000 }), NOW)).toBe(false); // clock in the future
  });
  it('accepts a fix with unknown accuracy', () => expect(isUsableLastKnown(fix({ accuracy: null }), NOW)).toBe(true));
});

describe('zoomDeltaForSpeed', () => {
  const ride = ACTIVITY_TYPES.ride.mapZoom;
  it('is tight when slow and wide when fast, interpolating between', () => {
    expect(zoomDeltaForSpeed(0, ride)).toBe(ride.slowDelta);
    expect(zoomDeltaForSpeed(40, ride)).toBe(ride.fastDelta);
    const mid = zoomDeltaForSpeed(14, ride);
    expect(mid).toBeGreaterThan(ride.slowDelta);
    expect(mid).toBeLessThan(ride.fastDelta);
  });
  it('is monotonic and safe for unknown speeds', () => {
    let last = 0;
    for (let v = 0; v <= 40; v += 2) { const d = zoomDeltaForSpeed(v, ride); expect(d).toBeGreaterThanOrEqual(last); last = d; }
    expect(zoomDeltaForSpeed(null, ride)).toBe(ride.slowDelta);
    expect(zoomDeltaForSpeed(NaN, ride)).toBe(ride.slowDelta);
  });
  it('runs keep a constant street-level zoom', () => {
    const run = ACTIVITY_TYPES.running.mapZoom;
    expect(zoomDeltaForSpeed(1, run)).toBe(zoomDeltaForSpeed(9, run));
  });
});

describe('follow state machine', () => {
  it('starts following on the first fix', () => expect(nextFollowState('locating', 'fix')).toBe('following'));
  it('touching the map frees it, and fixes do not take control back', () => {
    expect(nextFollowState('following', 'user-moved')).toBe('free');
    expect(nextFollowState('free', 'fix')).toBe('free');
    expect(nextFollowState('locating', 'user-moved')).toBe('free');
  });
  it('recenter always follows again', () => {
    for (const s of ['locating', 'following', 'free'] as const) expect(nextFollowState(s, 'recenter')).toBe('following');
  });
});

describe('camera and marker helpers', () => {
  it('ignores sub-2 m jitter but follows real movement or a zoom change', () => {
    const a = { latitude: 26.9, longitude: 75.8, delta: 0.004 };
    expect(shouldMoveCamera(null, a)).toBe(true);
    expect(shouldMoveCamera(a, { ...a, latitude: a.latitude + 0.0000045 })).toBe(false); // about 0.5 m
    expect(shouldMoveCamera(a, { ...a, latitude: a.latitude + 0.0001 })).toBe(true); // about 11 m
    expect(shouldMoveCamera(a, { ...a, delta: 0.02 })).toBe(true);
  });
  it('shows a heading only when moving with a valid direction', () => {
    expect(markerRotation(90, 5)).toBe(90);
    expect(markerRotation(90, 0.2)).toBeNull();
    expect(markerRotation(-1, 5)).toBeNull();
    expect(markerRotation(null, 5)).toBeNull();
    expect(markerRotation(400, 5)).toBeNull();
  });
  it('clamps the accuracy circle', () => {
    expect(accuracyRadius(1)).toBe(5);
    expect(accuracyRadius(40)).toBe(40);
    expect(accuracyRadius(5000)).toBe(250);
    expect(accuracyRadius(null)).toBe(5);
  });
});

describe('deriveLocationStatus', () => {
  const p = (granted: boolean, canAskAgain: boolean, undetermined = false) => ({ granted, canAskAgain, undetermined });
  it('maps every state the UI has to explain', () => {
    expect(deriveLocationStatus(p(true, true), true)).toBe('granted');
    expect(deriveLocationStatus(p(true, true), false)).toBe('services-off');
    expect(deriveLocationStatus(p(false, true, true), true)).toBe('undetermined');
    expect(deriveLocationStatus(p(false, true), true)).toBe('denied');
    expect(deriveLocationStatus(p(false, false), true)).toBe('blocked');
  });
});
