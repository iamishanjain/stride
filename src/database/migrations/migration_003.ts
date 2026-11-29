import type { Migration } from './index';

/**
 * Data-integrity clean-up for activities recorded before the accuracy audit:
 * - removes GPS points/splits/pauses whose activity no longer exists
 * - closes pause intervals left open on finished activities (their paused time kept growing)
 * - backfills moving_seconds and local_date where the original value is known to be derivable
 */
export const migration003: Migration = {
  version: 3,
  name: 'activity-integrity-cleanup',
  up: async (db) => {
    await db.execAsync(`
      DELETE FROM gps_points WHERE activity_id NOT IN (SELECT id FROM activities);
      DELETE FROM activity_splits WHERE activity_id NOT IN (SELECT id FROM activities);
      DELETE FROM activity_pause_intervals WHERE activity_id NOT IN (SELECT id FROM activities);

      UPDATE activity_pause_intervals SET resumed_at = MAX(
        paused_at,
        COALESCE((SELECT ended_at FROM activities a WHERE a.id = activity_pause_intervals.activity_id), paused_at)
      )
      WHERE resumed_at IS NULL
        AND activity_id IN (SELECT id FROM activities WHERE status IN ('completed', 'discarded'));

      UPDATE activities SET moving_seconds = elapsed_seconds
        WHERE status = 'completed' AND moving_seconds = 0 AND elapsed_seconds > 0;

      UPDATE activities
        SET local_date = date((started_at + timezone_offset_minutes * 60000) / 1000, 'unixepoch')
        WHERE local_date IS NULL AND timezone_offset_minutes IS NOT NULL;
    `);
  },
};
