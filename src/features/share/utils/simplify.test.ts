import { simplifyRoute, simplifyToMaxPoints } from './simplify';
import { offset } from '../../tracking/__fixtures__/tracks';

const line = (n: number, wobble = 0) => Array.from({ length: n }, (_, i) => ({ ...offset(i * 10, (i % 2 ? wobble : -wobble)), segmentNumber: 1 }));

describe('simplifyRoute (Douglas–Peucker)', () => {
  it('collapses a straight line to its endpoints', () => {
    const route = line(500);
    const result = simplifyRoute(route, 1);
    expect(result).toHaveLength(2);
    expect(result[0]).toBe(route[0]);
    expect(result[1]).toBe(route[route.length - 1]);
  });

  it('keeps real corners', () => {
    const corner = [...Array.from({ length: 50 }, (_, i) => offset(i * 10, 0)), ...Array.from({ length: 50 }, (_, i) => offset(490, (i + 1) * 10))].map((p) => ({ ...p, segmentNumber: 1 }));
    const result = simplifyRoute(corner, 2);
    expect(result).toHaveLength(3);
    expect(result[1]).toBe(corner[49]);
  });

  it('removes wobble below the tolerance but keeps it above', () => {
    expect(simplifyRoute(line(200, 1), 3).length).toBeLessThan(5);
    expect(simplifyRoute(line(200, 8), 3).length).toBeGreaterThan(100);
  });

  it('never merges across segments (pauses)', () => {
    const first = line(100).map((p) => ({ ...p, segmentNumber: 1 }));
    const second = line(100).map((p) => ({ ...p, longitude: p.longitude + 0.01, segmentNumber: 2 }));
    const result = simplifyRoute([...first, ...second], 5);
    expect(result.filter((p) => p.segmentNumber === 1)).toHaveLength(2);
    expect(result.filter((p) => p.segmentNumber === 2)).toHaveLength(2);
  });

  it('handles tiny and huge inputs without recursion limits', () => {
    expect(simplifyRoute([], 1)).toEqual([]);
    expect(simplifyRoute(line(2), 1)).toHaveLength(2);
    const big = Array.from({ length: 60_000 }, (_, i) => ({ ...offset(Math.sin(i / 300) * 200 + i * 0.1, Math.cos(i / 200) * 150), segmentNumber: 1 }));
    expect(() => simplifyRoute(big, 2)).not.toThrow();
  });
});

describe('simplifyToMaxPoints', () => {
  it('leaves short routes alone and bounds long ones', () => {
    const short = line(100, 3);
    expect(simplifyToMaxPoints(short, 400)).toBe(short);
    const long = Array.from({ length: 20_000 }, (_, i) => ({ ...offset(i * 2, Math.sin(i / 7) * 30), segmentNumber: 1 }));
    const result = simplifyToMaxPoints(long, 300);
    expect(result.length).toBeLessThanOrEqual(300);
    expect(result[0]).toBe(long[0]);
    expect(result[result.length - 1]).toBe(long[long.length - 1]);
  });
});
