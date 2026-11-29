import React from 'react';
import { View } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { createStyles } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { tap, useReducedMotion } from '../../../ui/motion';
import { useTrackingStore } from '../../tracking/state/trackingStore';
import { getActivityType } from '../../tracking/config/activityTypes';

type Props = { target: number; onComplete: () => void };

const useStyles = createStyles((palette) => ({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', zIndex: 40 },
  eyebrow: { color: palette.textOnAccent, opacity: 0.85, fontSize: 15, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1.2 },
  number: { color: palette.textOnAccent, fontSize: 176, lineHeight: 190, fontWeight: '800', letterSpacing: -6 },
  hint: { color: palette.textOnAccent, opacity: 0.85, fontSize: 15, fontWeight: '500' },
}));

/** 3 · 2 · 1 on an accent wash. Each digit zooms in and the previous one fades out (UI thread). */
export function RunCountdownOverlay({ target, onComplete }: Props) {
  const styles = useStyles();
  const reduce = useReducedMotion();
  const noun = getActivityType(useTrackingStore((state) => state.sportType)).noun;
  const remaining = () => Math.max(0, Math.ceil((target - Date.now()) / 1000));
  const [seconds, setSeconds] = React.useState(remaining);
  const done = React.useRef(false);

  React.useEffect(() => {
    const timer = setInterval(() => {
      const next = remaining();
      setSeconds(next);
      if (next === 0 && !done.current) {
        done.current = true;
        clearInterval(timer);
        onComplete();
      }
    }, 100);
    return () => clearInterval(timer);
    // `remaining` closes over `target` only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, onComplete]);

  React.useEffect(() => { if (seconds > 0) tap(); }, [seconds]);

  return (
    <View style={styles.overlay} accessibilityViewIsModal accessibilityLiveRegion="assertive" accessibilityLabel={`Starting in ${seconds}`}>
      <Text style={styles.eyebrow}>Get ready</Text>
      <Animated.View key={seconds} entering={reduce ? undefined : ZoomIn.duration(320)} exiting={reduce ? undefined : FadeOut.duration(180)}>
        <Text style={styles.number}>{seconds}</Text>
      </Animated.View>
      <Text style={styles.hint}>Your {noun} starts on zero</Text>
    </View>
  );
}
