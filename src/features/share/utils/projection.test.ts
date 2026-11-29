import { boundingRegion, fitProjector, regionForAspect } from './projection';
import { offset } from '../../tracking/__fixtures__/tracks';

describe('fitProjector', () => {
  const coords = [offset(0, 0), offset(1000, 0), offset(1000, 500), offset(0, 500)];

  it('keeps every point inside the padded box and centres the route', () => {
    const project = fitProjector(coords, 400, 600, { padding: 20 });
    const points = coords.map(project);
    points.forEach((p) => {
      expect(p.x).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(380 + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(p.y).toBeLessThanOrEqual(580 + 1e-6);
    });
    const xs = points.map((p) => p.x);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(200, 3);
  });

  it('preserves aspect ratio (a 2:1 route stays 2:1) and puts north at the top', () => {
    const project = fitProjector(coords, 400, 600, { padding: 0 });
    const [a, b, c] = coords.map(project);
    expect((b.x - a.x) / (c.y - b.y) * -1).toBeCloseTo(2, 1);
    expect(project(offset(0, 500)).y).toBeLessThan(project(offset(0, 0)).y);
  });

  it('respects top and bottom insets reserved for text', () => {
    const project = fitProjector(coords, 400, 600, { padding: 10, topInset: 100, bottomInset: 200 });
    const ys = coords.map(project).map((p) => p.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(110 - 1e-6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(400 + 1e-6);
  });

  it('does not blow up for a single point or a stationary activity', () => {
    const project = fitProjector([offset(0, 0), offset(0, 0)], 400, 600);
    const p = project(offset(0, 0));
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });
});

describe('boundingRegion', () => {
  it('centres and pads the route, with a minimum span', () => {
    const region = boundingRegion([offset(0, 0), offset(1000, 1000)], 0.25);
    expect(region.latitudeDelta).toBeGreaterThan(0.009);
    expect(boundingRegion([offset(0, 0), offset(0, 0)]).latitudeDelta).toBe(0.002);
  });
});

describe('regionForAspect', () => {
  const wide = [offset(0, 0), offset(2000, 100)]; // 2 km east, 100 m north
  const tall = [offset(0, 0), offset(100, 2000)];

  it('keeps the whole route inside a wide and a tall box', () => {
    for (const [coords, aspect] of [[wide, 1.6], [tall, 1.6], [wide, 0.5], [tall, 0.5]] as const) {
      const r = regionForAspect([...coords], aspect);
      const cos = Math.cos((r.latitude * Math.PI) / 180);
      const widthMeters = r.longitudeDelta * cos;
      const heightMeters = r.latitudeDelta;
      expect(widthMeters / heightMeters).toBeCloseTo(aspect, 3); // matches the view shape
      for (const c of coords) {
        expect(Math.abs(c.latitude - r.latitude)).toBeLessThanOrEqual(r.latitudeDelta / 2 + 1e-9);
        expect(Math.abs(c.longitude - r.longitude)).toBeLessThanOrEqual(r.longitudeDelta / 2 + 1e-9);
      }
    }
  });

  it('has a minimum span for a stationary activity and survives a bad aspect', () => {
    expect(regionForAspect([offset(0, 0), offset(0, 0)], 1.6).latitudeDelta).toBeGreaterThan(0.002);
    expect(Number.isFinite(regionForAspect(wide, 0).longitudeDelta)).toBe(true);
  });
});
