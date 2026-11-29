import { computeStreak, previousLocalDate } from './streak';

describe('computeStreak', () => {
  it('counts consecutive days ending today', () => {
    expect(computeStreak(['2026-06-01', '2026-05-31', '2026-05-30', '2026-05-27'], '2026-06-01')).toBe(3);
  });
  it('stays alive when today has no activity yet', () => {
    expect(computeStreak(['2026-05-31', '2026-05-30'], '2026-06-01')).toBe(2);
  });
  it('is broken by a missed day', () => {
    expect(computeStreak(['2026-05-29'], '2026-06-01')).toBe(0);
    expect(computeStreak([], '2026-06-01')).toBe(0);
  });
  it('counts a day once however many activities it had, and crosses month and year ends', () => {
    expect(computeStreak(['2026-01-01', '2025-12-31', '2025-12-30'], '2026-01-01')).toBe(3);
    expect(previousLocalDate('2026-03-01')).toBe('2026-02-28');
  });
  it('is DST safe', () => {
    expect(previousLocalDate('2026-03-09')).toBe('2026-03-08');
    expect(previousLocalDate('2026-03-08')).toBe('2026-03-07');
    expect(previousLocalDate('2026-11-02')).toBe('2026-11-01');
    expect(previousLocalDate('2026-11-01')).toBe('2026-10-31');
  });
});
