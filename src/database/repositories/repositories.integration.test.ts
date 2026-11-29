import { createTestDatabase } from '../__testing__/nodeSqliteAdapter';
import { migrations } from '../migrations';
import { runMigrations } from '../migrations/runner';
import { migration001 } from '../migrations/migration_001';
import { migration002 } from '../migrations/migration_002';
import { migration003 } from '../migrations/migration_003';
import { migration004 } from '../migrations/migration_004';
import { migration005 } from '../migrations/migration_005';
import {
  appendGPSPoint,
  createActivity,
  deleteActivity,
  getActivitiesForLocalDates,
  getActivityById,
  getActivityHistoryGroupedByDate,
  getActivityTotals,
  getActivityTotalsByType,
  addComment,
  backfillDerivedData,
  deleteComment,
  getAchievementsByActivity,
  getComments,
  getPersonalBests,
  parseRoutePreview,
  setActivityLiked,
  setPlaceName,
  getRecentActivities,
  getRecoverableActivities,
  recoverInterruptedActivities,
  saveActivity,
} from './ActivityRepository';
import { buildFilterSql, escapeLike, listActivityMonths, queryActivities } from './ActivityQuery';
import { NO_FILTERS } from '../../features/activities/types/feedQuery';
import { getRouteByActivityId, insertPoint } from './GPSPointRepository';
import { getTotalPausedDuration, pauseActivity, resumeActivity } from './PauseRepository';
import { verifyActivityIntegrity } from '../../features/tracking/services/ActivityAnalytics';
import { computeRouteDistance } from '../../features/tracking/services/DistanceCalculator';
import { replayTrack } from '../../features/tracking/services/GPSProcessor';
import { RIDE_GPS_FILTER } from '../../features/tracking/config/activityTypes';
import { Activity } from '../../features/tracking/types/tracking.types';
import { T0, rideWithRedLight, straightLine } from '../../features/tracking/__fixtures__/tracks';

let mockDb: ReturnType<typeof createTestDatabase>;
jest.mock('../database', () => ({ getDatabase: async () => mockDb }));

const count = async (table: string, activityId: string) =>
  (await mockDb.getFirstAsync<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table} WHERE activity_id = ?`, activityId))!.c;

async function recordRun(id: string, startedAt: number, meters: number, options: { save?: boolean } = {}): Promise<Activity> {
  const fixes = straightLine(meters, 3, { startTime: startedAt });
  const { points, distanceMeters } = replayTrack(fixes);
  await createActivity({ id, startedAt, timezoneOffsetMinutes: -new Date(startedAt).getTimezoneOffset() });
  for (const point of points) await appendGPSPoint(id, point);
  const elapsedSeconds = (points[points.length - 1].timestamp - points[0].timestamp) / 1000;
  const activity: Activity = { id, startedAt, endedAt: startedAt + elapsedSeconds * 1000, distanceMeters, elapsedSeconds, status: 'finished', points };
  if (options.save !== false) await saveActivity(activity, activity.endedAt);
  return activity;
}

beforeEach(async () => {
  mockDb = createTestDatabase();
  await runMigrations(mockDb);
});

describe('migrations', () => {
  it('builds the full schema from scratch at the latest version', async () => {
    const row = await mockDb.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(row?.user_version).toBe(migrations[migrations.length - 1].version);
  });

  it('is idempotent: running the runner again changes nothing', async () => {
    await mockDb.runAsync("INSERT INTO app_settings (key, value, updated_at) VALUES ('k', 'v', 1)");
    await runMigrations(mockDb);
    await runMigrations(mockDb);
    expect((await mockDb.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM app_settings'))!.c).toBe(1);
  });

  it('upgrades a v2 database that contains real data and cleans it up in v3', async () => {
    const legacy = createTestDatabase();
    await migration001.up(legacy);
    await legacy.execAsync('PRAGMA foreign_keys = OFF;');
    await legacy.runAsync("INSERT INTO activities (id, started_at, ended_at, distance_meters, elapsed_seconds, status) VALUES ('old', 1000, 601000, 1000, 600, 'finished')");
    await legacy.runAsync("INSERT INTO gps_points (activity_id, latitude, longitude, timestamp) VALUES ('old', 20, 80, 1000), ('ghost', 20, 80, 1000)");
    await migration002.up(legacy);
    await legacy.runAsync("INSERT INTO activity_pause_intervals (id, activity_id, paused_at, created_at) VALUES ('p', 'old', 5000, 5000)");
    await legacy.runAsync("UPDATE activities SET timezone_offset_minutes = -300 WHERE id = 'old'");
    await legacy.execAsync('PRAGMA foreign_keys = ON;');

    await migration003.up(legacy);

    const activity = await legacy.getFirstAsync<{ status: string; moving_seconds: number; local_date: string }>("SELECT status, moving_seconds, local_date FROM activities WHERE id = 'old'");
    expect(activity?.status).toBe('completed');
    expect(activity?.moving_seconds).toBe(600);
    expect(activity?.local_date).toBe('1969-12-31'); // epoch + 1 s at UTC-5
    expect((await legacy.getFirstAsync<{ c: number }>("SELECT COUNT(*) AS c FROM gps_points WHERE activity_id = 'ghost'"))!.c).toBe(0);
    expect((await legacy.getFirstAsync<{ c: number }>("SELECT COUNT(*) AS c FROM gps_points WHERE activity_id = 'old'"))!.c).toBe(1);
    const pause = await legacy.getFirstAsync<{ resumed_at: number }>("SELECT resumed_at FROM activity_pause_intervals WHERE id = 'p'");
    expect(pause?.resumed_at).toBe(601000);
  });
});

describe('GPS point storage', () => {
  it('allocates unique, gapless sequence numbers even when saves overlap', async () => {
    await createActivity({ id: 'race', startedAt: T0 });
    const points = straightLine(400, 3).slice(0, 40);
    expect(points).toHaveLength(40);
    await Promise.all(points.map((point) => insertPoint('race', point)));
    const route = await getRouteByActivityId('race');
    expect(route.map((p) => p.sequenceNumber)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });

  it('rejects invalid coordinates', async () => {
    await createActivity({ id: 'bad', startedAt: T0 });
    await expect(insertPoint('bad', { latitude: 95, longitude: 0, timestamp: 1 })).rejects.toThrow('Invalid GPS point');
  });

  it('retries briefly when the first point races the activity row, then succeeds', async () => {
    const pending = appendGPSPoint('late', { latitude: 20, longitude: 80, timestamp: T0 });
    setTimeout(() => { void createActivity({ id: 'late', startedAt: T0 }); }, 30);
    await expect(pending).resolves.toBeUndefined();
    expect(await count('gps_points', 'late')).toBe(1);
  });

  it('fails (instead of retrying forever) when the activity never appears', async () => {
    await expect(appendGPSPoint('never', { latitude: 20, longitude: 80, timestamp: T0 })).rejects.toThrow(/foreign key/i);
  }, 10_000);
});

describe('finishing an activity', () => {
  it('stores totals that match the totals recomputed from the saved points', async () => {
    const activity = await recordRun('run1', T0, 2500);
    const stored = (await getActivityById('run1'))!;
    expect(stored.status).toBe('completed');
    expect(stored.distanceMeters).toBeCloseTo(activity.distanceMeters, 6);
    const route = await getRouteByActivityId('run1');
    const recomputed = computeRouteDistance(route.map((p) => ({ ...p })));
    expect(Math.abs(recomputed - stored.distanceMeters)).toBeLessThan(0.001);
    expect(stored.avgPaceSecondsPerKm).toBeCloseTo(1000 / 3, 0);
    expect(stored.avgSpeedMps).toBeCloseTo(3, 1);
    expect(stored.maxSpeedMps).toBeGreaterThan(2.9);
    expect(stored.bestPaceSecondsPerKm).toBeCloseTo(1000 / 3, 0);
    expect(stored.movingSeconds).toBeCloseTo(activity.elapsedSeconds, 6);
    expect(stored.endedAt).toBe(activity.endedAt);
    expect(verifyActivityIntegrity({
      points: route.map((p) => ({ ...p })), distanceMeters: stored.distanceMeters, elapsedSeconds: stored.elapsedSeconds,
      startedAt: stored.startedAt, endedAt: stored.endedAt ?? undefined,
    })).toEqual([]);
  });

  it('records the local date and offset at the start of the run (not UTC)', async () => {
    const lateRun = new Date(2026, 4, 31, 23, 50).getTime(); // 03:50 UTC on 1 June
    await createActivity({ id: 'late-night', startedAt: lateRun });
    await saveActivity({ id: 'late-night', startedAt: lateRun, distanceMeters: 0, elapsedSeconds: 0, status: 'finished', points: [] }, lateRun + 1000);
    const stored = (await getActivityById('late-night'))!;
    expect(stored.localDate).toBe('2026-05-31');
    expect(stored.timezoneOffsetMinutes).toBe(-300 + 60); // EDT is UTC-4
    const grouped = await getActivityHistoryGroupedByDate();
    expect(Object.keys(grouped)).toEqual(['2026-05-31']);
  });

  it('closes a pause that is still open when the run is finished, so paused time stops growing', async () => {
    await createActivity({ id: 'paused-finish', startedAt: T0 });
    await pauseActivity('paused-finish');
    await saveActivity({ id: 'paused-finish', startedAt: T0, distanceMeters: 0, elapsedSeconds: 0, status: 'finished', points: [] }, Date.now() + 5000);
    expect(await getTotalPausedDuration('paused-finish')).toBeLessThan(10_000);
    const open = await mockDb.getFirstAsync('SELECT id FROM activity_pause_intervals WHERE activity_id = ? AND resumed_at IS NULL', 'paused-finish');
    expect(open).toBeNull();
  });

  it('pause and resume maintain exactly one open interval', async () => {
    await createActivity({ id: 'pr', startedAt: T0 });
    await pauseActivity('pr');
    await expect(pauseActivity('pr')).rejects.toThrow('already paused');
    await resumeActivity('pr');
    await expect(resumeActivity('pr')).rejects.toThrow('No open pause');
  });
});

describe('deleting an activity', () => {
  it('removes its GPS points, pauses and the activity without foreign key errors or orphans', async () => {
    await recordRun('doomed', T0, 600);
    await recordRun('keeper', T0 + 86_400_000, 600);
    await mockDb.runAsync("INSERT INTO activity_pause_intervals (id, activity_id, paused_at, resumed_at, created_at) VALUES ('x', 'doomed', 1, 2, 1)");
    await mockDb.runAsync("INSERT INTO activity_splits (id, activity_id, split_number, distance_meters, elapsed_seconds, moving_seconds, started_at, ended_at, created_at) VALUES ('s', 'doomed', 1, 1000, 300, 300, 1, 2, 1)");
    await deleteActivity('doomed');
    expect(await getActivityById('doomed')).toBeNull();
    for (const table of ['gps_points', 'activity_pause_intervals', 'activity_splits']) {
      expect(await count(table, 'doomed')).toBe(0);
    }
    expect(await count('gps_points', 'keeper')).toBeGreaterThan(0);
    const orphans = await mockDb.getFirstAsync<{ c: number }>('SELECT COUNT(*) AS c FROM gps_points WHERE activity_id NOT IN (SELECT id FROM activities)');
    expect(orphans?.c).toBe(0);
  });
});

describe('aggregates', () => {
  it('computes all-time totals in SQL over more rows than the feed ever loads', async () => {
    for (let index = 0; index < 25; index += 1) {
      const startedAt = T0 + index * 86_400_000;
      await createActivity({ id: `bulk-${index}`, startedAt });
      await saveActivity({ id: `bulk-${index}`, startedAt, distanceMeters: 1000 + index, elapsedSeconds: 300, status: 'finished', points: [] }, startedAt + 300_000);
    }
    await createActivity({ id: 'in-progress', startedAt: T0 });
    const totals = await getActivityTotals();
    expect(totals.count).toBe(25);
    expect(totals.distanceMeters).toBe(25_000 + (24 * 25) / 2);
    expect(totals.elapsedSeconds).toBe(25 * 300);
    expect(totals.longestDistanceMeters).toBe(1024);
    expect((await getRecentActivities(20)).length).toBe(20); // proves the old "all time" total came from 20 rows
  });

  it('returns empty totals for an empty database', async () => {
    expect(await getActivityTotals()).toEqual({ count: 0, distanceMeters: 0, elapsedSeconds: 0, longestDistanceMeters: 0 });
  });

  it('selects a week by recorded local date, including the 23:50 and 00:10 edges', async () => {
    const make = async (id: string, startedAt: number, meters: number) => {
      await createActivity({ id, startedAt, localDate: null });
      await saveActivity({ id, startedAt, distanceMeters: meters, elapsedSeconds: 600, status: 'finished', points: [] }, startedAt + 600_000);
    };
    await make('sun-late', new Date(2026, 4, 31, 23, 50).getTime(), 1000); // previous week
    await make('mon-early', new Date(2026, 5, 1, 0, 10).getTime(), 2000);
    await make('sun-end', new Date(2026, 5, 7, 23, 55).getTime(), 3000);
    await make('next-mon', new Date(2026, 5, 8, 0, 5).getTime(), 4000);
    const week = await getActivitiesForLocalDates('2026-06-01', '2026-06-07');
    expect(week.map((a) => a.id).sort()).toEqual(['mon-early', 'sun-end']);
  });
});

describe('recovering killed runs', () => {
  const stale = { staleAfterMs: 0, now: Date.now() + 10_000 };

  it('rebuilds an interrupted run from its saved GPS points', async () => {
    await recordRun('killed', T0, 1500, { save: false });
    expect((await getRecoverableActivities()).map((a) => a.id)).toContain('killed');
    const result = await recoverInterruptedActivities(stale);
    expect(result.recovered).toEqual(['killed']);
    const stored = (await getActivityById('killed'))!;
    expect(stored.status).toBe('completed');
    expect(stored.distanceMeters).toBeGreaterThan(1480);
    expect(stored.elapsedSeconds).toBeGreaterThan(480);
    expect(stored.elapsedSeconds).toBeLessThan(505);
  });

  it('subtracts closed pauses and ends a still-paused run at the moment it was paused', async () => {
    await recordRun('p-killed', T0, 1500, { save: false });
    const route = await getRouteByActivityId('p-killed');
    const mid = route[Math.floor(route.length / 2)].timestamp;
    await mockDb.runAsync("INSERT INTO activity_pause_intervals (id, activity_id, paused_at, resumed_at, created_at) VALUES ('c', 'p-killed', ?, ?, 1)", mid, mid + 60_000);
    // While paused no points are recorded, and the run continues in a new segment after the resume.
    await mockDb.runAsync('DELETE FROM gps_points WHERE activity_id = ? AND timestamp > ? AND timestamp < ?', 'p-killed', mid, mid + 60_000);
    await mockDb.runAsync('UPDATE gps_points SET segment_number = 2 WHERE activity_id = ? AND timestamp >= ?', 'p-killed', mid + 60_000);
    await recoverInterruptedActivities(stale);
    const stored = (await getActivityById('p-killed'))!;
    const wallClock = (route[route.length - 1].timestamp - T0) / 1000;
    expect(stored.elapsedSeconds).toBeCloseTo(wallClock - 60, 3);
  });

  it('discards runs with no real route and leaves recent or excluded runs alone', async () => {
    await createActivity({ id: 'empty', startedAt: T0 });
    await recordRun('fresh', T0 + 1000, 600, { save: false });
    await recordRun('active', T0 + 2000, 600, { save: false });
    const result = await recoverInterruptedActivities({ excludeId: 'active', staleAfterMs: 60_000, now: Date.now() + 10_000 });
    expect(result.recovered).toEqual([]);
    expect(result.discarded).toEqual([]);
    const forced = await recoverInterruptedActivities({ excludeId: 'active', staleAfterMs: 0, now: Date.now() + 10_000 });
    expect(forced.discarded).toEqual(['empty']);
    expect(forced.recovered).toEqual(['fresh']);
    expect((await getActivityById('active'))?.status).toBe('recording');
  });
});

describe('ride mode (migration 004 and storage)', () => {
  it('upgrades a v3 database without touching existing activities', async () => {
    const legacy = createTestDatabase();
    await migration001.up(legacy);
    await migration002.up(legacy);
    await legacy.runAsync("INSERT INTO activities (id, started_at, ended_at, distance_meters, elapsed_seconds, status, moving_seconds) VALUES ('old', 1000, 601000, 1000, 600, 'completed', 600)");
    await migration003.up(legacy);
    await migration004.up(legacy);
    await migration004.up(legacy); // idempotent
    const row = await legacy.getFirstAsync<{ sport_type: string; distance_meters: number; moving_seconds: number; stop_count: number; avg_moving_speed_mps: number | null }>("SELECT * FROM activities WHERE id = 'old'");
    expect(row).toMatchObject({ sport_type: 'running', distance_meters: 1000, moving_seconds: 600, stop_count: 0, avg_moving_speed_mps: null });
  });

  async function saveRide(id: string, startedAt: number, options: Parameters<typeof rideWithRedLight>[0] = {}): Promise<Activity> {
    const ride = rideWithRedLight(options);
    const fixes = ride.points.map((point) => ({ ...point, timestamp: point.timestamp - T0 + startedAt }));
    const { points, distanceMeters } = replayTrack(fixes, { config: RIDE_GPS_FILTER });
    await createActivity({ id, startedAt, sportType: 'ride', timezoneOffsetMinutes: -new Date(startedAt).getTimezoneOffset() });
    for (const point of points) await appendGPSPoint(id, point);
    const elapsedSeconds = (points[points.length - 1].timestamp - points[0].timestamp) / 1000;
    const activity: Activity = { id, sportType: 'ride', startedAt, endedAt: startedAt + elapsedSeconds * 1000, distanceMeters, elapsedSeconds, status: 'finished', points };
    await saveActivity(activity, activity.endedAt);
    return activity;
  }

  it('stores type, moving time, average moving speed, max speed and stops for a ride', async () => {
    await saveRide('ride-1', T0);
    const row = await mockDb.getFirstAsync<{ sport_type: string; elapsed_seconds: number; moving_seconds: number; stop_count: number; avg_moving_speed_mps: number; max_speed_mps: number; avg_speed_mps: number }>("SELECT * FROM activities WHERE id = 'ride-1'");
    expect(row?.sport_type).toBe('ride');
    expect(row?.stop_count).toBe(1);
    // The recorder drops stationary fixes (jitter), so the stop ends at the first fix that moved:
    // the red light is measured as 40 s plus at most one fix interval (here 1 s).
    expect(row!.elapsed_seconds - row!.moving_seconds).toBeGreaterThanOrEqual(40);
    expect(row!.elapsed_seconds - row!.moving_seconds).toBeLessThanOrEqual(42);
    expect(row?.avg_moving_speed_mps).toBeCloseTo(12, 0);
    expect(row!.avg_speed_mps).toBeLessThan(row!.avg_moving_speed_mps);
    expect(row?.max_speed_mps).toBeCloseTo(12, 3);
  });

  it('a run saved the same way has no stops and keeps type running', async () => {
    await recordRun('run-1', T0, 1500);
    const row = await mockDb.getFirstAsync<{ sport_type: string; stop_count: number; moving_seconds: number; elapsed_seconds: number }>("SELECT * FROM activities WHERE id = 'run-1'");
    expect(row).toMatchObject({ sport_type: 'running', stop_count: 0 });
    expect(row!.moving_seconds).toBe(row!.elapsed_seconds);
  });

  it('keeps totals per type, never blending runs and rides', async () => {
    await recordRun('run-1', T0, 1500);
    await recordRun('run-2', T0 + 86_400_000, 800);
    await saveRide('ride-1', T0 + 2 * 86_400_000);
    const totals = await getActivityTotalsByType();
    expect(totals.running.count).toBe(2);
    expect(totals.ride.count).toBe(1);
    expect(totals.ride.distanceMeters).toBeCloseTo(1440, 0);
    expect(totals.running.distanceMeters).toBeGreaterThan(2000);
    // Ride "time" is moving time, so distance / time is the true average moving speed.
    expect(totals.ride.distanceMeters / totals.ride.elapsedSeconds).toBeCloseTo(12, 0);
  });

  it('feed activities carry their type and ride summary', async () => {
    await saveRide('ride-1', T0);
    const [loaded] = await getRecentActivities(5);
    expect(loaded.sportType).toBe('ride');
    expect(loaded.stopCount).toBe(1);
    expect(loaded.avgMovingSpeedMps).toBeCloseTo(12, 0);
    expect(loaded.movingSeconds).toBeGreaterThanOrEqual(118);
    expect(loaded.movingSeconds).toBeLessThanOrEqual(120);
  });

  it('recovers an interrupted ride as a ride', async () => {
    const ride = rideWithRedLight();
    const startedAt = T0;
    await createActivity({ id: 'killed', startedAt, sportType: 'ride' });
    for (const point of replayTrack(ride.points, { config: RIDE_GPS_FILTER }).points) await appendGPSPoint('killed', point);
    await mockDb.runAsync("UPDATE activities SET updated_at = 1 WHERE id = 'killed'");
    const result = await recoverInterruptedActivities({ now: Date.now() });
    expect(result.recovered).toEqual(['killed']);
    expect((await getActivityById('killed'))?.sportType).toBe('ride');
    expect((await getActivityById('killed'))?.stopCount).toBe(1);
  });
});

describe('feed cards, achievements and backfill (migration 005)', () => {
  const DAY = 86_400_000;
  const kinds = async (id: string) => ((await getAchievementsByActivity())[id] ?? []).map((a) => a.kind);

  it('upgrades a v4 database without touching existing activities', async () => {
    const legacy = createTestDatabase();
    await migration001.up(legacy);
    await migration002.up(legacy);
    await legacy.runAsync("INSERT INTO activities (id, started_at, ended_at, distance_meters, elapsed_seconds, status, moving_seconds) VALUES ('old', 1000, 601000, 1000, 600, 'completed', 600)");
    await migration003.up(legacy);
    await migration004.up(legacy);
    await migration005.up(legacy);
    await migration005.up(legacy); // idempotent
    const row = await legacy.getFirstAsync<Record<string, unknown>>("SELECT * FROM activities WHERE id = 'old'");
    expect(row).toMatchObject({ distance_meters: 1000, place_name: null, liked: 0, route_preview: null, metrics_version: 0 });
  });

  it('stores window bests and a whole-route preview when a run is saved', async () => {
    await recordRun('r1', T0, 6000);
    const row = await mockDb.getFirstAsync<{ best_1k_seconds: number; best_5k_seconds: number; best_10k_seconds: number | null; route_preview: string; metrics_version: number }>("SELECT * FROM activities WHERE id = 'r1'");
    expect(row!.best_1k_seconds).toBeCloseTo(1000 / 3, 0);
    expect(row!.best_5k_seconds).toBeCloseTo(5000 / 3, 0);
    expect(row!.best_10k_seconds).toBeNull();
    expect(row!.metrics_version).toBe(1);
    const preview = parseRoutePreview(row!.route_preview)!;
    expect(preview.length).toBeGreaterThanOrEqual(2);
    expect(preview.length).toBeLessThan(10); // a straight line simplifies to its endpoints
  });

  it('awards records chronologically and keeps them correct when an activity is deleted', async () => {
    await recordRun('a', T0, 3000); // first
    await recordRun('b', T0 + 3 * DAY, 3000); // same pace: no record
    expect(await kinds('a')).toContain('first');
    expect(await kinds('b')).not.toContain('longest');
    await recordRun('c', T0 + 6 * DAY, 4500); // longest
    expect(await kinds('c')).toContain('longest');
    await deleteActivity('a');
    // 'b' is now the earliest run: it becomes the first, and 'c' still beats it.
    expect(await kinds('b')).toEqual(expect.arrayContaining(['first']));
    expect(await kinds('c')).toContain('longest');
    expect(Object.keys(await getAchievementsByActivity())).not.toContain('a');
  });

  it('reports personal bests per type with the activity that holds them', async () => {
    await recordRun('a', T0, 3000);
    await recordRun('b', T0 + 3 * DAY, 4500);
    const bests = await getPersonalBests('running');
    const longest = bests.find((b) => b.kind === 'longest')!;
    expect(longest.activityId).toBe('b');
    expect(longest.value).toBeCloseTo(4500, -1);
    expect(bests.find((b) => b.kind === 'fastest_1k')).toBeDefined();
    expect(await getPersonalBests('ride')).toEqual([]);
  });

  it('backfills activities saved before the migration and is idempotent', async () => {
    await recordRun('old', T0, 6000);
    await mockDb.runAsync("UPDATE activities SET best_1k_seconds = NULL, best_5k_seconds = NULL, route_preview = NULL, metrics_version = 0 WHERE id = 'old'");
    await mockDb.runAsync('DELETE FROM activity_achievements');
    expect(await backfillDerivedData()).toBe(1);
    const row = await mockDb.getFirstAsync<{ best_5k_seconds: number; route_preview: string; metrics_version: number }>("SELECT * FROM activities WHERE id = 'old'");
    expect(row!.best_5k_seconds).toBeCloseTo(5000 / 3, 0);
    expect(row!.route_preview).not.toBeNull();
    expect(await kinds('old')).toContain('first');
    expect(await backfillDerivedData()).toBe(0);
  });

  it('feed activities carry place, like, comment count and the route preview', async () => {
    await recordRun('r1', T0, 3000);
    await setPlaceName('r1', 'Jaipur, Rajasthan');
    await setActivityLiked('r1', true);
    const first = await addComment('r1', '  Great pace  ');
    await addComment('r1', 'Again tomorrow');
    await expect(addComment('r1', '   ')).rejects.toThrow();
    const [loaded] = await getRecentActivities(5);
    expect(loaded).toMatchObject({ placeName: 'Jaipur, Rajasthan', liked: true, commentCount: 2 });
    expect(loaded.points.length).toBeGreaterThanOrEqual(2);
    expect((await getComments('r1')).map((c) => c.body)).toEqual(['Great pace', 'Again tomorrow']);
    await deleteComment(first.id);
    expect(await getComments('r1')).toHaveLength(1);
  });

  it('deleting an activity removes its comments and achievements', async () => {
    await recordRun('r1', T0, 3000);
    await addComment('r1', 'hi');
    await deleteActivity('r1');
    expect(await count('activity_comments', 'r1')).toBe(0);
    expect(await count('activity_achievements', 'r1')).toBe(0);
  });
});

describe('feed filtering, search and paging in the data layer', () => {
  const at = (month: number, day: number, hour = 8) => new Date(2026, month - 1, day, hour, 0, 0).getTime();
  const base = { id: '', title: null as string | null, sport: 'running', started: 0, meters: 5000, place: null as string | null, notes: null as string | null };
  async function insert(over: Partial<typeof base> & { id: string; started: number }) {
    const r = { ...base, ...over };
    await mockDb.runAsync(
      `INSERT INTO activities (id, title, sport_type, started_at, ended_at, distance_meters, elapsed_seconds, moving_seconds, status, local_date, place_name, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1800, 1800, 'completed', ?, ?, ?, ?, ?)`,
      r.id, r.title, r.sport, r.started, r.started + 1_800_000, r.meters, new Date(r.started).toISOString().slice(0, 10) === 'x' ? null : (r.id === 'legacy' ? null : `${new Date(r.started).getFullYear()}-${String(new Date(r.started).getMonth() + 1).padStart(2, '0')}-${String(new Date(r.started).getDate()).padStart(2, '0')}`), r.place, r.notes, r.started, r.started,
    );
  }
  const ids = async (q: Partial<Parameters<typeof queryActivities>[0]> = {}) => (await queryActivities({ ...NO_FILTERS, limit: 50, offset: 0, ...q })).items.map((a) => a.id);

  beforeEach(async () => {
    await insert({ id: 'a', title: 'Morning Run', started: at(6, 10, 8), meters: 3000, place: 'Jaipur, Rajasthan' });
    await insert({ id: 'b', title: 'Evening Ride', sport: 'ride', started: at(5, 2, 18), meters: 25_000 });
    await insert({ id: 'c', started: at(5, 20, 7), meters: 8000, notes: 'Felt strong on the hills' });
    await insert({ id: 'd', started: at(6, 1, 13), meters: 12_000 }); // unnamed afternoon run
    await insert({ id: 'legacy', started: at(4, 5, 21), meters: 4000, sport: 'walking' }); // no local_date, old type
  });

  it('returns newest first with the total', async () => {
    const page = await queryActivities({ ...NO_FILTERS, limit: 50, offset: 0 });
    expect(page.items.map((a) => a.id)).toEqual(['a', 'd', 'c', 'b', 'legacy']);
    expect(page.total).toBe(5);
  });

  it('filters by type (legacy types count as runs), month, distance band and combinations', async () => {
    expect(await ids({ type: 'ride' })).toEqual(['b']);
    expect(await ids({ type: 'running' })).toEqual(['a', 'd', 'c', 'legacy']);
    expect(await ids({ month: '2026-06' })).toEqual(['a', 'd']);
    expect(await ids({ month: '2026-04' })).toEqual(['legacy']); // local date derived for a row without one
    expect(await ids({ distance: 'short' })).toEqual(['a', 'legacy']);
    expect(await ids({ distance: 'medium' })).toEqual(['c']);
    expect(await ids({ distance: 'long' })).toEqual(['d', 'b']);
    expect(await ids({ type: 'running', distance: 'long', month: '2026-06' })).toEqual(['d']);
  });

  it('treats the band edges as half-open: 5 km is medium, 10 km is long', async () => {
    await insert({ id: 'e5', started: at(3, 1), meters: 5000 });
    await insert({ id: 'e10', started: at(3, 2), meters: 10_000 });
    expect(await ids({ distance: 'medium' })).toContain('e5');
    expect(await ids({ distance: 'short' })).not.toContain('e5');
    expect(await ids({ distance: 'long' })).toContain('e10');
  });

  it('searches title, place and notes, including the generated title of unnamed activities', async () => {
    expect(await ids({ query: 'evening' })).toEqual(['b']);
    expect(await ids({ query: 'JAIPUR' })).toEqual(['a']);
    expect(await ids({ query: 'hills' })).toEqual(['c']);
    expect(await ids({ query: 'afternoon run' })).toEqual(['d']); // nobody typed that title
    expect(await ids({ query: 'morning' })).toEqual(expect.arrayContaining(['a', 'c']));
    expect(await ids({ query: 'zzz' })).toEqual([]);
    expect(await ids({ query: '   ' })).toHaveLength(5);
  });

  it('matches user text literally: wildcards and quotes cannot widen or break the query', async () => {
    expect(await ids({ query: '%' })).toEqual([]);
    expect(await ids({ query: '_' })).toEqual([]);
    expect(await ids({ query: "'; DROP TABLE activities; --" })).toEqual([]);
    expect(await ids()).toHaveLength(5); // table still there
    await insert({ id: 'pct', title: '100% effort', started: at(2, 1) });
    expect(await ids({ query: '100%' })).toEqual(['pct']);
    expect(escapeLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
  });

  it('pages without gaps or repeats and keeps the total', async () => {
    const first = await queryActivities({ ...NO_FILTERS, limit: 2, offset: 0 });
    const second = await queryActivities({ ...NO_FILTERS, limit: 2, offset: 2 });
    const third = await queryActivities({ ...NO_FILTERS, limit: 2, offset: 4 });
    expect([...first.items, ...second.items, ...third.items].map((a) => a.id)).toEqual(['a', 'd', 'c', 'b', 'legacy']);
    expect([first.total, second.total, third.total]).toEqual([5, 5, 5]);
    expect((await queryActivities({ ...NO_FILTERS, limit: 2, offset: 40 })).items).toEqual([]);
  });

  it('a filtered total counts all matches, not just the page', async () => {
    const page = await queryActivities({ ...NO_FILTERS, type: 'running', limit: 1, offset: 0 });
    expect(page.items).toHaveLength(1);
    expect(page.total).toBe(4);
  });

  it('looks up exact ids and local dates (calendar and records)', async () => {
    expect(await ids({ ids: ['b', 'c'] })).toEqual(['c', 'b']);
    expect(await ids({ localDate: '2026-06-10' })).toEqual(['a']);
    expect(await ids({ localDate: '2026-01-01' })).toEqual([]);
  });

  it('lists the months that have activities, newest first', async () => {
    expect(await listActivityMonths()).toEqual(['2026-06', '2026-05', '2026-04']);
  });

  it('ignores activities that are not completed', async () => {
    await mockDb.runAsync("UPDATE activities SET status = 'recording' WHERE id = 'a'");
    expect(await ids()).not.toContain('a');
  });

  it('builds parameterised SQL (user text never appears in the statement)', () => {
    const sql = buildFilterSql({ ...NO_FILTERS, query: "x' OR 1=1 --", type: 'ride', month: '2026-06', distance: 'medium' });
    expect(sql.where).not.toContain('OR 1=1');
    expect(sql.params).toContain('%x\' OR 1=1 --%'.replace("\\'", "'"));
    expect(sql.where.match(/\?/g)?.length).toBe(sql.params.length);
  });
});
