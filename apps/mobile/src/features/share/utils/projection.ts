import { Coordinate } from '../../tracking/types/tracking.types';

export type Projector = (coordinate: Coordinate) => { x: number; y: number };

/** Web-Mercator y for a latitude, in radians (what map tiles use). */
const mercatorY = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));

/**
 * Projects coordinates onto a `width` × `height` box with the route centred and `padding` kept clear on
 * every side. Uses Mercator so it matches a map background drawn from the same bounds. `bottomInset` /
 * `topInset` reserve room for text so the route never runs under it.
 */
export function fitProjector(
  coordinates: Coordinate[],
  width: number,
  height: number,
  options: { padding?: number; topInset?: number; bottomInset?: number } = {},
): Projector {
  const { padding = 24, topInset = 0, bottomInset = 0 } = options;
  const lats = coordinates.map((c) => c.latitude);
  const lons = coordinates.map((c) => c.longitude);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const minY = mercatorY(Math.min(...lats));
  const maxY = mercatorY(Math.max(...lats));
  const spanX = Math.max(((maxLon - minLon) * Math.PI) / 180, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const availableWidth = Math.max(1, width - padding * 2);
  const availableHeight = Math.max(1, height - padding * 2 - topInset - bottomInset);
  const scale = Math.min(availableWidth / spanX, availableHeight / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = padding + topInset + (availableHeight - spanY * scale) / 2;
  return ({ latitude, longitude }) => ({
    x: offsetX + (((longitude - minLon) * Math.PI) / 180) * scale,
    y: offsetY + (maxY - mercatorY(latitude)) * scale,
  });
}

/** The map region (centre and deltas) that frames `coordinates` with the given fractional margin. */
export function boundingRegion(coordinates: Coordinate[], margin = 0.25): { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number } {
  const lats = coordinates.map((c) => c.latitude);
  const lons = coordinates.map((c) => c.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * (1 + margin * 2), 0.002),
    longitudeDelta: Math.max((maxLon - minLon) * (1 + margin * 2), 0.002),
  };
}

/**
 * The region that frames `coordinates` inside a view of the given width / height `aspect`, with a margin on every
 * side. A degree of longitude is shorter than a degree of latitude away from the equator, so the longitude span is
 * scaled by cos(latitude) before comparing it with the box shape; the result never crops the route.
 */
export function regionForAspect(coordinates: Coordinate[], aspect: number, margin = 0.2): { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number } {
  const lats = coordinates.map((c) => c.latitude);
  const lons = coordinates.map((c) => c.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const latitude = (minLat + maxLat) / 2;
  const longitude = (minLon + maxLon) / 2;
  const cos = Math.max(Math.cos((latitude * Math.PI) / 180), 0.01);
  const safeAspect = aspect > 0 ? aspect : 1;
  const needed = Math.max(maxLat - minLat, ((maxLon - minLon) * cos) / safeAspect, 0.002);
  const latitudeDelta = needed * (1 + margin * 2);
  return { latitude, longitude, latitudeDelta, longitudeDelta: (latitudeDelta * safeAspect) / cos };
}
