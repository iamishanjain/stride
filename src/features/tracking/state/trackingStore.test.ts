import { computeActiveSeconds, computeMovingSeconds, storeToActivity, useTrackingStore } from './trackingStore';

describe('tracking state machine', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-01T06:00:00Z'));
    useTrackingStore.getState().reset();
  });
  afterEach(() => jest.useRealTimers());

  it('allows idle -> recording -> paused -> recording -> finishing -> finished', () => {
    const store = useTrackingStore.getState();
    store.finish();
    expect(useTrackingStore.getState().status).toBe('idle');
    store.start();
    expect(useTrackingStore.getState().status).toBe('recording');
    store.pause();
    expect(useTrackingStore.getState().status).toBe('paused');
    store.resume();
    expect(useTrackingStore.getState().status).toBe('recording');
    store.finish();
    expect(useTrackingStore.getState().status).toBe('finishing');
    store.complete();
    expect(useTrackingStore.getState().status).toBe('finished');
  });

  it('does not accept GPS points while paused', () => {
    const store = useTrackingStore.getState();
    store.start();
    store.pause();
    store.addPoint({ latitude: 0, longitude: 0, timestamp: Date.now() }, 100);
    expect(useTrackingStore.getState().points).toHaveLength(0);
    expect(useTrackingStore.getState().distanceMeters).toBe(0);
  });

  it('ignores invalid transitions (pause when idle, resume when recording, double start)', () => {
    const store = useTrackingStore.getState();
    store.pause();
    expect(useTrackingStore.getState().status).toBe('idle');
    store.start();
    const id = useTrackingStore.getState().activityId;
    store.start();
    expect(useTrackingStore.getState().activityId).toBe(id);
    store.resume();
    expect(useTrackingStore.getState().status).toBe('recording');
  });

  it('computes active time as wall clock minus pauses, including an open pause', () => {
    const base = { startedAt: 1_000_000, pausedAt: null, pausedDurationSeconds: 0 };
    expect(computeActiveSeconds(base, 1_000_000 + 60_000)).toBe(60);
    expect(computeActiveSeconds({ ...base, pausedDurationSeconds: 20 }, 1_000_000 + 60_000)).toBe(40);
    expect(computeActiveSeconds({ ...base, pausedAt: 1_000_000 + 50_000 }, 1_000_000 + 60_000)).toBe(50);
    expect(computeActiveSeconds({ startedAt: null, pausedAt: null, pausedDurationSeconds: 0 }, 5)).toBe(0);
    expect(computeActiveSeconds({ ...base, pausedDurationSeconds: 999 }, 1_000_000 + 1000)).toBe(0);
  });

  it('freezes the exact final duration on finish instead of using the last 1 s tick', () => {
    const store = useTrackingStore.getState();
    store.start();
    jest.advanceTimersByTime(30_000);
    store.setTimes(29, 29); // stale display value from the 1 s timer
    jest.advanceTimersByTime(900);
    store.finish();
    const state = useTrackingStore.getState();
    expect(state.elapsedSeconds).toBeCloseTo(30.9, 3);
    expect(storeToActivity(state)?.endedAt).toBe(Date.now());
    expect(storeToActivity(state)?.elapsedSeconds).toBeCloseTo(30.9, 3);
  });

  it('excludes paused time from the final duration, also when finishing while paused', () => {
    const store = useTrackingStore.getState();
    store.start();
    jest.advanceTimersByTime(60_000);
    store.pause();
    jest.advanceTimersByTime(120_000);
    store.resume();
    jest.advanceTimersByTime(30_000);
    store.pause();
    jest.advanceTimersByTime(45_000);
    store.finish();
    const state = useTrackingStore.getState();
    expect(state.elapsedSeconds).toBeCloseTo(90, 3);
    expect(state.pausedDurationSeconds).toBeCloseTo(165, 3);
    expect(state.pausedAt).toBeNull();
  });
});

describe('ride mode state', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-01T06:00:00Z'));
    useTrackingStore.getState().reset();
    useTrackingStore.getState().setSportType('running');
  });
  afterEach(() => jest.useRealTimers());

  it('only lets the type change while idle, and keeps it across reset', () => {
    const store = useTrackingStore.getState();
    store.setSportType('ride');
    expect(useTrackingStore.getState().sportType).toBe('ride');
    store.start();
    store.setSportType('running');
    expect(useTrackingStore.getState().sportType).toBe('ride');
    expect(storeToActivity(useTrackingStore.getState())?.sportType).toBe('ride');
    store.reset();
    expect(useTrackingStore.getState().sportType).toBe('ride');
  });

  it('moving time = active time minus completed stops and the open stop', () => {
    const store = useTrackingStore.getState();
    store.setSportType('ride');
    store.start();
    const start = Date.now();
    jest.advanceTimersByTime(100_000);
    // One 20 s stop already finished, another began 30 s ago and is still open.
    store.setAutoPause({ stopped: true, since: start + 70_000, closedSeconds: 20, stopCount: 2 });
    const state = useTrackingStore.getState();
    expect(computeMovingSeconds(state, Date.now())).toBeCloseTo(100 - 20 - 30, 6);
  });

  it('finishing closes an open stop so it still counts as stopped time', () => {
    const store = useTrackingStore.getState();
    store.setSportType('ride');
    store.start();
    const start = Date.now();
    jest.advanceTimersByTime(60_000);
    store.setAutoPause({ stopped: true, since: start + 40_000, closedSeconds: 0, stopCount: 1 });
    jest.advanceTimersByTime(10_000);
    store.finish();
    const state = useTrackingStore.getState();
    expect(state.elapsedSeconds).toBeCloseTo(70, 6);
    expect(state.movingSeconds).toBeCloseTo(40, 6);
    expect(state.autoPausedSeconds).toBeCloseTo(30, 6);
    expect(state.autoPausedSince).toBeNull();
    expect(storeToActivity(state)?.stoppedSeconds).toBeCloseTo(30, 6);
  });

  it('tracks max speed incrementally as points arrive', () => {
    const store = useTrackingStore.getState();
    store.setSportType('ride');
    store.start();
    // 25 m/s for 12 s, one fix per second.
    for (let i = 0; i <= 12; i += 1) {
      useTrackingStore.getState().addPoint({ latitude: 20, longitude: 80 + (i * 25) / 104_600, timestamp: Date.now() + i * 1000, segmentNumber: 1 }, 25);
    }
    expect(useTrackingStore.getState().maxSpeedMps).toBeGreaterThan(24);
    expect(useTrackingStore.getState().maxSpeedMps).toBeLessThan(26);
  });
});
