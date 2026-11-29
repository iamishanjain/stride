import * as SQLite from 'expo-sqlite';
import { runMigrations } from './migrations/runner';

let database: SQLite.SQLiteDatabase | null = null;
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (database) return database;
  if (!databasePromise) {
    databasePromise = (async () => {
      const nextDatabase = await SQLite.openDatabaseAsync('stride.db');
      await nextDatabase.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
      await runMigrations(nextDatabase);
      database = nextDatabase;
      return nextDatabase;
    })().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

export async function closeDatabase(): Promise<void> {
  if (database) {
    await database.closeAsync();
  }
  database = null;
  databasePromise = null;
}
