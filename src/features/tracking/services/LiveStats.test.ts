import { ACTIVITY_TYPES } from '../config/activityTypes';
import { buildLiveStats } from './LiveStats';

const base = { distanceMeters: 5000, elapsedSeconds: 1500, movingSeconds: 1200, maxSpeedMps: 20, currentSpeedMps: 10, stopCount: 2, autoPaused: false };

describe('buildLiveStats', () => {
  it('leads with distance for pace-based types', () => {
    const stats = buildLiveStats(ACTIVITY_TYPES.running, base);
    expect(stats.hero).toEqual({ label: 'Distance', unit: 'km', value: '5.00' });
    expect(stats.cells.map((c) => c.value)).toEqual(['25:00', '5:00', '12.0']);
  });

  it('leads with current speed for speed-based types and uses moving time for the average', () => {
    const stats = buildLiveStats(ACTIVITY_TYPES.ride, base);
    expect(stats.hero.value).toBe('36');
    expect(stats.cells.find((c) => c.label === 'Avg speed km/h')?.value).toBe('15.0'); // 5000 m / 1200 s
    expect(stats.cells.find((c) => c.label === 'Max speed km/h')?.value).toBe('72.0');
    expect(stats.cells.find((c) => c.label === 'Stops')?.value).toBe('2');
  });

  it('shows 0 km/h while auto-paused and -- before any speed is known', () => {
    expect(buildLiveStats(ACTIVITY_TYPES.ride, { ...base, autoPaused: true }).hero.value).toBe('0');
    expect(buildLiveStats(ACTIVITY_TYPES.ride, { ...base, currentSpeedMps: null }).hero.value).toBe('--');
  });
});
