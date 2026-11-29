import React from 'react';
import { View } from 'react-native';
import { ActivityTotals } from '../../../database/repositories/ActivityRepository';
import { createStyles, radii } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { averagePaceMinutesPerKilometer, formatDuration, formatPace, formatSpeedKmh } from '../../tracking/services/PaceCalculator';

type Props = { totals: ActivityTotals; rideTotals: ActivityTotals };

const useStyles = createStyles((palette) => ({
  heading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 },
  title: { color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 },
  caption: { color: palette.textMuted, fontSize: 13, fontWeight: '500' },
  panel: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, marginBottom: 12 },
  row: { flexDirection: 'row', padding: 16 },
  divider: { height: 1, backgroundColor: palette.line, marginHorizontal: 16 },
  cell: { flex: 1 },
  value: { color: palette.text, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 },
  label: { color: palette.textMuted, fontSize: 12, fontWeight: '500', marginTop: 2 },
  kind: { color: palette.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 16, paddingTop: 14 },
}));

function Cell({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return <View style={styles.cell}><Text style={styles.value}>{value}</Text><Text style={styles.label}>{label}</Text></View>;
}

export function ProgressOverview({ totals, rideTotals }: Props) {
  const styles = useStyles();
  const averagePace = averagePaceMinutesPerKilometer(totals.distanceMeters, totals.elapsedSeconds);
  const rideAvgSpeed = rideTotals.elapsedSeconds > 0 ? formatSpeedKmh(rideTotals.distanceMeters / rideTotals.elapsedSeconds) : '--';
  return (
    <View>
      <View style={styles.heading}>
        <Text style={styles.title}>All time</Text>
        <Text style={styles.caption}>{totals.count + rideTotals.count} {totals.count + rideTotals.count === 1 ? 'activity' : 'activities'}</Text>
      </View>
      <View style={styles.panel}>
        <Text style={styles.kind}>Running</Text>
        <View style={styles.row}>
          <Cell value={`${(totals.distanceMeters / 1000).toFixed(1)} km`} label={`${totals.count} ${totals.count === 1 ? 'run' : 'runs'}`} />
          <Cell value={formatDuration(totals.elapsedSeconds)} label="Time" />
          <Cell value={averagePace == null ? '--:--' : formatPace(averagePace)} label="Avg pace /km" />
        </View>
        {rideTotals.count > 0 && (
          <>
            <View style={styles.divider} />
            <Text style={styles.kind}>Riding</Text>
            <View style={styles.row}>
              <Cell value={`${(rideTotals.distanceMeters / 1000).toFixed(1)} km`} label={`${rideTotals.count} ${rideTotals.count === 1 ? 'ride' : 'rides'}`} />
              <Cell value={formatDuration(rideTotals.elapsedSeconds)} label="Moving time" />
              <Cell value={rideAvgSpeed} label="Avg speed km/h" />
            </View>
          </>
        )}
      </View>
    </View>
  );
}
