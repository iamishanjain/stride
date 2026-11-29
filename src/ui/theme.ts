import React from 'react';
import { ImageStyle, StyleSheet, TextStyle, useColorScheme, ViewStyle } from 'react-native';
import { useSettingsStore } from '../features/settings/settingsStore';

/**
 * Stride design tokens. One orange accent, near-white / near-black surfaces, hairline dividers.
 * Never hardcode a colour in a component: take it from `createStyles((palette) => …)` or `useTheme()`.
 */
export type Palette = {
  canvas: string;
  surface: string;
  surfaceMuted: string;
  line: string;
  text: string;
  textMuted: string;
  textOnAccent: string;
  accent: string;
  accentStrong: string;
  accentSoft: string;
  /** Kept as an alias of `accent` for code that predates the redesign. */
  coral: string;
  /** Second series colour (rides). */
  amber: string;
  success: string;
  danger: string;
  gold: string;
  silver: string;
  overlay: string;
  mapBackground: string;
  mapRoad: string;
  mapPark: string;
};

export const lightPalette: Palette = {
  canvas: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceMuted: '#F2F2F3',
  line: '#E9E9EB',
  text: '#111113',
  textMuted: '#6C6C72',
  textOnAccent: '#FFFFFF',
  accent: '#F2530D',
  accentStrong: '#D4440A',
  accentSoft: '#FFE9DE',
  coral: '#F2530D',
  amber: '#2A6FDB',
  success: '#1F9254',
  danger: '#D92D20',
  gold: '#E8A400',
  silver: '#8E9AAB',
  overlay: 'rgba(17,17,19,0.5)',
  mapBackground: '#EDEDEF',
  mapRoad: '#FFFFFF',
  mapPark: '#DDE8D8',
};

export const darkPalette: Palette = {
  canvas: '#0B0B0C',
  surface: '#161618',
  surfaceMuted: '#212124',
  line: '#2B2B2F',
  text: '#F5F5F6',
  textMuted: '#9C9CA3',
  textOnAccent: '#FFFFFF',
  accent: '#FF6A2B',
  accentStrong: '#F2530D',
  accentSoft: '#3A1D10',
  coral: '#FF6A2B',
  amber: '#5B9BFF',
  success: '#3DC27E',
  danger: '#FF6B5E',
  gold: '#F2B63A',
  silver: '#A9B4C4',
  overlay: 'rgba(0,0,0,0.65)',
  mapBackground: '#1B1B1E',
  mapRoad: '#2B2B2F',
  mapPark: '#1F2A20',
};

/** 4/8 grid. */
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 16, lg: 20, xl: 24, xxl: 32 };
export const radii = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 };
/** Minimum touch target (pt). */
export const TOUCH = 44;

export const typeScale = {
  hero: { fontSize: 56, lineHeight: 60, fontWeight: '800' as const, letterSpacing: -1.5 },
  stat: { fontSize: 28, lineHeight: 32, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const, letterSpacing: 0.3 },
};

export type Theme = { palette: Palette; isDark: boolean };

export function useTheme(): Theme {
  const system = useColorScheme();
  const preference = useSettingsStore((state) => state.theme);
  const isDark = preference === 'system' ? system === 'dark' : preference === 'dark';
  return React.useMemo(() => ({ palette: isDark ? darkPalette : lightPalette, isDark }), [isDark]);
}

type StyleMap = Record<string, ViewStyle | TextStyle | ImageStyle>;

/**
 * `const useStyles = createStyles((palette) => ({ … }))`, then `const styles = useStyles()` in the
 * component. Styles are rebuilt only when the colour scheme changes.
 */
export function createStyles<T extends StyleMap>(factory: (palette: Palette) => T): () => T {
  const cache = new Map<Palette, T>();
  return function useStyles() {
    const { palette } = useTheme();
    let styles = cache.get(palette);
    if (!styles) {
      styles = StyleSheet.create(factory(palette)) as T;
      cache.set(palette, styles);
    }
    return styles;
  };
}
