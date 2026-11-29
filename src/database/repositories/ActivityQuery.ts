import { getDatabase } from '../database';
import { Activity } from '../../features/tracking/types/tracking.types';
import { DISTANCE_BANDS, FeedPage, FeedQuery } from '../../features/activities/types/feedQuery';
import { ActivityRow, HISTORY_SELECT, toUiActivity } from './ActivityRepository';

export type SqlFilter = { where: string; params: (string | number)[] };

/** Escapes `%`, `_` and the escape character so user text is matched literally by LIKE. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/** The activity's local date: the stored one, or derived from the start time on the device's time zone for old rows. */
const LOCAL_DATE = "COALESCE(local_date, strftime('%Y-%m-%d', started_at / 1000, 'unixepoch', 'localtime'))";

/**
 * "Morning Run" like the UI shows when the user has not named the activity (same hour bands as `partOfDay`),
 * so searching "morning" finds unnamed morning activities too.
 */
const GENERATED_TITLE = `(CASE
  WHEN CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) BETWEEN 5 AND 11 THEN 'Morning'
  WHEN CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) BETWEEN 12 AND 16 THEN 'Afternoon'
  WHEN CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) BETWEEN 17 AND 20 THEN 'Evening'
  ELSE 'Night' END) || ' ' || (CASE WHEN sport_type = 'ride' THEN 'Ride' ELSE 'Run' END)`;

/**
 * The WHERE clause for a feed query. Pure (no database), so it is unit-tested directly. Everything user-supplied is a
 * bound parameter; nothing is ever concatenated into the SQL.
 */
export function buildFilterSql(query: Pick<FeedQuery, 'query' | 'type' | 'month' | 'distance' | 'localDate' | 'ids'>, userId?: string): SqlFilter {
  const clauses = ["status = 'completed'"];
  const params: (string | number)[] = [];

  if (userId) {
    clauses.push('(user_id = ? OR user_id IS NULL)');
    params.push(userId);
  }
  if (query.type === 'ride') clauses.push("sport_type = 'ride'");
  else if (query.type === 'running') clauses.push("sport_type != 'ride'"); // legacy rows with other or no type are runs
  if (query.month) {
    clauses.push(`${LOCAL_DATE} LIKE ? ESCAPE '\\'`);
    params.push(`${escapeLike(query.month)}-%`);
  }
  if (query.localDate) {
    clauses.push(`${LOCAL_DATE} = ?`);
    params.push(query.localDate);
  }
  if (query.distance !== 'any') {
    const band = DISTANCE_BANDS[query.distance];
    clauses.push('distance_meters >= ?');
    params.push(band.min);
    if (Number.isFinite(band.max)) {
      clauses.push('distance_meters < ?');
      params.push(band.max);
    }
  }
  if (query.ids?.length) {
    clauses.push(`id IN (${query.ids.map(() => '?').join(', ')})`);
    params.push(...query.ids);
  }
  const text = query.query.trim();
  if (text) {
    const like = `%${escapeLike(text)}%`;
    clauses.push(`(COALESCE(NULLIF(TRIM(title), ''), ${GENERATED_TITLE}) LIKE ? ESCAPE '\\' OR COALESCE(place_name, '') LIKE ? ESCAPE '\\' OR COALESCE(notes, '') LIKE ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  return { where: clauses.join(' AND '), params };
}

/** One page of activities (newest first) plus the total number of matches. */
export async function queryActivities(query: FeedQuery, userId?: string): Promise<FeedPage<Activity>> {
  const db = await getDatabase();
  const { where, params } = buildFilterSql(query, userId);
  const limit = Math.max(1, Math.min(200, Math.floor(query.limit)));
  const offset = Math.max(0, Math.floor(query.offset));
  const rows = await db.getAllAsync<ActivityRow>(
    `${HISTORY_SELECT} WHERE ${where} ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?`,
    ...params, limit, offset,
  );
  const count = await db.getFirstAsync<{ total: number }>(`SELECT COUNT(*) AS total FROM activities WHERE ${where}`, ...params);
  return { items: await Promise.all(rows.map((row) => toUiActivity(db, row))), total: count?.total ?? 0 };
}

/** Months (`YYYY-MM`) that have completed activities, newest first, for the month chips. */
export async function listActivityMonths(userId?: string): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ month: string }>(
    `SELECT DISTINCT substr(${LOCAL_DATE}, 1, 7) AS month FROM activities WHERE status = 'completed' ${userId ? 'AND (user_id = ? OR user_id IS NULL)' : ''} ORDER BY month DESC`,
    ...(userId ? [userId] : []),
  );
  return rows.map((row) => row.month);
}
