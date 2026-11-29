import React from 'react';
import { Platform, Pressable, StyleProp, TextInput, TextStyle, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  FadeInDown,
  ReduceMotion,
  cancelAnimation,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { Text as AnimatedText } from './Text';
import { useSettingsStore } from '../features/settings/settingsStore';

export { useReducedMotion };

/** Light impact for primary actions. Never throws (web, simulators without haptics). */
export function tap(): void {
  if (Platform.OS === 'web' || !useSettingsStore.getState().haptics) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

/**
 * Staggered fade + rise on first mount. Runs on the UI thread (layout animation) and is skipped under
 * reduced motion. Use it for the first screenful of a list only: never on rows that mount while scrolling.
 */
export function Appear({ index = 0, children, style }: { index?: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  // Only the first screenful animates: rows that mount while scrolling stay static so lists never jank.
  const entering = reduce || index >= 6 ? undefined : FadeInDown.delay(Math.min(index, 8) * 60).duration(380).reduceMotion(ReduceMotion.System);
  return <Animated.View entering={entering} style={style}>{children}</Animated.View>;
}

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/**
 * Number that counts up to `value` on the UI thread (animated TextInput `text` prop, no JS re-renders).
 * Web and reduced motion render the final value directly.
 */
export function CountUp({ value, decimals = 0, style, suffix = '', duration = 700 }: { value: number; decimals?: number; style?: StyleProp<TextStyle>; suffix?: string; duration?: number }) {
  const reduce = useReducedMotion();
  const progress = useSharedValue(reduce ? value : 0);
  React.useEffect(() => {
    progress.set(reduce ? value : withTiming(value, { duration, easing: Easing.out(Easing.cubic) }));
  }, [value, reduce, duration, progress]);
  const text = useDerivedValue(() => `${progress.get().toFixed(decimals)}${suffix}`);
  const animatedProps = useAnimatedProps(() => ({ text: text.get(), defaultValue: text.get() }) as object);
  const finalText = `${value.toFixed(decimals)}${suffix}`;
  if (Platform.OS === 'web' || reduce) {
    return <AnimatedText style={style}>{finalText}</AnimatedText>;
  }
  return <AnimatedTextInput editable={false} pointerEvents="none" underlineColorAndroid="transparent" defaultValue={finalText} style={[{ padding: 0 }, style]} animatedProps={animatedProps} accessibilityLabel={finalText} />;
}

/** Soft expanding ring that draws attention to the idle Start button. */
export function PulseRing({ size, color, active = true }: { size: number; color: string; active?: boolean }) {
  const reduce = useReducedMotion();
  const progress = useSharedValue(0);
  React.useEffect(() => {
    if (!active || reduce) {
      cancelAnimation(progress);
      progress.set(0);
      return;
    }
    progress.set(withRepeat(withSequence(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), withDelay(300, withTiming(0, { duration: 0 }))), -1));
    return () => cancelAnimation(progress);
  }, [active, reduce, progress]);
  const style = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - progress.get()), transform: [{ scale: 1 + progress.get() * 0.35 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]} />;
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type HoldProps = { size: number; stroke: number; color: string; track: string; durationMs?: number; onComplete: () => void; children: React.ReactNode; disabled?: boolean };

/**
 * Hold-to-confirm ring: press and hold fills the ring; releasing early rewinds it. `onComplete` fires
 * once, on the JS thread, when the ring is full. Quick taps do nothing, so Finish can't be hit by accident.
 */
export function HoldRing({ size, stroke, color, track, durationMs = 900, onComplete, children, disabled }: HoldProps) {
  const reduce = useReducedMotion();
  const progress = useSharedValue(0);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const fire = React.useCallback(() => { tap(); onComplete(); }, [onComplete]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - progress.get()) }));
  const press = useAnimatedStyle(() => ({ transform: [{ scale: 1 - progress.get() * 0.04 }] }));

  const begin = () => {
    if (disabled) return;
    progress.set(withTiming(1, { duration: reduce ? durationMs / 2 : durationMs, easing: Easing.linear }, (finished) => {
      if (finished) runOnJS(fire)();
    }));
  };
  const cancel = () => {
    cancelAnimation(progress);
    progress.set(withTiming(0, { duration: 200 }));
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Finish"
      accessibilityHint="Press and hold to finish. With a screen reader, double tap and hold, or use the Finish action."
      accessibilityActions={[{ name: 'activate', label: 'Finish now' }]}
      onAccessibilityAction={() => { if (!disabled) fire(); }}
      onPressIn={begin}
      onPressOut={cancel}
    >
      <Animated.View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, press]}>
        <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={radius} stroke={track} strokeWidth={stroke} fill="none" />
          <AnimatedCircle cx={size / 2} cy={size / 2} r={radius} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={circumference} animatedProps={animatedProps} />
        </Svg>
        {children}
      </Animated.View>
    </Pressable>
  );
}
