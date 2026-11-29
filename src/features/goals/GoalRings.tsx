import React from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import Storage from 'expo-sqlite/kv-store';
import { GoalEntry } from './useGoals';
import { toLocalDateString } from '../../database/utils/databaseUtils';
import { getWeekDates } from '../activities/utils/week';
import { createStyles, radii, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { PressableScale } from '../../ui/UiComponents';
import { tap, useReducedMotion } from '../../ui/motion';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const SIZE = 84;
const STROKE = 9;

const useStyles = createStyles((palette) => ({
  card: { flexDirection: 'row', gap: 16, padding: 20, marginBottom: 20, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  item: { flex: 1, alignItems: 'center', gap: 8 },
  ringBox: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  percent: { color: palette.text, fontSize: 18, fontWeight: '800' },
  name: { color: palette.text, fontSize: 14, fontWeight: '700' },
  label: { color: palette.textMuted, fontSize: 12, textAlign: 'center' },
  empty: { minHeight: 56, marginBottom: 20, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  emptyText: { flex: 1, color: palette.text, fontSize: 15, fontWeight: '600' },
}));

/** Mark a goal celebrated for this week, so the party happens once. Returns true the first time. */
async function celebrateOnce(typeId: string): Promise<boolean> {
  const key = `goal-celebrated:${getWeekDates(new Date(), 1)[0]}:${typeId}`;
  try {
    const seen = await Promise.race([Storage.getItemAsync(key), new Promise<string | null>((resolve) => setTimeout(() => resolve('timeout'), 800))]);
    if (seen) return false;
    await Storage.setItemAsync(key, toLocalDateString(Date.now()));
    return true;
  } catch {
    return false;
  }
}

function Ring({ entry }: { entry: GoalEntry }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  const { fraction, reached } = entry.progress;
  const radius = (SIZE - STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = useSharedValue(reduce ? fraction : 0);
  const pop = useSharedValue(1);
  React.useEffect(() => {
    progress.set(reduce ? fraction : withTiming(fraction, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [fraction, reduce, progress]);
  React.useEffect(() => {
    if (!reached) return;
    let active = true;
    void celebrateOnce(entry.typeId).then((first) => {
      if (!active || !first) return;
      tap();
      if (!reduce) pop.set(withSequence(withSpring(1.18, { damping: 5, stiffness: 300 }), withSpring(1)));
    });
    return () => { active = false; };
  }, [reached, entry.typeId, reduce, pop]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - progress.get()) }));
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const color = reached ? palette.success : palette.accent;
  return (
    <View style={styles.item} accessible accessibilityLabel={`${entry.label} goal: ${entry.progress.label}${reached ? ', reached' : ''}`}>
      <Animated.View style={[styles.ringBox, popStyle]}>
        <Svg width={SIZE} height={SIZE} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={radius} stroke={palette.surfaceMuted} strokeWidth={STROKE} fill="none" />
          <AnimatedCircle cx={SIZE / 2} cy={SIZE / 2} r={radius} stroke={color} strokeWidth={STROKE} fill="none" strokeLinecap="round" strokeDasharray={circumference} animatedProps={arc} />
        </Svg>
        <View style={styles.center}>{reached ? <Icon name="check" size={28} color={palette.success} strokeWidth={3} /> : <Text style={styles.percent}>{Math.round(fraction * 100)}%</Text>}</View>
      </Animated.View>
      <Text style={styles.name}>{entry.label}</Text>
      <Text style={styles.label}>{entry.progress.label}</Text>
    </View>
  );
}

/** Weekly goal rings on Home, or a prompt to set a goal. */
export function GoalRings({ entries, onSetGoal }: { entries: GoalEntry[]; onSetGoal: () => void }) {
  const styles = useStyles();
  const { palette } = useTheme();
  if (!entries.length) {
    return (
      <PressableScale accessibilityRole="button" accessibilityLabel="Set a weekly goal" onPress={onSetGoal} style={styles.empty}>
        <Icon name="trophy" size={22} color={palette.gold} strokeWidth={2} />
        <Text style={styles.emptyText}>Set a weekly goal</Text>
        <Icon name="chevron-right" size={18} color={palette.textMuted} />
      </PressableScale>
    );
  }
  return <View style={styles.card}>{entries.map((entry) => <Ring key={entry.typeId} entry={entry} />)}</View>;
}
