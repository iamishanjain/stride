import React from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { useReducedMotion } from '../../../ui/motion';
import { ToastState } from '../hooks/useShareExport';

const useStyles = createStyles((palette) => ({
  wrap: { position: 'absolute', left: 16, right: 16, top: 64, alignItems: 'center', zIndex: 20 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: radii.pill, backgroundColor: palette.text },
  text: { color: palette.canvas, fontSize: 14, fontWeight: '600' },
}));

export function Toast({ toast }: { toast: ToastState }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  if (!toast) return null;
  return (
    <View style={styles.wrap} pointerEvents="none" accessibilityLiveRegion="polite">
      <Animated.View key={toast.message} entering={reduce ? undefined : FadeInDown.duration(220)} exiting={reduce ? undefined : FadeOut.duration(180)} style={styles.toast}>
        <Icon name={toast.tone === 'success' ? 'check' : 'close'} size={16} color={toast.tone === 'success' ? palette.success : palette.danger} strokeWidth={2.6} />
        <Text style={styles.text}>{toast.message}</Text>
      </Animated.View>
    </View>
  );
}
