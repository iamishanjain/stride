import React from 'react';
import { Linking, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { LocationStatus } from '../services/MapCamera';
import { requestLocationAccess } from '../services/LocationAccess';
import { createStyles, radii, TOUCH, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { PulseRing, useReducedMotion } from '../../../ui/motion';

type Props = {
  status: LocationStatus;
  hasLocation: boolean;
  following: boolean;
  headingUp: boolean;
  onRecenter: () => void;
  onToggleHeading: () => void;
  /** Distance from the bottom edge to keep clear (the stats sheet on the Record screen). */
  bottomInset?: number;
};

const COPY: Record<'undetermined' | 'denied' | 'blocked' | 'services-off', { title: string; body: string; action: string; opensSettings: boolean }> = {
  undetermined: { title: 'Find yourself on the map', body: 'Stride uses your location to centre the map on you and to record your route, distance and speed. It is only used while the app is open.', action: 'Enable location', opensSettings: false },
  denied: { title: 'Location is off', body: 'Turn on location so the map can show where you are and record your activities.', action: 'Allow location', opensSettings: false },
  blocked: { title: 'Location is blocked', body: 'Location access was turned off for Stride. Turn it back on in Settings to see yourself on the map.', action: 'Open Settings', opensSettings: true },
  'services-off': { title: 'Location services are off', body: 'Switch on location services in your device settings so Stride can find you.', action: 'Open Settings', opensSettings: true },
};

const useStyles = createStyles((palette) => ({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  card: { position: 'absolute', left: 16, right: 16, top: 72, padding: 20, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, gap: 8 },
  title: { color: palette.text, fontSize: 18, fontWeight: '700' },
  body: { color: palette.textMuted, fontSize: 15, lineHeight: 22 },
  button: { marginTop: 8, minHeight: 48, borderRadius: radii.pill, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: palette.textOnAccent, fontSize: 15, fontWeight: '700' },
  pill: { position: 'absolute', alignSelf: 'center', top: 64, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  pillText: { color: palette.text, fontSize: 14, fontWeight: '600' },
  dot: { width: 10, height: 10, alignItems: 'center', justifyContent: 'center' },
  dotCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.accent },
  buttons: { position: 'absolute', right: 16, gap: 10, alignItems: 'center' },
  round: { width: TOUCH + 4, height: TOUCH + 4, borderRadius: (TOUCH + 4) / 2, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: 'center', justifyContent: 'center' },
}));

/** Everything a live map shows on top of the map itself: locating state, permission help, recenter, heading. */
export function LiveMapOverlay({ status, hasLocation, following, headingUp, onRecenter, onToggleHeading, bottomInset = 24 }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  const enter = reduce ? undefined : FadeIn.duration(200);
  const exit = reduce ? undefined : FadeOut.duration(150);

  if (status !== 'granted' && status !== 'checking') {
    const copy = COPY[status];
    return (
      <Animated.View entering={enter} style={styles.card} accessibilityRole="alert">
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.body}>{copy.body}</Text>
        <PressableScale accessibilityRole="button" haptic style={styles.button} onPress={() => (copy.opensSettings ? void Linking.openSettings().catch(() => undefined) : void requestLocationAccess())}>
          <Text style={styles.buttonText}>{copy.action}</Text>
        </PressableScale>
      </Animated.View>
    );
  }

  return (
    <>
      {status === 'granted' && !hasLocation && (
        <Animated.View entering={enter} exiting={exit} style={styles.pill} accessibilityLiveRegion="polite" pointerEvents="none">
          <View style={styles.dot}><PulseRing size={20} color={palette.accent} /><View style={styles.dotCore} /></View>
          <Text style={styles.pillText}>Locating you…</Text>
        </Animated.View>
      )}
      <View style={[styles.buttons, { bottom: bottomInset }]} pointerEvents="box-none">
        {hasLocation && (
          <PressableScale accessibilityRole="button" accessibilityLabel={headingUp ? 'Turn off heading-up map' : 'Rotate map to your heading'} accessibilityState={{ selected: headingUp }} onPress={onToggleHeading} style={styles.round}>
            <Icon name="compass" size={22} color={headingUp ? palette.accent : palette.text} />
          </PressableScale>
        )}
        {!following && hasLocation && (
          <Animated.View entering={reduce ? undefined : ZoomIn.duration(180)} exiting={reduce ? undefined : ZoomOut.duration(140)}>
            <PressableScale accessibilityRole="button" accessibilityLabel="Recenter on my location" haptic onPress={onRecenter} style={styles.round}>
              <Icon name="locate" size={22} color={palette.accent} />
            </PressableScale>
          </Animated.View>
        )}
      </View>
    </>
  );
}
