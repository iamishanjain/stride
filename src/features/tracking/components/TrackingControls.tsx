import React from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { Loader } from 'panelui-native';
import { TrackingStatus } from '../types/tracking.types';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { HoldRing, PulseRing, useReducedMotion } from '../../../ui/motion';

type Props = { noun?: string; large?: boolean; status: TrackingStatus; onStart: () => void; onPause: () => void; onResume: () => void; onFinish: () => void; onNew: () => void };

const useStyles = createStyles((palette) => ({
  startWrap: { alignItems: 'center', gap: 10 },
  startHalo: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center' },
  start: { width: 88, height: 88, borderRadius: 44, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  startLabel: { color: palette.text, fontSize: 15, fontWeight: '700' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 32 },
  controlWrap: { alignItems: 'center', gap: 6 },
  round: { alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceMuted },
  controlLabel: { color: palette.textMuted, fontSize: 12, fontWeight: '600' },
  finishCore: { backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  icon: { position: 'absolute' },
  primary: { minHeight: 56, borderRadius: radii.pill, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  primaryText: { color: palette.textOnAccent, fontSize: 16, fontWeight: '700' },
  saving: { minHeight: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  savingText: { color: palette.textMuted, fontSize: 15, fontWeight: '600' },
}));

/** Pause ⇄ play icons cross-fade and scale into each other. */
function PauseResumeIcon({ paused, size, color }: { paused: boolean; size: number; color: string }) {
  const styles = useStyles();
  const reduce = useReducedMotion();
  const duration = reduce ? 0 : 180;
  const pauseStyle = useAnimatedStyle(() => ({ opacity: withTiming(paused ? 0 : 1, { duration }), transform: [{ scale: withTiming(paused ? 0.6 : 1, { duration }) }] }));
  const playStyle = useAnimatedStyle(() => ({ opacity: withTiming(paused ? 1 : 0, { duration }), transform: [{ scale: withTiming(paused ? 1 : 0.6, { duration }) }] }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[styles.icon, pauseStyle]}><Icon name="pause" size={size} color={color} /></Animated.View>
      <Animated.View style={[styles.icon, playStyle]}><Icon name="play" size={size} color={color} /></Animated.View>
    </View>
  );
}

export function TrackingControls({ noun = 'run', large = false, status, onStart, onPause, onResume, onFinish, onNew }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const size = large ? 88 : 72;

  if (status === 'idle') {
    return (
      <View style={styles.startWrap}>
        <View style={styles.startHalo}>
          <PulseRing size={88} color={palette.accent} />
          <PressableScale accessibilityRole="button" accessibilityLabel={`Start ${noun}`} haptic scale={0.94} style={styles.start} onPress={onStart}>
            <Icon name="play" size={34} color={palette.textOnAccent} />
          </PressableScale>
        </View>
        <Text style={styles.startLabel}>Start {noun}</Text>
      </View>
    );
  }
  if (status === 'finished') {
    return <PressableScale accessibilityRole="button" haptic style={styles.primary} onPress={onNew}><Text style={styles.primaryText}>Start a new {noun}</Text></PressableScale>;
  }
  if (status === 'finishing') {
    return (
      <View style={styles.saving}>
        <Loader variant="bar-cascade" size="sm" color="--color-primary" label={`Saving your ${noun}`} />
        <Text style={styles.savingText}>Saving your {noun}…</Text>
      </View>
    );
  }
  const paused = status === 'paused';
  return (
    <View style={styles.controls}>
      <View style={styles.controlWrap}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={paused ? 'Resume' : 'Pause'}
          haptic
          scale={0.94}
          style={[styles.round, { width: size, height: size, borderRadius: size / 2 }]}
          onPress={paused ? onResume : onPause}
        >
          <PauseResumeIcon paused={paused} size={size * 0.4} color={palette.text} />
        </PressableScale>
        <Text style={styles.controlLabel}>{paused ? 'Resume' : 'Pause'}</Text>
      </View>
      <View style={styles.controlWrap}>
        <HoldRing size={size} stroke={5} color={palette.accent} track={palette.line} onComplete={onFinish}>
          <View style={[styles.finishCore, { width: size - 18, height: size - 18, borderRadius: (size - 18) / 2 }]}>
            <Icon name="stop" size={size * 0.32} color={palette.textOnAccent} />
          </View>
        </HoldRing>
        <Text style={styles.controlLabel}>Hold to finish</Text>
      </View>
    </View>
  );
}
