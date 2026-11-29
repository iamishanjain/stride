import { buildHeatmap, heatmapRange } from './heatmap';
import { weekProgress } from './progress';

describe('weekProgress', () => {
  const rows = [{ distanceMeters: 5000, movingSeconds: 1500, elapsedSeconds: 1600 }, { distanceMeters: 7500, movingSeconds: 0, elapsedSeconds: 2400 }];
  it('measures distance in the chosen unit', () => {
    const km = weekProgress(rows, { metric: 'distance', target: 20 }, 'metric');
    expect(km.current).toBeCloseTo(12.5, 6);
    expect(km.fraction).toBeCloseTo(0.625, 6);
    expect(km.label).toBe('12.5 / 20 km');
    expect(km.reached).toBe(false);
    const mi = weekProgress(rows, { metric: 'distance', target: 10 }, 'imperial');
    expect(mi.current).toBeCloseTo(7.767, 2);
    expect(mi.unit).toBe('mi');
  });
  it('measures time with moving time, falling back to elapsed', () => {
    const t = weekProgress(rows, { metric: 'time', target: 60 }, 'metric');
    expect(t.current).toBeCloseTo(25 + 40, 6);
    expect(t.reached).toBe(true);
    expect(t.fraction).toBe(1);
    expect(t.label).toBe('65 / 60 min');
  });
  it('is empty-safe and caps the ring at full', () => {
    expect(weekProgress([], { metric: 'distance', target: 10 }, 'metric').fraction).toBe(0);
    expect(weekProgress(rows, { metric: 'distance', target: 5 }, 'metric').fraction).toBe(1);
  });
});

describe('heatmap', () => {
  const today = new Date(2026, 5, 10); // Wednesday
  it('builds Monday-first weeks ending with this week, marking the future', () => {
    const { columns } = buildHeatmap({}, today);
    expect(columns).toHaveLength(53);
    columns.forEach((c) => expect(c).toHaveLength(7));
    expect(columns[52][0].date).toBe('2026-06-08'); // Monday
    expect(columns[52][2].date).toBe('2026-06-10');
    expect(columns[52][2].inFuture).toBe(false);
    expect(columns[52][3].inFuture).toBe(true);
    expect(columns[0][0].date).toBe('2025-06-09');
  });
  it('scales levels to the busiest day and keeps zero as zero', () => {
    const { columns, max } = buildHeatmap({ '2026-06-08': 10_000, '2026-06-09': 5000, '2026-06-05': 100 }, today);
    const day = (d: string) => columns.flat().find((c) => c.date === d)!;
    expect(max).toBe(10_000);
    expect(day('2026-06-08').level).toBe(4);
    expect(day('2026-06-09').level).toBe(2);
    expect(day('2026-06-05').level).toBe(1);
    expect(day('2026-06-04').level).toBe(0);
  });
  it('has no duplicate or missing days across daylight-saving changes and the year boundary', () => {
    for (const t of [new Date(2026, 2, 12), new Date(2026, 10, 3), new Date(2026, 0, 2), new Date(2025, 11, 31)]) {
      const dates = buildHeatmap({}, t).columns.flat().map((c) => c.date);
      expect(new Set(dates).size).toBe(dates.length);
      expect(dates).toEqual([...dates].sort());
      expect(dates).toHaveLength(53 * 7);
    }
  });
  it('reports the range it covers', () => {
    expect(heatmapRange(today)).toEqual({ start: '2025-06-09', end: '2026-06-14' });
  });
});
