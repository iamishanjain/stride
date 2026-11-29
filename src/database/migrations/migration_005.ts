import type { Migration } from './index';

/**
 * Feed cards: place name, like, a simplified route preview, personal-best window times, comments and the
 * achievements table. Nothing existing changes: every new column is nullable or defaults, and
 * `metrics_version = 0` marks old rows so a background job can fill them in later.
 */
export const migration005: Migration = {
  version: 5,
  name: 'feed-cards-and-achievements',
  up: async (db) => {
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(activities)');
    const has = (name: string) => columns.some((column) => column.name === name);
    const add = async (name: string, definition: string) => {
      if (!has(name)) await db.execAsync(`ALTER TABLE activities ADD COLUMN ${name} ${definition};`);
    };
    await add('place_name', 'TEXT');
    await add('liked', 'INTEGER NOT NULL DEFAULT 0');
    await add('best_1k_seconds', 'REAL');
    await add('best_5k_seconds', 'REAL');
    await add('best_10k_seconds', 'REAL');
    await add('route_preview', 'TEXT');
    await add('metrics_version', 'INTEGER NOT NULL DEFAULT 0');
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS activity_comments (
        id TEXT PRIMARY KEY NOT NULL,
        activity_id TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY(activity_id) REFERENCES activities(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS activity_comments_activity_idx ON activity_comments(activity_id, created_at);
      CREATE TABLE IF NOT EXISTS activity_achievements (
        id TEXT PRIMARY KEY NOT NULL,
        activity_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        value REAL NOT NULL,
        previous_value REAL,
        created_at INTEGER NOT NULL,
        UNIQUE(activity_id, kind),
        FOREIGN KEY(activity_id) REFERENCES activities(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS activity_achievements_activity_idx ON activity_achievements(activity_id);
    `);
  },
};
