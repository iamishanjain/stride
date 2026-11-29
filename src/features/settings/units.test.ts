import { KM_PER_MILE, distanceValue, formatDistance, formatDistanceWithUnit, formatPace, formatSpeed, metersFromUnit, paceUnit, speedUnit, splitMeters, distanceUnit } from './units';
import { DEFAULT_SETTINGS, parseSettings } from './settingsModel';

describe('units', () => {
  it('converts distance both ways', () => {
    expect(formatDistance(5000, 'metric')).toBe('5.00');
    expect(formatDistance(5000, 'imperial')).toBe('3.11');
    expect(formatDistanceWithUnit(1609.344, 'imperial')).toBe('1.00 mi');
    expect(distanceValue(42_195, 'imperial')).toBeCloseTo(26.219, 3);
    expect(metersFromUnit(10, 'metric')).toBe(10_000);
    expect(metersFromUnit(1, 'imperial')).toBeCloseTo(1609.344, 6);
    expect(distanceUnit('imperial')).toBe('mi');
  });

  it('round-trips metres through the unit', () => {
    for (const sys of ['metric', 'imperial'] as const) expect(metersFromUnit(distanceValue(12_345, sys), sys)).toBeCloseTo(12_345, 6);
  });

  it('converts pace: a mile takes 1.609 times as long as a kilometre', () => {
    expect(formatPace(300, 'metric')).toBe('5:00');
    expect(formatPace(300, 'imperial')).toBe('8:03'); // 300 × 1.609344 = 482.8 s
    expect(formatPace(373.6, 'imperial')).toBe('10:01');
    expect(formatPace(null, 'imperial')).toBe('--:--');
    expect(formatPace(NaN, 'metric')).toBe('--:--');
    expect(paceUnit('imperial')).toBe('/mi');
  });

  it('converts speed and guards bad values', () => {
    expect(formatSpeed(10, 'metric')).toBe('36.0');
    expect(formatSpeed(10, 'imperial')).toBe('22.4');
    expect(formatSpeed(10, 'metric', 0)).toBe('36');
    expect(formatSpeed(null, 'metric')).toBe('--');
    expect(formatSpeed(-1, 'imperial')).toBe('--');
    expect(speedUnit('imperial')).toBe('mph');
  });

  it('splits by kilometre or mile; invalid distances show zero', () => {
    expect(splitMeters('metric')).toBe(1000);
    expect(splitMeters('imperial')).toBeCloseTo(KM_PER_MILE * 1000, 6);
    expect(formatDistance(NaN, 'metric')).toBe('0.00');
    expect(formatDistance(-50, 'imperial')).toBe('0.00');
  });
});

describe('parseSettings', () => {
  it('uses defaults for nothing, garbage or old blobs', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"units":"parsecs","theme":"neon","goals":{"running":{"metric":"x","target":-3}}}')).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps valid values and fills the rest', () => {
    const s = parseSettings('{"units":"imperial","theme":"dark","audioCues":true,"haptics":false,"goals":{"ride":{"metric":"time","target":120}}}');
    expect(s).toMatchObject({ units: 'imperial', theme: 'dark', audioCues: true, haptics: false, onboardingDone: false });
    expect(s.goals).toEqual({ running: null, ride: { metric: 'time', target: 120 } });
  });
});
