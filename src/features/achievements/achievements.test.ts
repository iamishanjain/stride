import { loop, straightLine, T0 } from '../tracking/__fixtures__/tracks';
import { fastestWindowSeconds, computeWindowBests } from './metrics';
import { AchievementInput, bannerFor, buildAchievementTimeline } from './timeline';
import { promptsForFeed } from './prompts';
import { formatPlaceName } from './place';
import { buildFeedContexts, relativeWhen } from './feedContext';
import { formatRecord, recordLabel } from './recordsFormat';

const DAY = 86_400_000;

describe('fastestWindowSeconds', () => {
  it('is exact for a constant-speed track', () => {
    const points = straightLine(3000, 4, { intervalSeconds: 1 }); // 4 m/s
    expect(fastestWindowSeconds(points, 1000)).toBeCloseTo(250, 3);
    expect(fastestWindowSeconds(points, 2500)).toBeCloseTo(625, 3);
  });

  it('finds the fast part of a variable-pace run, not the average', () => {
    // 1 km at 3 m/s, then 1 km at 5 m/s, then 1 km at 3 m/s.
    const a = straightLine(1000, 3, { intervalSeconds: 1 });
    const b = straightLine(1000, 5, { intervalSeconds: 1, startTime: a[a.length - 1].timestamp, startEastMeters: 1000 });
    const c = straightLine(1000, 3, { intervalSeconds: 1, startTime: b[b.length - 1].timestamp, startEastMeters: 2000 });
    const points = [...a, ...b.slice(1), ...c.slice(1)];
    expect(fastestWindowSeconds(points, 1000)).toBeCloseTo(200, 0);
  });

  it('returns null when no segment is long enough', () => {
    expect(fastestWindowSeconds(straightLine(800, 4), 1000)).toBeNull();
    expect(fastestWindowSeconds([], 1000)).toBeNull();
  });

  it('never joins distance across a pause (segment break)', () => {
    const first = straightLine(600, 4, { intervalSeconds: 1 }).map((p) => ({ ...p, segmentNumber: 1 }));
    const second = straightLine(600, 4, { intervalSeconds: 1, startTime: T0 + 3_600_000, startEastMeters: 600 }).map((p) => ({ ...p, segmentNumber: 2 }));
    expect(fastestWindowSeconds([...first, ...second], 1000)).toBeNull();
    expect(fastestWindowSeconds([...first, ...second], 500)).toBeCloseTo(125, 0);
  });

  it('computes all three windows together', () => {
    const bests = computeWindowBests(straightLine(6000, 4, { intervalSeconds: 1 }));
    expect(bests.best1kSeconds).toBeCloseTo(250, 3);
    expect(bests.best5kSeconds).toBeCloseTo(1250, 3);
    expect(bests.best10kSeconds).toBeNull();
  });

  it('a lap that returns to the start still measures along the path', () => {
    const lap = loop(100, 3, { intervalSeconds: 1 });
    expect(fastestWindowSeconds(lap, 500)).toBeCloseTo(500 / 3, 0);
  });
});

const run = (id: string, day: number, over: Partial<AchievementInput> = {}): AchievementInput => ({
  id,
  sportType: 'running',
  startedAt: T0 + day * DAY,
  localDate: new Date(T0 + day * DAY).toISOString().slice(0, 10),
  distanceMeters: 5000,
  maxSpeedMps: null,
  elevationGainMeters: 0,
  best1kSeconds: 300,
  best5kSeconds: 1500,
  best10kSeconds: null,
  ...over,
});

describe('achievement timeline', () => {
  it('the first activity of a type earns only "first"', () => {
    const t = buildAchievementTimeline([run('a', 0)]);
    expect(t.get('a')!.map((x) => x.kind)).toEqual(['first']);
  });

  it('awards a record only for beating every earlier activity, ties excluded', () => {
    const t = buildAchievementTimeline([
      run('a', 0),
      run('b', 3, { best5kSeconds: 1400, best1kSeconds: 300 }),
      run('c', 6, { best5kSeconds: 1400, best1kSeconds: 290 }), // ties b on 5k, beats 1k
      run('d', 9, { best5kSeconds: 1600 }), // slower
    ]);
    expect(t.get('b')!.map((x) => x.kind)).toContain('fastest_5k');
    expect(t.get('c')!.map((x) => x.kind)).not.toContain('fastest_5k');
    expect(t.get('c')!.map((x) => x.kind)).toContain('fastest_1k');
    expect(t.get('d')!.filter((x) => x.kind.startsWith('fastest'))).toEqual([]);
    expect(t.get('b')!.find((x) => x.kind === 'fastest_5k')).toMatchObject({ value: 1400, previous: 1500 });
  });

  it('is independent of input order and compares by date, not insertion', () => {
    const items = [run('late', 9, { best5kSeconds: 1300 }), run('early', 0), run('mid', 3, { best5kSeconds: 1400 })];
    const forward = buildAchievementTimeline(items);
    const reversed = buildAchievementTimeline([...items].reverse());
    for (const id of ['late', 'early', 'mid']) expect(reversed.get(id)).toEqual(forward.get(id));
    expect(forward.get('mid')!.map((x) => x.kind)).toContain('fastest_5k');
    expect(forward.get('late')!.map((x) => x.kind)).toContain('fastest_5k');
  });

  it('ignores trivial records (longest under 1 km, tiny climbs)', () => {
    const t = buildAchievementTimeline([run('a', 0, { distanceMeters: 300 }), run('b', 3, { distanceMeters: 600 })]);
    expect(t.get('b')!.map((x) => x.kind)).not.toContain('longest');
  });

  it('runs and rides never share records', () => {
    const ride = (id: string, day: number, over: Partial<AchievementInput> = {}): AchievementInput => ({ ...run(id, day), sportType: 'ride', best1kSeconds: null, best5kSeconds: null, maxSpeedMps: 20, ...over });
    const t = buildAchievementTimeline([run('r1', 0), run('r2', 3, { distanceMeters: 9000 }), ride('b1', 6, { distanceMeters: 30_000 }), ride('b2', 9, { distanceMeters: 40_000, maxSpeedMps: 25 })]);
    expect(t.get('b1')!.map((x) => x.kind)).toEqual(['first']); // a 30 km ride is not a longest-run record
    expect(t.get('b2')!.map((x) => x.kind)).toEqual(expect.arrayContaining(['longest', 'top_speed']));
    expect(t.get('b2')!.map((x) => x.kind)).not.toContain('fastest_5k');
  });

  it('awards a streak milestone once, to the first activity of the day that reached it', () => {
    const days = [0, 1, 2, 2, 3].map((d, i) => run(`s${i}`, d, { distanceMeters: 2000, best5kSeconds: null }));
    const t = buildAchievementTimeline(days);
    expect(t.get('s2')!.map((x) => x.kind)).toContain('streak_3');
    expect(t.get('s3')!.map((x) => x.kind)).not.toContain('streak_3'); // second activity on day 2
    expect([...t.values()].flat().filter((x) => x.kind === 'streak_3')).toHaveLength(1);
  });

  it('is deterministic and idempotent', () => {
    const items = [run('a', 0), run('b', 3, { best5kSeconds: 1400 })];
    expect(buildAchievementTimeline(items)).toEqual(buildAchievementTimeline(items));
  });
});

describe('banner', () => {
  it('shows the most impressive achievement with type-aware wording', () => {
    expect(bannerFor([{ kind: 'longest', value: 1, previous: 0 }, { kind: 'fastest_5k', value: 1, previous: 2 }], 'running')?.text).toBe('Your fastest 5 km ever!');
    expect(bannerFor([{ kind: 'longest', value: 1, previous: 0 }], 'ride')?.text).toBe('Your longest ride ever!');
    expect(bannerFor([{ kind: 'top_speed', value: 1, previous: 0 }], 'ride')?.text).toBe('Your top speed yet!');
    expect(bannerFor([], 'running')).toBeNull();
  });
});

describe('prompts', () => {
  const ctx = { streak: 0, earnedRecord: false, isFirstThisWeek: false };
  it('reflects the situation and never repeats on consecutive cards', () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ id: `id-${i}`, context: i % 5 === 0 ? { ...ctx, earnedRecord: true } : ctx }));
    const lines = promptsForFeed(items);
    for (let i = 1; i < lines.length; i += 1) expect(lines[i]).not.toBe(lines[i - 1]);
    expect(promptsForFeed([{ id: 'x', context: { ...ctx, earnedRecord: true } }])[0]).toMatch(/record|books|best/i);
  });
  it('is stable for the same input', () => {
    const items = [{ id: 'a', context: ctx }, { id: 'b', context: ctx }];
    expect(promptsForFeed(items)).toEqual(promptsForFeed(items));
  });
});

describe('formatPlaceName', () => {
  it('formats City, Region without street details', () => {
    expect(formatPlaceName({ city: 'Jaipur', region: 'Rajasthan', country: 'India' })).toBe('Jaipur, Rajasthan');
    expect(formatPlaceName({ subregion: 'Jaipur Municipal Corporation', region: 'Rajasthan' })).toBe('Jaipur Municipal Corporation, Rajasthan');
    expect(formatPlaceName({ city: 'Singapore', region: 'Singapore' })).toBe('Singapore');
    expect(formatPlaceName({ region: 'Bavaria', country: 'Germany' })).toBe('Bavaria');
    expect(formatPlaceName({ country: 'Iceland' })).toBe('Iceland');
    expect(formatPlaceName({})).toBeNull();
    expect(formatPlaceName(null)).toBeNull();
  });
});


describe('feed contexts', () => {
  const at = (day: number, hour = 7) => new Date(2026, 5, 1 + day, hour, 0).getTime(); // Mon 1 Jun 2026
  it('computes the streak as it stood on each day, records, and first-of-week', () => {
    const acts = [{ id: 'a', startedAt: at(0) }, { id: 'b', startedAt: at(1) }, { id: 'c', startedAt: at(2) }, { id: 'd', startedAt: at(9) }];
    const ctx = Object.fromEntries(buildFeedContexts(acts, { b: [{ kind: 'longest', value: 1, previous: 0 }], c: [{ kind: 'streak_3', value: 3, previous: null }] }).map((c) => [c.id, c.context]));
    expect(ctx.a).toEqual({ streak: 1, earnedRecord: false, isFirstThisWeek: true });
    expect(ctx.b).toEqual({ streak: 2, earnedRecord: true, isFirstThisWeek: false });
    expect(ctx.c.streak).toBe(3);
    expect(ctx.c.earnedRecord).toBe(false); // a streak milestone is not a record
    expect(ctx.d).toEqual({ streak: 1, earnedRecord: false, isFirstThisWeek: true }); // a new week
  });
});

describe('relativeWhen', () => {
  const now = new Date(2026, 5, 10, 12, 0);
  it('words recent days and falls back to the date', () => {
    expect(relativeWhen(new Date(2026, 5, 10, 7, 42).getTime(), now)).toMatch(/^Today at/);
    expect(relativeWhen(new Date(2026, 5, 9, 7, 42).getTime(), now)).toMatch(/^Yesterday at/);
    expect(relativeWhen(new Date(2026, 5, 6, 7, 42).getTime(), now)).toMatch(/at /);
    expect(relativeWhen(new Date(2026, 4, 1, 7, 42).getTime(), now)).toMatch(/May 1 at/);
  });
});


describe('records formatting', () => {
  it('formats windows as time with pace, and the rest in their own units', () => {
    expect(formatRecord('fastest_5k', 1500)).toEqual({ primary: '25:00', secondary: '5:00 /km' });
    expect(formatRecord('fastest_1k', 270)).toEqual({ primary: '4:30', secondary: '4:30 /km' });
    expect(formatRecord('longest', 12_345)).toEqual({ primary: '12.35 km', secondary: null });
    expect(formatRecord('top_speed', 25)).toEqual({ primary: '90.0 km/h', secondary: null });
    expect(formatRecord('elevation', 123.4)).toEqual({ primary: '123 m', secondary: null });
  });
  it('words records per type', () => {
    expect(recordLabel('longest', 'ride')).toBe('Longest ride');
    expect(recordLabel('longest', 'running')).toBe('Longest run');
    expect(recordLabel('fastest_10k', 'running')).toBe('Fastest 10 km');
  });
});
