/* eslint-disable @typescript-eslint/no-require-imports */
import type * as SQLite from 'expo-sqlite';

/**
 * Minimal stand-in for expo-sqlite's async API backed by Node's built-in SQLite, so the real
 * migrations and repositories can be exercised in jest against a real SQL engine.
 */
export function createTestDatabase(): SQLite.SQLiteDatabase & { raw: { exec: (sql: string) => void } } {
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  let depth = 0;
  const adapter = {
    raw,
    async execAsync(sql: string) { raw.exec(sql); },
    async runAsync(sql: string, ...params: unknown[]) {
      const result = raw.prepare(sql).run(...params);
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
    },
    async getFirstAsync(sql: string, ...params: unknown[]) { return raw.prepare(sql).get(...params) ?? null; },
    async getAllAsync(sql: string, ...params: unknown[]) { return raw.prepare(sql).all(...params); },
    async withTransactionAsync(task: () => Promise<void>) {
      if (depth > 0) throw new Error('cannot start a transaction within a transaction');
      depth += 1;
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      } finally {
        depth -= 1;
      }
    },
  };
  return adapter as unknown as SQLite.SQLiteDatabase & { raw: { exec: (sql: string) => void } };
}
