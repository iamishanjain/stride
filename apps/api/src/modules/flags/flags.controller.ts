import type { Request, Response } from 'express';
import type { UpdateFlagRequest } from '@stride/contracts';
import { getPrincipal } from '../../platform/http/principal';
import { UnauthorizedError } from '../../platform/errors/app-error';
import type { FlagService } from './flag.service';
import { flagContextFor } from './require-flag';

export class FlagsController {
  constructor(private readonly flags: FlagService) {}

  /** Public: the flags the apps may see, decided for this caller. */
  forClient = async (req: Request, res: Response): Promise<void> => {
    res.json(await this.flags.forClient(flagContextFor(req, res)));
  };

  listForAdmin = async (_req: Request, res: Response): Promise<void> => {
    res.json({ flags: await this.flags.listForAdmin() });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const principal = getPrincipal(res);
    if (!principal) throw new UnauthorizedError();
    const { reason, ...rules } = req.body as UpdateFlagRequest;
    const key = String(req.params.key);
    await this.flags.update(
      key,
      rules,
      { userId: principal.userId, role: principal.role },
      reason,
      {
        ip: req.ip,
        userAgent: req.get('user-agent'),
      },
    );
    res.status(204).end();
  };
}
