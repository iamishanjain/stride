import { getDatabase } from '../database';
import { ActivityStatus, ActivityVisibility, DatabaseActivity, SportType } from '../types/database.types';
import { Activity, ActivityTypeId, GPSPoint, TrackingStatus } from '../../features/tracking/types/tracking.types';
import { ACTIVITY_TYPES } from '../../features/tracking/config/activityTypes';
import { computeRouteDistance } from '../../features/tracking/services/DistanceCalculator';
import { summarizeActivity, verifyActivityIntegrity } from '../../features/tracking/services/ActivityAnalytics';
import { getRouteByActivityId, insertPoint } from './GPSPointRepository';
import { toLocalDateString } from '../utils/databaseUtils';
import { computeWindowBests } from '../../features/achievements/metrics';
import { Achievement, AchievementInput, RULES, buildAchievementTimeline } from '../../features/achievements/timeline';
import { simplifyToMaxPoints } from '../../features/share/utils/simplify';

export type ActivityRow = {
  id: string;
  user_id: string | null;
  title: string | null;
  sport_type: SportType;
  started_at: number;
  ended_at: number | null;
  distance_meters: number;
  elapsed_seconds: number;
  moving_seconds: number;
  avg_pace_seconds_per_km: number | null;
  best_pace_seconds_per_km: number | null;
  avg_speed_mps: number | null;
  max_speed_mps: number | null;
  avg_moving_speed_mps: number | null;
  stop_count: number;
  place_name: string | null;
  liked: number;
  best_1k_seconds: number | null;
  best_5k_seconds: number | null;
  best_10k_seconds: number | null;
  route_preview: string | null;
  metrics_version: number;
  comment_count?: number;
  elevation_gain_meters: number;
  elevation_loss_meters: number;
  status: ActivityStatus;
  visibility: ActivityVisibility;
  notes: string | null;
  timezone_offset_minutes: number | null;
  local_date: string | null;
  created_at: number;
  updated_at: number;
};

function mapActivity(row: ActivityRow): DatabaseActivity {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    sportType: row.sport_type,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    distanceMeters: row.distance_meters,
    elapsedSeconds: row.elapsed_seconds,
    movingSeconds: row.moving_seconds,
    avgPaceSecondsPerKm: row.avg_pace_seconds_per_km,
    bestPaceSecondsPerKm: row.best_pace_seconds_per_km,
    avgSpeedMps: row.avg_speed_mps,
    maxSpeedMps: row.max_speed_mps,
    avgMovingSpeedMps: row.avg_moving_speed_mps,
    stopCount: row.stop_count,
    elevationGainMeters: row.elevation_gain_meters,
    elevationLossMeters: row.elevation_loss_meters,
    status: row.status,
    visibility: row.visibility,
    notes: row.notes,
    timezoneOffsetMinutes: row.timezone_offset_minutes,
    localDate: row.local_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createActivity(input: {
  id: string;
  startedAt: number;
  distanceMeters?: number;
  elapsedSeconds?: number;
  userId?: string | null;
  title?: string | null;
  sportType?: SportType;
  timezoneOffsetMinutes?: number | null;
  localDate?: string | null;
}): Promise<DatabaseActivity> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM activities WHERE id = ?', input.id);
  if (existing) throw new Error('Activity already exists.');
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO activities (
      id, user_id, title, sport_type, started_at, distance_meters, elapsed_seconds,
      moving_seconds, elevation_gain_meters, elevation_loss_meters, status, visibility,
      timezone_offset_minutes, local_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'recording', 'private', ?, ?, ?, ?)`,
    input.id,
    input.userId ?? null,
    input.title ?? null,
    input.sportType ?? 'running',
    input.startedAt,
    input.distanceMeters ?? 0,
    input.elapsedSeconds ?? 0,
    input.timezoneOffsetMinutes ?? null,
    input.localDate ?? null,
    now,
    now,
  );
  const row = await db.getFirstAsync<ActivityRow>('SELECT * FROM activities WHERE id = ?', input.id);
  if (!row) throw new Error('Activity could not be created.');
  return mapActivity(row);
}

export async function getActivityById(id: string): Promise<DatabaseActivity | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ActivityRow>('SELECT * FROM activities WHERE id = ?', id);
  return row ? mapActivity(row) : null;
}

export async function completeActivity(id: string, summary: {
  endedAt: number;
  distanceMeters: number;
  elapsedSeconds: number;
  movingSeconds?: number;
  elevationGainMeters?: number;
  elevationLossMeters?: number;
  avgPaceSecondsPerKm?: number | null;
  bestPaceSecondsPerKm?: number | null;
  avgSpeedMps?: number | null;
  maxSpeedMps?: number | null;
}): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    const activity = await db.getFirstAsync<{ status: string }>('SELECT status FROM activities WHERE id = ?', id);
    if (!activity) throw new Error('Activity not found.');
    if (activity.status !== 'recording' && activity.status !== 'paused') throw new Error('Only recording or paused activities can be completed.');
    await db.runAsync(
      `UPDATE activities SET
        ended_at = ?, distance_meters = ?, elapsed_seconds = ?, moving_seconds = ?,
        elevation_gain_meters = ?, elevation_loss_meters = ?, avg_pace_seconds_per_km = ?,
        best_pace_seconds_per_km = ?, avg_speed_mps = ?, max_speed_mps = ?,
        status = 'completed', updated_at = ?
       WHERE id = ?`,
      summary.endedAt,
      summary.distanceMeters,
      summary.elapsedSeconds,
      summary.movingSeconds ?? summary.elapsedSeconds,
      summary.elevationGainMeters ?? 0,
      summary.elevationLossMeters ?? 0,
      summary.avgPaceSecondsPerKm ?? null,
      summary.bestPaceSecondsPerKm ?? null,
      summary.avgSpeedMps ?? null,
      summary.maxSpeedMps ?? null,
      Date.now(),
      id,
    );
  });
}

export async function updateActivity(id: string, updates: Partial<Pick<DatabaseActivity, 'title' | 'sportType' | 'visibility' | 'notes'>>): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE activities SET title = COALESCE(?, title), sport_type = COALESCE(?, sport_type),
     visibility = COALESCE(?, visibility), notes = COALESCE(?, notes), updated_at = ?
     WHERE id = ?`,
    updates.title ?? null,
    updates.sportType ?? null,
    updates.visibility ?? null,
    updates.notes ?? null,
    Date.now(),
    id,
  );
}

export async function discardActivity(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync("UPDATE activities SET status = 'discarded', updated_at = ? WHERE id = ?", Date.now(), id);
}

export async function deleteActivity(id: string): Promise<void> {
  const db = await getDatabase();
  // gps_points was created without ON DELETE CASCADE, so with foreign keys on the parent
  // delete would fail (or leave orphans with them off). Remove children explicitly.
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM gps_points WHERE activity_id = ?', id);
    await db.runAsync('DELETE FROM activity_splits WHERE activity_id = ?', id);
    await db.runAsync('DELETE FROM activity_pause_intervals WHERE activity_id = ?', id);
    await db.runAsync('DELETE FROM activity_comments WHERE activity_id = ?', id);
    await db.runAsync('DELETE FROM activity_achievements WHERE activity_id = ?', id);
    await db.runAsync('DELETE FROM activities WHERE id = ?', id);
  });
  // Records depend on every earlier activity, so removing one can change who holds them.
  await rebuildAchievements().catch((error: unknown) => console.warn('Unable to rebuild achievements', error));
}

export async function assignActivityToUser(id: string, userId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE activities SET user_id = ?, updated_at = ? WHERE id = ?', userId, Date.now(), id);
}

export async function getRecoverableActivities(): Promise<DatabaseActivity[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ActivityRow>(
    "SELECT * FROM activities WHERE status IN ('recording','paused') ORDER BY started_at DESC",
  );
  return rows.map(mapActivity);
}

export const HISTORY_SELECT = 'SELECT *, (SELECT COUNT(*) FROM activity_comments c WHERE c.activity_id = activities.id) AS comment_count FROM activities';

/** Route preview is stored as `[[lat, lon, segment], …]`. */
export function parseRoutePreview(raw: string | null): GPSPoint[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as [number, number, number][];
    if (!Array.isArray(parsed) || parsed.length < 2) return null;
    return parsed.map(([latitude, longitude, segmentNumber], index) => ({ latitude, longitude, segmentNumber, timestamp: index }));
  } catch {
    return null;
  }
}

export function serializeRoutePreview(points: GPSPoint[], maxPoints = 150): string | null {
  if (points.length < 2) return null;
  const simplified = simplifyToMaxPoints(points, maxPoints);
  return JSON.stringify(simplified.map((p) => [Number(p.latitude.toFixed(5)), Number(p.longitude.toFixed(5)), p.segmentNumber ?? 0]));
}

/** Turns a stored row into the activity the UI shows (with a route preview, never the whole recording). */
export async function toUiActivity(db: Awaited<ReturnType<typeof getDatabase>>, row: ActivityRow): Promise<Activity> {
  const preview = parseRoutePreview(row.route_preview);
  // Rows saved after migration 005 carry a simplified whole-route preview, which also saves a query per row.
  const points = preview ? [] : await db.getAllAsync<{ latitude: number; longitude: number; timestamp: number; altitude: number | null; accuracy: number | null; speed: number | null; heading: number | null; segment_number: number }>(
    'SELECT latitude, longitude, timestamp, altitude, accuracy, speed, heading, segment_number FROM gps_points WHERE activity_id = ? ORDER BY sequence_number ASC LIMIT 20',
    row.id,
  );
  return {
    id: row.id,
    sportType: row.sport_type === 'ride' ? 'ride' : 'running',
    title: row.title,
    notes: row.notes,
    placeName: row.place_name,
    liked: row.liked === 1,
    commentCount: row.comment_count ?? 0,
    startedAt: row.started_at,
    endedAt: row.ended_at ?? undefined,
    distanceMeters: row.distance_meters,
    elapsedSeconds: row.elapsed_seconds,
    movingSeconds: row.moving_seconds > 0 ? row.moving_seconds : row.elapsed_seconds,
    stopCount: row.stop_count,
    maxSpeedMps: row.max_speed_mps,
    avgMovingSpeedMps: row.avg_moving_speed_mps,
    status: row.status === 'completed' ? 'finished' : row.status as TrackingStatus,
    points: preview ?? points.map<GPSPoint>((point) => ({
      latitude: point.latitude,
      longitude: point.longitude,
      timestamp: point.timestamp,
      altitude: point.altitude,
      accuracy: point.accuracy,
      speed: point.speed,
      heading: point.heading,
      segmentNumber: point.segment_number,
    })),
  };
}

export async function getActivityHistoryPaginated(limit = 20, offset = 0, userId?: string): Promise<Activity[]> {
  const db = await getDatabase();
  const rows = userId
    ? await db.getAllAsync<ActivityRow>(
        `${HISTORY_SELECT} WHERE status = 'completed' AND (user_id = ? OR user_id IS NULL) ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?`,
        userId, limit, offset,
      )
    : await db.getAllAsync<ActivityRow>(
        `${HISTORY_SELECT} WHERE status = 'completed' ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?`,
        limit, offset,
      );
  return Promise.all(rows.map((row) => toUiActivity(db, row)));
}

export async function getActivitiesByDateRange(startMs: number, endMs: number, userId?: string): Promise<DatabaseActivity[]> {
  const db = await getDatabase();
  const rows = userId
    ? await db.getAllAsync<ActivityRow>(
        "SELECT * FROM activities WHERE status = 'completed' AND started_at >= ? AND started_at < ? AND (user_id = ? OR user_id IS NULL) ORDER BY started_at DESC, id DESC",
        startMs, endMs, userId,
      )
    : await db.getAllAsync<ActivityRow>(
        "SELECT * FROM activities WHERE status = 'completed' AND started_at >= ? AND started_at < ? ORDER BY started_at DESC, id DESC",
        startMs, endMs,
      );
  return rows.map(mapActivity);
}

export async function getActivityHistoryGroupedByDate(limit = 20, offset = 0, userId?: string): Promise<Record<string, DatabaseActivity[]>> {
  const db = await getDatabase();
  const rows = userId
    ? await db.getAllAsync<ActivityRow>(
        "SELECT * FROM activities WHERE status = 'completed' AND (user_id = ? OR user_id IS NULL) ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?",
        userId, limit, offset,
      )
    : await db.getAllAsync<ActivityRow>(
        "SELECT * FROM activities WHERE status = 'completed' ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?",
        limit, offset,
      );
  const groups: Record<string, DatabaseActivity[]> = {};
  for (const row of rows) {
    const activity = mapActivity(row);
    const date = activity.localDate ?? toLocalDateString(activity.startedAt);
    (groups[date] ??= []).push(activity);
  }
  return groups;
}

export async function saveActivity(activity: Activity, endedAt = activity.endedAt ?? Date.now()): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  const summary = summarizeActivity(activity);
  const windows = computeWindowBests(activity.points);
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    const issues = verifyActivityIntegrity({ ...activity, endedAt });
    if (issues.length) console.warn(`Activity ${activity.id} failed integrity checks`, issues);
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO activities (
        id, title, sport_type, started_at, ended_at, distance_meters, elapsed_seconds,
        moving_seconds, avg_pace_seconds_per_km, best_pace_seconds_per_km, avg_speed_mps, max_speed_mps,
        elevation_gain_meters, elevation_loss_meters, status, visibility,
        timezone_offset_minutes, local_date, created_at, updated_at, avg_moving_speed_mps, stop_count,
        best_1k_seconds, best_5k_seconds, best_10k_seconds, route_preview, metrics_version
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', 'private', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(id) DO UPDATE SET
        ended_at = excluded.ended_at,
        distance_meters = excluded.distance_meters,
        elapsed_seconds = excluded.elapsed_seconds,
        moving_seconds = excluded.moving_seconds,
        avg_pace_seconds_per_km = excluded.avg_pace_seconds_per_km,
        best_pace_seconds_per_km = excluded.best_pace_seconds_per_km,
        avg_speed_mps = excluded.avg_speed_mps,
        max_speed_mps = excluded.max_speed_mps,
        avg_moving_speed_mps = excluded.avg_moving_speed_mps,
        stop_count = excluded.stop_count,
        best_1k_seconds = excluded.best_1k_seconds,
        best_5k_seconds = excluded.best_5k_seconds,
        best_10k_seconds = excluded.best_10k_seconds,
        route_preview = excluded.route_preview,
        metrics_version = 1,
        elevation_gain_meters = excluded.elevation_gain_meters,
        elevation_loss_meters = excluded.elevation_loss_meters,
        timezone_offset_minutes = COALESCE(activities.timezone_offset_minutes, excluded.timezone_offset_minutes),
        local_date = COALESCE(activities.local_date, excluded.local_date),
        status = 'completed',
        updated_at = excluded.updated_at`,
      activity.id,
      activity.sportType ?? 'running',
      activity.startedAt,
      endedAt,
      activity.distanceMeters,
      activity.elapsedSeconds,
      summary.movingSeconds,
      summary.avgPaceSecondsPerKm,
      summary.bestPaceSecondsPerKm,
      summary.avgSpeedMps,
      summary.maxSpeedMps,
      summary.elevationGainMeters,
      summary.elevationLossMeters,
      -new Date(activity.startedAt).getTimezoneOffset(),
      toLocalDateString(activity.startedAt),
      activity.startedAt,
      now,
      summary.avgMovingSpeedMps,
      summary.stopCount,
      windows.best1kSeconds,
      windows.best5kSeconds,
      windows.best10kSeconds,
      serializeRoutePreview(activity.points),
    );
    // Finishing while paused leaves the last pause open; close it so paused time stops growing.
    await db.runAsync(
      'UPDATE activity_pause_intervals SET resumed_at = MAX(paused_at, ?) WHERE activity_id = ? AND resumed_at IS NULL',
      endedAt,
      activity.id,
    );
  });
  await rebuildAchievements().catch((error: unknown) => console.warn('Unable to update achievements', error));
}

export async function saveActivityMetadata(activity: Pick<Activity, 'id' | 'startedAt' | 'distanceMeters' | 'elapsedSeconds' | 'status' | 'sportType'>): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR IGNORE INTO activities (
      id, title, sport_type, started_at, distance_meters, elapsed_seconds,
      moving_seconds, elevation_gain_meters, elevation_loss_meters, status, visibility,
      timezone_offset_minutes, local_date, created_at, updated_at
    ) VALUES (?, NULL, ?, ?, ?, ?, 0, 0, 0, 'recording', 'private', NULL, NULL, ?, ?)`,
    activity.id,
    activity.sportType ?? 'running',
    activity.startedAt,
    activity.distanceMeters,
    activity.elapsedSeconds,
    activity.startedAt,
    Date.now(),
  );
  await db.runAsync(
    `UPDATE activities SET distance_meters = ?, elapsed_seconds = ?, updated_at = ? WHERE id = ?`,
    activity.distanceMeters,
    activity.elapsedSeconds,
    Date.now(),
    activity.id,
  );
}

export async function getRecentActivities(limit = 20): Promise<Activity[]> {
  return getActivityHistoryPaginated(limit, 0);
}

const FOREIGN_KEY_RETRY_DELAYS_MS = [100, 250, 500];

/**
 * Persists a point. The activity row is created asynchronously right after a run starts, so the
 * first points can briefly race it and hit a foreign-key error; retry a few times before failing.
 */
export async function appendGPSPoint(activityId: string, point: GPSPoint): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await insertPoint(activityId, point);
      return;
    } catch (error: unknown) {
      const message = typeof error === 'object' && error !== null && 'message' in error ? String((error as { message: unknown }).message) : String(error);
      const retryable = /foreign key/i.test(message);
      if (!retryable || attempt >= FOREIGN_KEY_RETRY_DELAYS_MS.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, FOREIGN_KEY_RETRY_DELAYS_MS[attempt]));
    }
  }
}

export type ActivityTotals = { count: number; distanceMeters: number; elapsedSeconds: number; longestDistanceMeters: number };

/** All-time totals computed in SQL, so they never depend on how many rows the UI has loaded. */
export async function getActivityTotals(userId?: string): Promise<ActivityTotals> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number; distance: number; seconds: number; longest: number }>(
    `SELECT COUNT(*) AS count, COALESCE(SUM(distance_meters), 0) AS distance,
            COALESCE(SUM(elapsed_seconds), 0) AS seconds, COALESCE(MAX(distance_meters), 0) AS longest
     FROM activities WHERE status = 'completed' ${userId ? 'AND (user_id = ? OR user_id IS NULL)' : ''}`,
    ...(userId ? [userId] : []),
  );
  return {
    count: row?.count ?? 0,
    distanceMeters: row?.distance ?? 0,
    elapsedSeconds: row?.seconds ?? 0,
    longestDistanceMeters: row?.longest ?? 0,
  };
}

/**
 * Completed activities whose local calendar date (the one recorded when the run started,
 * not the one the device happens to be in now) is within [startDate, endDate], inclusive.
 */
export async function getActivitiesForLocalDates(startDate: string, endDate: string, userId?: string): Promise<DatabaseActivity[]> {
  const dayMs = 24 * 60 * 60 * 1000;
  const lower = new Date(`${startDate}T00:00:00Z`).getTime() - 2 * dayMs;
  const upper = new Date(`${endDate}T00:00:00Z`).getTime() + 3 * dayMs;
  const candidates = await getActivitiesByDateRange(lower, upper, userId);
  return candidates.filter((activity) => {
    const date = activity.localDate ?? toLocalDateString(activity.startedAt);
    return date >= startDate && date <= endDate;
  });
}

/**
 * Runs killed while recording (app swipe-away, crash, battery) stay 'recording'/'paused' forever and
 * never reach the feed. Rebuild them from their saved GPS points; discard those with no real route.
 */
export async function recoverInterruptedActivities(options: { excludeId?: string | null; staleAfterMs?: number; now?: number } = {}): Promise<{ recovered: string[]; discarded: string[] }> {
  const { excludeId = null, staleAfterMs = 120_000, now = Date.now() } = options;
  const db = await getDatabase();
  const result = { recovered: [] as string[], discarded: [] as string[] };
  for (const candidate of await getRecoverableActivities()) {
    if (candidate.id === excludeId || now - candidate.updatedAt < staleAfterMs) continue;
    const route = await getRouteByActivityId(candidate.id);
    const points: GPSPoint[] = route.map((point) => ({
      latitude: point.latitude,
      longitude: point.longitude,
      timestamp: point.timestamp,
      altitude: point.altitude,
      accuracy: point.accuracy,
      speed: point.speed,
      heading: point.heading,
      segmentNumber: point.segmentNumber,
    }));
    const distanceMeters = computeRouteDistance(points);
    if (points.length < 2 || distanceMeters < 10) {
      await discardActivity(candidate.id);
      result.discarded.push(candidate.id);
      continue;
    }
    const pauses = await db.getAllAsync<{ paused_at: number; resumed_at: number | null }>(
      'SELECT paused_at, resumed_at FROM activity_pause_intervals WHERE activity_id = ?',
      candidate.id,
    );
    const openPause = pauses.find((pause) => pause.resumed_at == null);
    const endedAt = Math.max(points[points.length - 1].timestamp, candidate.startedAt);
    const effectiveEnd = openPause ? Math.max(openPause.paused_at, candidate.startedAt) : endedAt;
    const pausedMs = pauses.reduce((total, pause) => total + (pause.resumed_at != null ? Math.max(0, pause.resumed_at - pause.paused_at) : 0), 0);
    const elapsedSeconds = Math.max(0, (effectiveEnd - candidate.startedAt - pausedMs) / 1000);
    await saveActivity({
      id: candidate.id,
      sportType: candidate.sportType === 'ride' ? 'ride' : 'running',
      startedAt: candidate.startedAt,
      endedAt: effectiveEnd,
      distanceMeters,
      elapsedSeconds,
      status: 'finished',
      points,
    }, effectiveEnd);
    result.recovered.push(candidate.id);
  }
  return result;
}

/** Totals for one activity type, so pace-based and speed-based activities are never blended into one average. */
export async function getActivityTotalsByType(userId?: string): Promise<Record<ActivityTypeId, ActivityTotals>> {
  const db = await getDatabase();
  const result = {} as Record<ActivityTypeId, ActivityTotals>;
  for (const id of Object.keys(ACTIVITY_TYPES) as ActivityTypeId[]) {
    const row = await db.getFirstAsync<{ count: number; distance: number; seconds: number; longest: number }>(
      `SELECT COUNT(*) AS count, COALESCE(SUM(distance_meters), 0) AS distance,
              COALESCE(SUM(moving_seconds), 0) AS seconds, COALESCE(MAX(distance_meters), 0) AS longest
       FROM activities WHERE status = 'completed' AND sport_type = ? ${userId ? 'AND (user_id = ? OR user_id IS NULL)' : ''}`,
      id,
      ...(userId ? [userId] : []),
    );
    result[id] = {
      count: row?.count ?? 0,
      distanceMeters: row?.distance ?? 0,
      elapsedSeconds: row?.seconds ?? 0,
      longestDistanceMeters: row?.longest ?? 0,
    };
  }
  return result;
}

/** Distinct local dates that have at least one completed activity (for streaks). */
export async function getActiveLocalDates(userId?: string): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ started_at: number; local_date: string | null }>(
    `SELECT started_at, local_date FROM activities WHERE status = 'completed' ${userId ? 'AND (user_id = ? OR user_id IS NULL)' : ''}`,
    ...(userId ? [userId] : []),
  );
  return [...new Set(rows.map((row) => row.local_date ?? toLocalDateString(row.started_at)))];
}

// ---------------------------------------------------------------------------
// Likes, comments, place names
// ---------------------------------------------------------------------------

export async function setActivityLiked(id: string, liked: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE activities SET liked = ?, updated_at = ? WHERE id = ?', liked ? 1 : 0, Date.now(), id);
}

export type ActivityComment = { id: string; activityId: string; body: string; createdAt: number };

export async function addComment(activityId: string, body: string): Promise<ActivityComment> {
  const text = body.trim();
  if (!text) throw new Error('Comment is empty.');
  const db = await getDatabase();
  const comment = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, activityId, body: text.slice(0, 500), createdAt: Date.now() };
  await db.runAsync('INSERT INTO activity_comments (id, activity_id, body, created_at) VALUES (?, ?, ?, ?)', comment.id, activityId, comment.body, comment.createdAt);
  return comment;
}

export async function getComments(activityId: string): Promise<ActivityComment[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string; activity_id: string; body: string; created_at: number }>(
    'SELECT * FROM activity_comments WHERE activity_id = ? ORDER BY created_at ASC',
    activityId,
  );
  return rows.map((row) => ({ id: row.id, activityId: row.activity_id, body: row.body, createdAt: row.created_at }));
}

export async function deleteComment(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM activity_comments WHERE id = ?', id);
}

/** Stores the resolved place; an empty string records "looked, found nothing" so it is not asked again. */
export async function setPlaceName(id: string, placeName: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE activities SET place_name = ? WHERE id = ?', placeName, id);
}

// ---------------------------------------------------------------------------
// Achievements and personal bests
// ---------------------------------------------------------------------------

const toType = (sport: string): 'ride' | 'running' => (sport === 'ride' ? 'ride' : 'running');

/**
 * Recomputes every achievement from the stored metrics, in date order. Cheap (one query, no GPS points) and
 * idempotent, so it runs after every save, delete and backfill instead of trying to patch records incrementally.
 */
export async function rebuildAchievements(): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ActivityRow>("SELECT * FROM activities WHERE status = 'completed'");
  const inputs: AchievementInput[] = rows.map((row) => ({
    id: row.id,
    sportType: toType(row.sport_type),
    startedAt: row.started_at,
    localDate: row.local_date ?? toLocalDateString(row.started_at),
    distanceMeters: row.distance_meters,
    maxSpeedMps: row.max_speed_mps,
    elevationGainMeters: row.elevation_gain_meters,
    best1kSeconds: row.best_1k_seconds,
    best5kSeconds: row.best_5k_seconds,
    best10kSeconds: row.best_10k_seconds,
  }));
  const timeline = buildAchievementTimeline(inputs);
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM activity_achievements');
    for (const [activityId, earned] of timeline) {
      for (const item of earned) {
        await db.runAsync(
          'INSERT INTO activity_achievements (id, activity_id, kind, value, previous_value, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          `${activityId}:${item.kind}`, activityId, item.kind, item.value, item.previous, now,
        );
      }
    }
  });
}

export async function getAchievementsByActivity(): Promise<Record<string, Achievement[]>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ activity_id: string; kind: Achievement['kind']; value: number; previous_value: number | null }>(
    'SELECT activity_id, kind, value, previous_value FROM activity_achievements',
  );
  const result: Record<string, Achievement[]> = {};
  for (const row of rows) (result[row.activity_id] ??= []).push({ kind: row.kind, value: row.value, previous: row.previous_value });
  return result;
}

export type PersonalBest = { kind: Achievement['kind']; value: number; activityId: string; startedAt: number };

const BEST_COLUMN: Partial<Record<Achievement['kind'], { column: string; order: 'ASC' | 'DESC' }>> = {
  fastest_10k: { column: 'best_10k_seconds', order: 'ASC' },
  fastest_5k: { column: 'best_5k_seconds', order: 'ASC' },
  fastest_1k: { column: 'best_1k_seconds', order: 'ASC' },
  longest: { column: 'distance_meters', order: 'DESC' },
  top_speed: { column: 'max_speed_mps', order: 'DESC' },
  elevation: { column: 'elevation_gain_meters', order: 'DESC' },
};

/** Current personal bests for one type, using the same rules (and minimums) as the achievements. */
export async function getPersonalBests(sportType: 'running' | 'ride'): Promise<PersonalBest[]> {
  const db = await getDatabase();
  const typeFilter = sportType === 'ride' ? "sport_type = 'ride'" : "sport_type != 'ride'";
  const result: PersonalBest[] = [];
  for (const rule of RULES[sportType]) {
    const column = BEST_COLUMN[rule.kind];
    if (!column) continue;
    const row = await db.getFirstAsync<{ id: string; started_at: number; value: number }>(
      `SELECT id, started_at, ${column.column} AS value FROM activities
       WHERE status = 'completed' AND ${typeFilter} AND ${column.column} IS NOT NULL AND ${column.column} > 0
       ${rule.minValue > 0 ? `AND ${column.column} >= ${rule.minValue}` : ''}
       ORDER BY ${column.column} ${column.order}, started_at ASC LIMIT 1`,
    );
    if (row) result.push({ kind: rule.kind, value: row.value, activityId: row.id, startedAt: row.started_at });
  }
  return result;
}

/**
 * Fills in the derived data (window bests, route preview) for activities saved before migration 005, one at a
 * time so the UI stays responsive, then rebuilds achievements. Idempotent; returns how many rows it updated.
 */
export async function backfillDerivedData(options: { limit?: number; yieldMs?: number } = {}): Promise<number> {
  const { limit = 50, yieldMs = 0 } = options;
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string }>(
    "SELECT id FROM activities WHERE status = 'completed' AND metrics_version < 1 ORDER BY started_at DESC LIMIT ?",
    limit,
  );
  let updated = 0;
  for (const { id } of rows) {
    const route = await getRouteByActivityId(id);
    const points: GPSPoint[] = route.map((point) => ({
      latitude: point.latitude, longitude: point.longitude, timestamp: point.timestamp,
      altitude: point.altitude, accuracy: point.accuracy, speed: point.speed, heading: point.heading, segmentNumber: point.segmentNumber,
    }));
    const windows = computeWindowBests(points);
    await db.runAsync(
      'UPDATE activities SET best_1k_seconds = ?, best_5k_seconds = ?, best_10k_seconds = ?, route_preview = ?, metrics_version = 1 WHERE id = ?',
      windows.best1kSeconds, windows.best5kSeconds, windows.best10kSeconds, serializeRoutePreview(points), id,
    );
    updated += 1;
    if (yieldMs >= 0) await new Promise((resolve) => setTimeout(resolve, yieldMs));
  }
  await rebuildAchievements();
  return updated;
}
