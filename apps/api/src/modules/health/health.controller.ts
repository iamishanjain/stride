import type { Request, Response } from 'express';
import type { HealthService } from './health.service';

export class HealthController {
  constructor(private readonly health: HealthService) {}

  liveness = (_req: Request, res: Response): void => {
    res.json({ status: 'ok' as const });
  };

  readiness = async (_req: Request, res: Response): Promise<void> => {
    const result = await this.health.readiness();
    res.status(result.status === 'ready' ? 200 : 503).json(result);
  };
}
