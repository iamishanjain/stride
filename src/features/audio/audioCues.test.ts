import { buildCue, completedSplit, spokenDuration } from './audioCues';

describe('completedSplit', () => {
  it('fires once per boundary, in order', () => {
    expect(completedSplit(900, 0, 'metric')).toBeNull();
    expect(completedSplit(1000, 0, 'metric')).toBe(1);
    expect(completedSplit(1500, 1, 'metric')).toBeNull();
    expect(completedSplit(2010, 1, 'metric')).toBe(2);
  });
  it('uses miles when asked, and is safe for bad input', () => {
    expect(completedSplit(1609, 0, 'imperial')).toBeNull();
    expect(completedSplit(1609.4, 0, 'imperial')).toBe(1);
    expect(completedSplit(NaN, 0, 'metric')).toBeNull();
    expect(completedSplit(0, 0, 'metric')).toBeNull();
  });
  it('catches up if a boundary was skipped (a GPS gap)', () => expect(completedSplit(3200, 1, 'metric')).toBe(3));
});

describe('spokenDuration', () => {
  it('reads minutes and seconds in words', () => {
    expect(spokenDuration(312)).toBe('5 minutes 12 seconds');
    expect(spokenDuration(300)).toBe('5 minutes');
    expect(spokenDuration(61)).toBe('1 minute 1 second');
    expect(spokenDuration(45)).toBe('45 seconds');
  });
});

describe('buildCue', () => {
  it('runs hear pace per kilometre or per mile', () => {
    expect(buildCue({ split: 3, splitSeconds: 312, sys: 'metric', primaryMetric: 'pace' })).toBe('Kilometre 3. Pace 5 minutes 12 seconds per kilometre.');
    expect(buildCue({ split: 1, splitSeconds: 500, sys: 'imperial', primaryMetric: 'pace' })).toBe('Mile 1. Pace 8 minutes 20 seconds per mile.');
  });
  it('rides hear speed', () => {
    expect(buildCue({ split: 2, splitSeconds: 100, sys: 'metric', primaryMetric: 'speed' })).toBe('2 kilometres. Speed 36 kilometres per hour.');
    expect(buildCue({ split: 1, splitSeconds: 100, sys: 'imperial', primaryMetric: 'speed' })).toBe('1 mile. Speed 36 miles per hour.');
  });
});
