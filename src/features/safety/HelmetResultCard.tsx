import React from 'react';
import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { GateOutcome } from './helmetGate';
import { createStyles, radii, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { PressableScale } from '../../ui/UiComponents';
import { useReducedMotion } from '../../ui/motion';

type Props = {
  outcome: GateOutcome;
  onRetry: () => void;
  onCancel: () => void;
  /** Open the app settings (camera permission blocked). */
  onSettings?: () => void;
  /** Development builds only: continue without a helmet check. Never passed in production. */
  onSkip?: () => void;
};

const useStyles = createStyles((palette) => ({
  card: { alignItems: 'center', padding: 24, gap: 12 },
  badge: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title: { color: palette.text, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center' },
  message: { color: palette.textMuted, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  primary: { alignSelf: 'stretch', minHeight: 56, borderRadius: radii.pill, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryText: { color: palette.textOnAccent, fontSize: 16, fontWeight: '700' },
  secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: palette.textMuted, fontSize: 15, fontWeight: '600' },
  skipText: { color: palette.textMuted, fontSize: 13, textDecorationLine: 'underline' },
}));

/** The answer after the selfie: green tick for a helmet, a clear instruction (with Retry) for everything else. */
export function HelmetResultCard({ outcome, onRetry, onCancel, onSettings, onSkip }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  const allowed = outcome.kind === 'allow';
  const color = allowed ? palette.success : outcome.kind === 'block' && outcome.reason === 'no-helmet' ? palette.danger : palette.accent;
  return (
    <View style={styles.card} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <Animated.View entering={reduce ? undefined : ZoomIn.springify().damping(12)} style={[styles.badge, { backgroundColor: `${color}22` }]}>
        <Icon name={allowed ? 'check' : 'close'} size={44} color={color} strokeWidth={3} />
      </Animated.View>
      <Text style={styles.title}>{outcome.title}</Text>
      <Text style={styles.message}>{outcome.message}</Text>
      {outcome.kind === 'block' && outcome.reason === 'camera-denied' && onSettings && (
        <PressableScale accessibilityRole="button" style={styles.primary} onPress={onSettings}><Text style={styles.primaryText}>Open Settings</Text></PressableScale>
      )}
      {outcome.kind === 'block' && outcome.canRetry && (
        <PressableScale accessibilityRole="button" haptic style={styles.primary} onPress={onRetry}><Text style={styles.primaryText}>Take another selfie</Text></PressableScale>
      )}
      {outcome.kind === 'block' && (
        <PressableScale accessibilityRole="button" style={styles.secondary} onPress={onCancel}><Text style={styles.secondaryText}>Cancel</Text></PressableScale>
      )}
      {outcome.kind === 'block' && onSkip && (
        <PressableScale accessibilityRole="button" style={styles.secondary} onPress={onSkip}><Text style={styles.skipText}>Skip (development builds only)</Text></PressableScale>
      )}
    </View>
  );
}
