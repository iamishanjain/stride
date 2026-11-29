import { MAP_STYLES, getMapStyle, nativeMapProps } from '../config/mapStyles';
import { TEMPLATES, getTemplate, templateAvailability } from './templates';
import { kmMarkers } from './kmMarkers';
import { clearBackdropCache, getCachedBackdrop, putCachedBackdrop, snapshotKey } from './snapshotCache';
import { rideWithRedLight, straightLine, T0 } from '../../tracking/__fixtures__/tracks';
import { haversineDistanceMeters } from '../../tracking/services/DistanceCalculator';
import { Activity } from '../../tracking/types/tracking.types';

describe('map style registry', () => {
  it('has the seven styles, each with a thumbnail palette and unique id', () => {
    expect(MAP_STYLES.map((s) => s.id)).toEqual(['light', 'dark', 'satellite', 'hybrid', 'terrain', 'minimal', 'accent']);
    expect(new Set(MAP_STYLES.map((s) => s.id)).size).toBe(MAP_STYLES.length);
    MAP_STYLES.forEach((s) => expect(s.preview.from).toMatch(/^#/));
  });

  it('applies custom JSON only to Android standard maps, and maps types per platform', () => {
    expect(nativeMapProps('dark', 'android').customMapStyle).toBeDefined();
    expect(nativeMapProps('dark', 'ios').customMapStyle).toBeUndefined();
    expect(nativeMapProps('satellite', 'android').customMapStyle).toBeUndefined();
    expect(nativeMapProps('terrain', 'android').mapType).toBe('terrain');
    expect(nativeMapProps('terrain', 'ios').mapType).toBe('standard'); // iOS has no terrain
    expect(nativeMapProps('minimal', 'ios').mapType).toBe('mutedStandard');
    expect(nativeMapProps('hybrid', 'ios').mapType).toBe('hybrid');
  });

  it('falls back to light for unknown ids', () => expect(getMapStyle('nope').id).toBe('light'));
});

describe('template registry', () => {
  it('lists every layout with consistent rules', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['map', 'map-card', 'map-elevation', 'map-splits', 'poster', 'route', 'photo', 'stats']);
    for (const t of TEMPLATES) {
      if (t.background === 'map') expect(t.mapRect).not.toBeNull();
      if (t.panel) expect(t.fixedText).toBe('panel');
      if (t.mapRect) expect(t.needsRoute).toBe(true);
    }
  });

  it('keeps maps and panels inside the canvas and panels directly below their map', () => {
    for (const t of TEMPLATES.filter((x) => x.mapRect)) {
      const rect = t.mapRect!(360, 640);
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(360 + 1e-6);
      expect(rect.y + rect.height).toBeLessThanOrEqual(640 + 1e-6);
      if (t.panel) expect(t.panel.top(640)).toBeCloseTo(rect.y + rect.height, 6);
    }
  });

  it('disables route-based layouts without a route and keeps photo and stats', () => {
    const none = templateAvailability(0);
    for (const t of TEMPLATES) expect(none[t.id].available).toBe(!t.needsRoute);
    expect(Object.values(templateAvailability(5)).every((x) => x.available)).toBe(true);
    expect(getTemplate('poster').fixedText).toBe('poster');
  });
});

describe('kmMarkers', () => {
  const run = (meters: number): Pick<Activity, 'points' | 'sportType'> => ({ sportType: 'running', points: straightLine(meters, 4, { intervalSeconds: 1 }) });

  it('places marker n exactly n km along the route with that split\'s pace', () => {
    const markers = kmMarkers(run(3500));
    expect(markers.map((m) => m.km)).toEqual([1, 2, 3]);
    const start = run(10).points[0];
    markers.forEach((m) => expect(haversineDistanceMeters(start, m)).toBeCloseTo(m.km * 1000, 0));
    expect(markers[0].value).toBe('4:10'); // 250 s per km
  });

  it('shows speed for rides and nothing for short activities', () => {
    const ride = rideWithRedLight({ cruiseSeconds: 200 });
    const markers = kmMarkers({ sportType: 'ride', points: ride.points });
    expect(markers.length).toBeGreaterThanOrEqual(1);
    expect(markers[0].value).toMatch(/^\d+\.\d$/);
    expect(kmMarkers(run(800))).toEqual([]);
    expect(kmMarkers({ sportType: 'running', points: [] })).toEqual([]);
  });

  it('thins very long routes to a readable number of markers', () => {
    expect(kmMarkers(run(60_000)).length).toBeLessThanOrEqual(16);
  });

  it('counts only distance travelled inside segments, so a pause does not move a marker', () => {
    const a = straightLine(600, 4, { intervalSeconds: 1 }).map((p) => ({ ...p, segmentNumber: 1 }));
    const b = straightLine(600, 4, { intervalSeconds: 1, startTime: T0 + 3_600_000, startEastMeters: 5000 }).map((p) => ({ ...p, segmentNumber: 2 }));
    // 600 m before the pause plus 400 m after it: the kilometre ends 400 m into the second segment, not 1 km from the start.
    const [marker] = kmMarkers({ sportType: 'running', points: [...a, ...b] });
    expect(marker.km).toBe(1);
    expect(haversineDistanceMeters(b[0], marker)).toBeCloseTo(400, 0);
  });
});

describe('snapshot cache', () => {
  beforeEach(() => clearBackdropCache());
  const base = { activityId: 'a', styleId: 'dark', width: 360, height: 640 };

  it('builds stable keys: same inputs match, any difference does not', () => {
    expect(snapshotKey(base)).toBe(snapshotKey({ ...base }));
    expect(snapshotKey(base)).not.toBe(snapshotKey({ ...base, styleId: 'light' }));
    expect(snapshotKey(base)).not.toBe(snapshotKey({ ...base, height: 450 }));
    expect(snapshotKey(base)).not.toBe(snapshotKey({ ...base, activityId: 'b' }));
    const region = { latitude: 26.9, longitude: 75.8, latitudeDelta: 0.01, longitudeDelta: 0.01 };
    expect(snapshotKey({ ...base, region })).not.toBe(snapshotKey(base));
    expect(snapshotKey({ ...base, region })).toBe(snapshotKey({ ...base, region: { ...region, latitude: 26.90001 } })); // tiny drift still hits
  });

  it('is a bounded LRU that keeps recently used entries', () => {
    const entry = { imageUri: 'file://x', fractions: {} };
    putCachedBackdrop('first', entry);
    for (let i = 0; i < 23; i += 1) putCachedBackdrop(`k${i}`, entry);
    expect(getCachedBackdrop('first')).not.toBeNull(); // touched: now most recent
    for (let i = 0; i < 10; i += 1) putCachedBackdrop(`n${i}`, entry);
    expect(getCachedBackdrop('first')).not.toBeNull();
    expect(getCachedBackdrop('k0')).toBeNull(); // evicted
  });
});
