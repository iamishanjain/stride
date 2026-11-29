import { getWeekDates, sumDistanceByLocalDate } from './week';
import { toLocalDateString } from '../../../database/utils/databaseUtils';

// jest.global-setup.js pins TZ to America/New_York, which observes DST.
describe('time zone setup', () => {
  it('runs in a DST-observing zone', () => {
    expect(new Date(2026, 0, 15).getTimezoneOffset()).toBe(300);
    expect(new Date(2026, 6, 15).getTimezoneOffset()).toBe(240);
  });
});

describe('getWeekDates', () => {
  it('returns Monday-first weeks', () => {
    expect(getWeekDates(new Date(2026, 5, 3), 1)).toEqual([
      '2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07',
    ]);
  });

  it('puts Sunday at the end of a Monday-first week and at the start of a Sunday-first week', () => {
    const sunday = new Date(2026, 5, 7);
    expect(getWeekDates(sunday, 1)[0]).toBe('2026-06-01');
    expect(getWeekDates(sunday, 0)[0]).toBe('2026-06-07');
  });

  it('stays correct across the autumn DST change (a 25 hour day)', () => {
    // 2026-11-01 is the day clocks go back in New York.
    const week = getWeekDates(new Date(2026, 10, 2), 1);
    expect(week).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
    expect(getWeekDates(new Date(2026, 10, 1), 1)).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
  });

  it('stays correct across the spring DST change (a 23 hour day) and year boundaries', () => {
    expect(getWeekDates(new Date(2026, 2, 8), 0)).toEqual(['2026-03-08', '2026-03-09', '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14']);
    expect(getWeekDates(new Date(2026, 0, 1), 1)).toEqual(['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']);
  });

  it('always returns 7 distinct consecutive dates for every day of a DST week', () => {
    for (let day = 25; day <= 31; day += 1) {
      const week = getWeekDates(new Date(2026, 9, day), 1);
      expect(new Set(week).size).toBe(7);
    }
  });
});

describe('local dates and day buckets', () => {
  it('uses the local calendar day, not UTC', () => {
    // 23:50 on 31 May in New York is already 1 June in UTC.
    const lateRun = new Date(2026, 4, 31, 23, 50).getTime();
    expect(new Date(lateRun).toISOString().slice(0, 10)).toBe('2026-06-01');
    expect(toLocalDateString(lateRun)).toBe('2026-05-31');
    const earlyRun = new Date(2026, 5, 1, 0, 10).getTime();
    expect(toLocalDateString(earlyRun)).toBe('2026-06-01');
  });

  it('buckets distance by local date, preferring the date recorded at the start of the run', () => {
    const totals = sumDistanceByLocalDate([
      { startedAt: new Date(2026, 4, 31, 23, 50).getTime(), localDate: null, distanceMeters: 1000 },
      { startedAt: new Date(2026, 5, 1, 0, 10).getTime(), localDate: null, distanceMeters: 2000 },
      { startedAt: new Date(2026, 5, 1, 7, 0).getTime(), localDate: '2026-06-01', distanceMeters: 500 },
      // recorded in another time zone: keep the date it was recorded on, whatever the device says now
      { startedAt: new Date(2026, 5, 1, 7, 0).getTime(), localDate: '2026-05-31', distanceMeters: 700 },
    ]);
    expect(totals).toEqual({ '2026-05-31': 1700, '2026-06-01': 2500 });
  });
});

describe('sumDistanceByLocalDate by type', () => {
  const rows = [
    { startedAt: 0, localDate: '2026-06-01', distanceMeters: 5000, sportType: 'running' },
    { startedAt: 0, localDate: '2026-06-01', distanceMeters: 20000, sportType: 'ride' },
    { startedAt: 0, localDate: '2026-06-02', distanceMeters: 1000 },
  ];
  it('separates rides from runs and treats untyped legacy rows as runs', () => {
    expect(sumDistanceByLocalDate(rows, 'running')).toEqual({ '2026-06-01': 5000, '2026-06-02': 1000 });
    expect(sumDistanceByLocalDate(rows, 'ride')).toEqual({ '2026-06-01': 20000 });
    expect(sumDistanceByLocalDate(rows)).toEqual({ '2026-06-01': 25000, '2026-06-02': 1000 });
  });
});
