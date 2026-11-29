import { describe, expect, it } from 'vitest';
import { PageQuery, ProblemDetails, ReadinessResponse, Uuid, pageOf } from './index';

describe('contracts', () => {
  it('validates uuids', () => {
    expect(Uuid.safeParse('0190a8c0-6d3a-7c1e-9b44-3f2f2c9d1a11').success).toBe(true);
    expect(Uuid.safeParse('not-a-uuid').success).toBe(false);
    expect(Uuid.safeParse("1' OR '1'='1").success).toBe(false);
  });

  it('page queries default and cap the limit, and reject unknown fields', () => {
    expect(PageQuery.parse({})).toEqual({ limit: 30 });
    expect(PageQuery.parse({ limit: '50' }).limit).toBe(50);
    expect(PageQuery.safeParse({ limit: 101 }).success).toBe(false);
    expect(PageQuery.safeParse({ limit: 0 }).success).toBe(false);
    expect(PageQuery.safeParse({ offset: 5 }).success).toBe(false); // keyset only: no OFFSET paging
  });

  it('page responses carry a cursor or null', () => {
    const Page = pageOf(Uuid);
    expect(Page.safeParse({ items: [], nextCursor: null }).success).toBe(true);
    expect(Page.safeParse({ items: [], nextCursor: null, total: 3 }).success).toBe(false);
  });

  it('problem details never allow extra fields (nothing internal can leak through the schema)', () => {
    const base = {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      code: 'not_found',
      requestId: 'r1',
    };
    expect(ProblemDetails.safeParse(base).success).toBe(true);
    expect(ProblemDetails.safeParse({ ...base, stack: 'at foo' }).success).toBe(false);
    expect(ProblemDetails.safeParse({ ...base, status: 200 }).success).toBe(false);
  });

  it('readiness reports the state of each dependency', () => {
    expect(
      ReadinessResponse.safeParse({ status: 'ready', checks: { database: 'up' } }).success,
    ).toBe(true);
    expect(ReadinessResponse.safeParse({ status: 'ok', checks: { database: 'up' } }).success).toBe(
      false,
    );
  });
});
