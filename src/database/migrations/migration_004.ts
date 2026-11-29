import type { Migration } from './index';

/**
 * Ride mode. `sport_type`, `max_speed_mps` and `moving_seconds` already exist (migration 002), so this only adds
 * what a stop-and-go vehicle needs: a stop counter and an average *moving* speed.
 * Existing rows keep sport_type = 'running' and get NULL / 0 for the new columns, so nothing
 * recorded earlier changes. Idempotent for databases that already have the columns.
 */
export const migration004: Migration = {
  version: 4,
  name: 'ride-mode',
  up: async (db) => {
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(activities)');
    const has = (name: string) => columns.some((column) => column.name === name);
    if (!has('stop_count')) await db.execAsync('ALTER TABLE activities ADD COLUMN stop_count INTEGER NOT NULL DEFAULT 0;');
    if (!has('avg_moving_speed_mps')) await db.execAsync('ALTER TABLE activities ADD COLUMN avg_moving_speed_mps REAL;');
    await db.execAsync('CREATE INDEX IF NOT EXISTS activities_sport_type_idx ON activities(sport_type, status);');
  },
};
