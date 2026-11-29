import { ACTIVITY_TYPES } from '../../tracking/config/activityTypes';
import { Activity } from '../../tracking/types/tracking.types';
import { rideWithRedLight, straightLine } from '../../tracking/__fixtures__/tracks';
import { RATIOS, buildShareStats, canvasSize, statSetsFor, templateAvailability } from './layout';

const run: Activity = { id: 'r', sportType: 'running', startedAt: 0, distanceMeters: 5000, elapsedSeconds: 1500, status: 'finished', points: straightLine(500, 3) };
const rideData = rideWithRedLight();
const ride: Activity = { id: 'x', sportType: 'ride', startedAt: 0, distanceMeters: rideData.distanceMeters, elapsedSeconds: 160, status: 'finished', points: rideData.points };

describe('share stats', () => {
  it('runs offer pace-based sets and rides speed-based sets', () => {
    expect(statSetsFor(run).map((s) => s.label)).toEqual(['Distance · Time · Pace', 'Distance · Time · Elevation']);
    expect(statSetsFor(ride).map((s) => s.label)).toEqual(['Distance · Time · Speed', 'Distance · Avg · Max speed']);
  });

  it('formats run stats', () => {
    expect(buildShareStats(run, 'summary')).toEqual([
      { label: 'Distance', value: '5.00 km' },
      { label: 'Time', value: '25:00' },
      { label: 'Pace', value: '5:00 /km' },
    ]);
    expect(buildShareStats(run, 'detail')[2].label).toBe('Elevation');
  });

  it('ride stats are speeds computed from moving time, never pace', () => {
    const summary = buildShareStats(ride, 'summary');
    expect(summary.map((s) => s.label)).toEqual(['Distance', 'Moving time', 'Avg speed']);
    expect(summary[2].value).toMatch(/km\/h$/);
    expect(summary.some((s) => s.value.includes('/km'))).toBe(false);
    const detail = buildShareStats(ride, 'detail');
    expect(detail.map((s) => s.label)).toEqual(['Distance', 'Avg speed', 'Max speed']);
    expect(detail[2].value).toBe('43.2 km/h');
  });
});

describe('canvas and availability', () => {
  it('fits each ratio inside the available area', () => {
    for (const ratio of RATIOS) {
      const size = canvasSize(ratio.id, 360, 640);
      expect(size.width).toBeLessThanOrEqual(360);
      expect(size.height).toBeLessThanOrEqual(640);
      expect(Math.abs(size.width / size.height - ratio.width / ratio.height)).toBeLessThan(0.02);
    }
    expect(canvasSize('story', 360, 640)).toEqual({ width: 360, height: 640 });
  });

  it('disables map and route templates without a GPS route, keeps photo and stats', () => {
    const none = templateAvailability(0);
    expect(none.map.available).toBe(false);
    expect(none.route.available).toBe(false);
    expect(none.map.reason).toMatch(/no GPS route/);
    expect(none.photo.available && none.stats.available).toBe(true);
    expect(templateAvailability(1).route.available).toBe(false);
    expect(templateAvailability(2).map.available).toBe(true);
  });

  it('ride config really is the speed type the stat sets key off', () => {
    expect(ACTIVITY_TYPES.ride.primaryMetric).toBe('speed');
  });
});
