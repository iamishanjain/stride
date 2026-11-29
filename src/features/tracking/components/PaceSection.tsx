import React from 'react';
import { View } from 'react-native';
import { Activity } from '../types/tracking.types';
import { calculatePaceSamples } from '../services/ActivityAnalytics';
import { useUnits } from '../../settings/useUnits';
import { PrimaryMetric } from '../config/activityTypes';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { downsample, LineChart, smooth } from '../../../ui/LineChart';

const useStyles = createStyles((palette) => ({
  section: { backgroundColor: palette.surface, borderRadius: radii.lg, padding: 20, marginHorizontal: 20, marginTop: 16, borderWidth: 1, borderColor: palette.line },
  title: { color: palette.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, marginBottom: 16 },
  empty: { color: palette.textMuted, fontSize: 14, lineHeight: 20, paddingVertical: 24, textAlign: 'center' },
}));

/** Pace (or speed) over the activity, smoothed. Faster is always higher on the chart. */
export function PaceSection({ activity, metric = 'pace' }: { activity: Activity; metric?: PrimaryMetric }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const units = useUnits();
  const bySpeed = metric === 'speed';
  const series = React.useMemo(() => {
    const paces = calculatePaceSamples(activity.points);
    // Speed in m/s from pace; the chart plots whichever the type is judged by.
    const speeds = paces.map((pace) => 1000 / pace);
    return downsample(smooth(speeds, 3), 90);
  }, [activity.points]);

  const fastest = series.length ? Math.max(...series) : 0;
  const slowest = series.length ? Math.min(...series) : 0;
  const label = (mps: number) => (bySpeed ? `${units.speed(mps, 0)} ${units.speedUnit}` : `${units.pace(1000 / mps)} ${units.paceUnit}`);

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{bySpeed ? 'Speed' : 'Pace'}</Text>
      {series.length > 1 ? (
        <LineChart
          values={series}
          color={palette.accent}
          height={140}
          topLabel={label(fastest)}
          bottomLabel={label(slowest)}
          scrubLabel={(mps) => label(mps)}
          accessibilityLabel={`${bySpeed ? 'Speed' : 'Pace'} over the activity, from ${label(slowest)} to ${label(fastest)}`}
        />
      ) : <Text style={styles.empty}>More GPS data is needed to show your {bySpeed ? 'speed' : 'pace'} trend.</Text>}
    </View>
  );
}
