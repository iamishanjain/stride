import React from 'react';
import { View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { useReducedMotion } from '../../../ui/motion';

const useStyles = createStyles((palette) => ({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: radii.md, backgroundColor: palette.surfaceMuted },
  medal: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, color: palette.text, fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
}));

/** The best achievement of an activity on a tinted panel. Slides in the first time the card appears. */
export function AchievementBanner({ text, animate }: { text: string; animate: boolean }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={animate && !reduce ? FadeInRight.delay(250).duration(350) : undefined} style={styles.banner} accessibilityRole="text" accessibilityLabel={`Achievement: ${text}`}>
      <View style={styles.medal}><Icon name="medal" size={22} color={palette.gold} strokeWidth={2} /></View>
      <Text style={styles.text}>{text}</Text>
    </Animated.View>
  );
}
