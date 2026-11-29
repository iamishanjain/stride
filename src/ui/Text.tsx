import React from 'react';
import { StyleSheet, Text as RNText, TextProps, TextStyle } from 'react-native';

/**
 * Stride's Text. Drop-in for react-native's Text: maps `fontWeight` onto the matching Inter file
 * (custom fonts do not synthesise weights) and turns on tabular numerals so changing stats never jitter.
 */
const FAMILY: Record<string, string> = {
  '100': 'Inter_400Regular', '200': 'Inter_400Regular', '300': 'Inter_400Regular', '400': 'Inter_400Regular', normal: 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold', bold: 'Inter_700Bold',
  '800': 'Inter_800ExtraBold', '900': 'Inter_800ExtraBold',
};

export function Text({ style, ...props }: TextProps) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const family = flat.fontFamily ?? FAMILY[String(flat.fontWeight ?? '400')] ?? 'Inter_400Regular';
  // The weight is baked into the family file; leaving fontWeight set would double-bold on Android.
  return <RNText {...props} style={[flat, { fontFamily: family, fontWeight: undefined, fontVariant: flat.fontVariant ?? ['tabular-nums'] }]} />;
}
