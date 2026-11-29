import type { OverlayOptions } from './layout';

export type TemplateId = 'map' | 'map-card' | 'map-elevation' | 'map-splits' | 'poster' | 'route' | 'photo' | 'stats';
export type Rect = { x: number; y: number; width: number; height: number };

export type TemplateConfig = {
  id: TemplateId;
  label: string;
  /** What fills the canvas behind everything. */
  background: 'map' | 'gradient' | 'paper' | 'photo' | 'transparent';
  /** Where the map image goes (canvas units); null when there is no map. */
  mapRect: ((width: number, height: number) => Rect) | null;
  /** Where the route is drawn when there is no map (route-only, poster, photo, stats). */
  routeRect: ((width: number, height: number) => Rect) | null;
  /** Rounded corners on the map (card layout). */
  mapRadius: number;
  /** A solid panel under the map holding stats and a chart. */
  panel: { top: (height: number) => number; strip: 'elevation' | 'splits' | null } | null;
  /** Stats are laid out by the template (top block) instead of floating over the canvas. */
  fixedText: 'top' | 'panel' | 'poster' | null;
  needsRoute: boolean;
  /** Stats block and route can be dragged and pinched. False when the layout positions them itself. */
  movable: boolean;
  defaults: Partial<OverlayOptions>;
};

const full = (width: number, height: number): Rect => ({ x: 0, y: 0, width, height });

/**
 * Every layout the Share Studio offers, as data. The canvas reads this; it never branches on a template id.
 */
export const TEMPLATES: TemplateConfig[] = [
  {
    id: 'map', label: 'Map', background: 'map', mapRect: full, routeRect: null, mapRadius: 0, panel: null, fixedText: null, needsRoute: true, movable: false,
    defaults: { showRoute: true, showStats: true, showTitle: true, showDate: true },
  },
  {
    id: 'map-card', label: 'Map card', background: 'gradient',
    mapRect: (w, h) => ({ x: w * 0.067, y: h * 0.36, width: w * 0.866, height: h * 0.52 }),
    routeRect: null, mapRadius: 22, panel: null, fixedText: 'top', needsRoute: true, movable: false,
    defaults: { showRoute: true, showStats: true, showTitle: true, showDate: true, textColor: 'white' },
  },
  {
    id: 'map-elevation', label: 'Elevation', background: 'map',
    mapRect: (w, h) => ({ x: 0, y: 0, width: w, height: h * 0.6 }),
    routeRect: null, mapRadius: 0, panel: { top: (h) => h * 0.6, strip: 'elevation' }, fixedText: 'panel', needsRoute: true, movable: false,
    defaults: { showRoute: true, showStats: true, showTitle: true, showDate: true, showElevation: true },
  },
  {
    id: 'map-splits', label: 'Splits', background: 'map',
    mapRect: (w, h) => ({ x: 0, y: 0, width: w, height: h * 0.5 }),
    routeRect: null, mapRadius: 0, panel: { top: (h) => h * 0.5, strip: 'splits' }, fixedText: 'panel', needsRoute: true, movable: false,
    defaults: { showRoute: true, showStats: true, showTitle: true, showDate: true },
  },
  {
    id: 'poster', label: 'Poster', background: 'paper', mapRect: null,
    routeRect: (w, h) => ({ x: w * 0.1, y: h * 0.24, width: w * 0.8, height: h * 0.42 }),
    mapRadius: 0, panel: null, fixedText: 'poster', needsRoute: true, movable: false,
    defaults: { showRoute: true, showStats: true, showTitle: true, showDate: true, textColor: 'black', routeColor: 'accent' },
  },
  {
    id: 'route', label: 'Route only', background: 'transparent', mapRect: null, routeRect: full, mapRadius: 0, panel: null, fixedText: null, needsRoute: true, movable: true,
    defaults: { showRoute: true, showStats: false, showTitle: false, showDate: false, textColor: 'white', routeColor: 'white' },
  },
  {
    id: 'photo', label: 'My photo', background: 'photo', mapRect: null, routeRect: full, mapRadius: 0, panel: null, fixedText: null, needsRoute: false, movable: true,
    defaults: { showRoute: true, showStats: true, showTitle: true, showDate: true, textColor: 'white', routeColor: 'white' },
  },
  {
    id: 'stats', label: 'Stats card', background: 'gradient', mapRect: null, routeRect: null, mapRadius: 0, panel: null, fixedText: null, needsRoute: false, movable: true,
    defaults: { showRoute: false, showStats: true, showTitle: true, showDate: true, textColor: 'white' },
  },
];

export function getTemplate(id: TemplateId): TemplateConfig {
  return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0];
}

/** Templates that need at least two GPS points are unavailable without a route, with the reason to show. */
export function templateAvailability(pointCount: number): Record<TemplateId, { available: boolean; reason?: string }> {
  const hasRoute = pointCount >= 2;
  const reason = 'This activity has no GPS route, so there is nothing to draw.';
  return Object.fromEntries(TEMPLATES.map((t) => [t.id, t.needsRoute && !hasRoute ? { available: false, reason } : { available: true }])) as Record<TemplateId, { available: boolean; reason?: string }>;
}
