import React from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, withDelay, withTiming } from 'react-native-reanimated';
import { toLocalDateString } from '../../../database/utils/databaseUtils';
import { useStreak, useWeekDistances } from '../../activities/hooks/useActivityStats';
import { getWeekDates } from '../../activities/utils/week';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { useUnits } from '../../settings/useUnits';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { CountUp, useReducedMotion } from '../../../ui/motion';

const BAR_MAX = 56;

const useStyles = createStyles((palette) => ({
  card: { marginBottom: 28, padding: 20, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  eyebrow: { color: palette.textMuted, fontSize: 13, fontWeight: '600' },
  hero: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  heroNumber: { color: palette.text, fontSize: 56, lineHeight: 62, fontWeight: '800', letterSpacing: -2, padding: 0 },
  heroUnit: { color: palette.textMuted, fontSize: 20, fontWeight: '600', marginLeft: 6 },
  split: { color: palette.textMuted, fontSize: 13, marginTop: 2 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: palette.accentSoft, borderRadius: radii.pill, paddingHorizontal: 10, minHeight: 28 },
  streakText: { color: palette.accent, fontSize: 13, fontWeight: '700' },
  chart: { height: BAR_MAX + 30, flexDirection: 'row', gap: 8, marginTop: 20 },
  day: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
  barTrack: { height: BAR_MAX, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: 14, borderRadius: 7, backgroundColor: palette.accent },
  rideBar: { backgroundColor: palette.amber, marginBottom: 2 },
  empty: { width: 14, height: 6, borderRadius: 3, backgroundColor: palette.line },
  dayLabel: { color: palette.textMuted, fontSize: 12, fontWeight: '600' },
  dayLabelToday: { color: palette.text, fontWeight: '800' },
  todayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: palette.accent, position: 'absolute', bottom: -8 },
}));

/** A bar that grows from the baseline on the UI thread. */
function GrowBar({ height, style, delay }: { height: number; style: object; delay: number }) {
  const reduce = useReducedMotion();
  const animated = useAnimatedStyle(() => ({ height: reduce ? height : withDelay(delay, withTiming(height, { duration: 500 })) }));
  return <Animated.View style={[style, animated]} />;
}

type Props = { selectedDate: Date; onSelect?: (date: Date) => void };

export function WeeklyActivityCalendar({ selectedDate }: Props) {
  const styles = useStyles();
  const units = useUnits();
  const { palette } = useTheme();
  // Monday-first everywhere (bars, labels, totals) so the views can never disagree.
  const weekDates = React.useMemo(() => getWeekDates(selectedDate, 1), [selectedDate]);
  const distances = useWeekDistances(weekDates);
  const streak = useStreak();
  const weekDays = weekDates.map((dateString) => {
    const [year, month, day] = dateString.split('-').map(Number);
    const runMeters = distances.running[dateString] ?? 0;
    const rideMeters = distances.ride[dateString] ?? 0;
    return { dateString, date: new Date(year, month - 1, day), runMeters, rideMeters, distanceMeters: runMeters + rideMeters };
  });
  const weekRunMeters = weekDays.reduce((total, day) => total + day.runMeters, 0);
  const weekRideMeters = weekDays.reduce((total, day) => total + day.rideMeters, 0);
  const weekKm = Number(units.distance(weekRunMeters + weekRideMeters, 1));
  const peak = Math.max(...weekDays.map((day) => day.distanceMeters), 0);
  const today = toLocalDateString(new Date().getTime());
  const scale = (meters: number) => (peak > 0 ? Math.max(6, (meters / peak) * BAR_MAX) : 0);

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View>
          <Text style={styles.eyebrow}>This week</Text>
          <View style={styles.hero}>
            <CountUp value={weekKm} decimals={1} style={styles.heroNumber} />
            <Text style={styles.heroUnit}>{units.distanceUnit}</Text>
          </View>
          {weekRideMeters > 0 && (
            <Text style={styles.split}>{units.distance(weekRunMeters, 1)} {units.distanceUnit} running · {units.distance(weekRideMeters, 1)} {units.distanceUnit} riding</Text>
          )}
        </View>
        {streak > 0 && (
          <View style={styles.streak} accessibilityLabel={`${streak} day streak`}>
            <Icon name="flame" size={14} color={palette.accent} />
            <Text style={styles.streakText}>{streak} day{streak === 1 ? '' : 's'}</Text>
          </View>
        )}
      </View>
      <View style={styles.chart} accessibilityLabel={`Weekly distance ${weekKm.toFixed(1)} ${units.sys === 'imperial' ? 'miles' : 'kilometres'}`}>
        {weekDays.map(({ date, dateString, distanceMeters, runMeters, rideMeters }, index) => {
          const isToday = dateString === today;
          return (
            <View key={dateString} style={styles.day}>
              <View style={styles.barTrack}>
                {distanceMeters === 0 && <View style={styles.empty} />}
                {rideMeters > 0 && <GrowBar height={scale(rideMeters)} delay={index * 50} style={[styles.bar, styles.rideBar]} />}
                {runMeters > 0 && <GrowBar height={scale(runMeters)} delay={index * 50} style={styles.bar} />}
              </View>
              <Text style={[styles.dayLabel, isToday && styles.dayLabelToday]}>
                {date.toLocaleDateString(undefined, { weekday: 'narrow' })}
              </Text>
              {isToday && <View style={styles.todayDot} />}
            </View>
          );
        })}
      </View>
    </View>
  );
}
