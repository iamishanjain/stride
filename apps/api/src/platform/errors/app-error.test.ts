import { describe, expect, it } from 'vitest';
import { ProblemDetails } from '@stride/contracts';
import {
  ConflictError,
  ForbiddenError,
  InternalError,
  NotFoundError,
  ValidationError,
  toProblem,
} from './app-error';

describe('toProblem', () => {
  it('produces a body that matches the shared contract exactly', () => {
    for (const error of [
      new NotFoundError(),
      new ForbiddenError('nope'),
      new ConflictError(),
      new InternalError(),
    ]) {
      expect(ProblemDetails.safeParse(toProblem(error, 'req-12345678')).success).toBe(true);
    }
  });

  it('includes field issues for validation errors and omits absent fields', () => {
    const problem = toProblem(
      new ValidationError(undefined, [{ path: 'limit', message: 'too big' }]),
      'req-12345678',
    );
    expect(problem.errors).toEqual([{ path: 'limit', message: 'too big' }]);
    expect(toProblem(new NotFoundError(), 'req-12345678')).not.toHaveProperty('detail');
  });

  it('never exposes the internal message of an error', () => {
    const problem = toProblem(new InternalError(), 'req-12345678');
    expect(JSON.stringify(problem)).not.toMatch(/InternalError|stack|at /);
  });
});
