import { ACCENT_MAP_STYLE } from './mapStyleJson/accent';
import { DARK_MAP_STYLE } from './mapStyleJson/dark';
import { LIGHT_MAP_STYLE } from './mapStyleJson/light';
import { MINIMAL_MAP_STYLE } from './mapStyleJson/minimal';

export type MapStyleId = 'light' | 'dark' | 'satellite' | 'hybrid' | 'terrain' | 'minimal' | 'accent';
type NativeMapType = 'standard' | 'satellite' | 'hybrid' | 'terrain' | 'mutedStandard';

export type MapStyleConfig = {
  id: MapStyleId;
  label: string;
  /** Android map type. Google ignores `android` styling for satellite, hybrid and terrain. */
  mapType: NativeMapType;
  /** iOS map type: iOS has no terrain, and "muted" is its closest match to a quiet map. */
  iosMapType: NativeMapType;
  /** iOS dark or light chrome. */
  userInterface: 'light' | 'dark';
  /** Android JSON style (own file per style), or null for the platform default. */
  android: object[] | null;
  /** Stand-in colours (web, failed snapshots, picker thumbnails): top-left to bottom-right, plus the street colour. */
  preview: { from: string; to: string; road: string };
  /** Text over this map is white by default (dark or satellite imagery), black otherwise. */
  darkBackdrop: boolean;
  /** Route colour that reads well on it. */
  routeHint: 'white' | 'black' | 'accent';
};

/** One entry per style. Adding a style is one entry here plus (optionally) one JSON file. */
export const MAP_STYLES: MapStyleConfig[] = [
  { id: 'light', label: 'Light', mapType: 'standard', iosMapType: 'standard', userInterface: 'light', android: LIGHT_MAP_STYLE, preview: { from: '#F1F1F2', to: '#DDE8D8', road: '#FFFFFF' }, darkBackdrop: false, routeHint: 'accent' },
  { id: 'dark', label: 'Dark', mapType: 'standard', iosMapType: 'standard', userInterface: 'dark', android: DARK_MAP_STYLE, preview: { from: '#1B1B1E', to: '#1F2A20', road: '#2B2B2F' }, darkBackdrop: true, routeHint: 'accent' },
  { id: 'satellite', label: 'Satellite', mapType: 'satellite', iosMapType: 'satellite', userInterface: 'dark', android: null, preview: { from: '#2F4A33', to: '#6B5B3E', road: '#8D8A78' }, darkBackdrop: true, routeHint: 'white' },
  { id: 'hybrid', label: 'Hybrid', mapType: 'hybrid', iosMapType: 'hybrid', userInterface: 'dark', android: null, preview: { from: '#2B4030', to: '#5A4C36', road: '#C9C5B0' }, darkBackdrop: true, routeHint: 'white' },
  { id: 'terrain', label: 'Terrain', mapType: 'terrain', iosMapType: 'standard', userInterface: 'light', android: null, preview: { from: '#DCE3C8', to: '#B9C79A', road: '#F4EFE0' }, darkBackdrop: false, routeHint: 'accent' },
  { id: 'minimal', label: 'Minimal', mapType: 'standard', iosMapType: 'mutedStandard', userInterface: 'light', android: MINIMAL_MAP_STYLE, preview: { from: '#ECECEE', to: '#E4E4E8', road: '#FFFFFF' }, darkBackdrop: false, routeHint: 'accent' },
  { id: 'accent', label: 'Orange', mapType: 'standard', iosMapType: 'mutedStandard', userInterface: 'light', android: ACCENT_MAP_STYLE, preview: { from: '#F6DDD0', to: '#EFCFBF', road: '#FFF6F0' }, darkBackdrop: false, routeHint: 'black' },
];

export const DEFAULT_MAP_STYLE: MapStyleId = 'light';

export function getMapStyle(id: MapStyleId | string | null | undefined): MapStyleConfig {
  return MAP_STYLES.find((style) => style.id === id) ?? MAP_STYLES[0];
}

/** What a platform should pass to `MapView` for a style. */
export function nativeMapProps(id: MapStyleId, platform: 'ios' | 'android'): { mapType: NativeMapType; userInterfaceStyle: 'light' | 'dark'; customMapStyle: object[] | undefined } {
  const style = getMapStyle(id);
  return {
    mapType: platform === 'ios' ? style.iosMapType : style.mapType,
    userInterfaceStyle: style.userInterface,
    // Custom JSON only applies to Google's normal map type on Android.
    customMapStyle: platform === 'android' && style.mapType === 'standard' && style.android ? style.android : undefined,
  };
}
