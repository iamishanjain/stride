import type { ReadinessResponse } from '@stride/contracts';
import type { DatabaseHealth } from '../../platform/db/database';

/** Liveness says "the process is up"; readiness says "it can do useful work" (the database answers in time). */
export class HealthService {
  constructor(
    private readonly database: DatabaseHealth,
    private readonly timeoutMs: number,
  ) {}

  async readiness(): Promise<ReadinessResponse> {
    const database = await this.withTimeout(this.database.ping())
      .then(() => 'up' as const)
      .catch(() => 'down' as const);
    return { status: database === 'up' ? 'ready' : 'unavailable', checks: { database } };
  }

  private async withTimeout(work: Promise<void>): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error('timeout'));
      }, this.timeoutMs);
    });
    try {
      await Promise.race([work, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
