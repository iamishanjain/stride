import React from 'react';
import { View } from 'react-native';
import { ActivityTypeConfig } from '../config/activityTypes';
import { buildLiveStats, LiveStatInput } from '../services/LiveStats';
import { createStyles, radii } from '../../../ui/theme';
import { Text } from '../../../ui/Text';

type Props = { type: ActivityTypeConfig; input: LiveStatInput };

const useStyles = createStyles((palette) => ({
  hero: { alignItems: 'center', paddingTop: 2 },
  heroValue: { color: palette.text, fontSize: 64, lineHeight: 70, fontWeight: '800', letterSpacing: -2 },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  heroUnit: { color: palette.textMuted, fontSize: 20, fontWeight: '600' },
  heroLabel: { color: palette.textMuted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  stopped: { alignSelf: 'center', backgroundColor: palette.accentSoft, borderRadius: radii.pill, paddingHorizontal: 12, minHeight: 28, justifyContent: 'center', marginBottom: 6 },
  stoppedText: { color: palette.accent, fontSize: 13, fontWeight: '700' },
  grid: { marginTop: 24, flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, rowGap: 16, paddingTop: 20, borderTopWidth: 1, borderTopColor: palette.line },
  cell: { width: '50%' },
  value: { color: palette.text, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  label: { color: palette.textMuted, fontSize: 12, fontWeight: '500', marginTop: 1 },
}));

/** Hero stat plus an optional grid. Shared by every activity type; the type decides what the numbers are. */
export function LiveStatsPanel({ type, input }: Props) {
  const styles = useStyles();
  const stats = buildLiveStats(type, input);
  return (
    <View>
      {input.autoPaused && (
        <View style={styles.stopped} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Text style={styles.stoppedText}>Stopped · auto-paused</Text>
        </View>
      )}
      <View style={styles.hero} accessibilityLabel={`${stats.hero.label} ${stats.hero.value} ${stats.hero.unit}`}>
        <View style={styles.heroRow}>
          <Text style={styles.heroValue}>{stats.hero.value}</Text>
          <Text style={styles.heroUnit}>{stats.hero.unit}</Text>
        </View>
        <Text style={styles.heroLabel}>{stats.hero.label}</Text>
      </View>
    </View>
  );
}

/** Secondary stats. Lives below the controls in the sheet so the controls stay reachable when it is collapsed. */
export function LiveStatsGrid({ type, input }: Props) {
  const styles = useStyles();
  const stats = buildLiveStats(type, input);
  return (
    <View style={styles.grid}>
      {stats.cells.map((cell) => (
        <View key={cell.label} style={styles.cell}>
          <Text style={styles.value}>{cell.value}</Text>
          <Text style={styles.label}>{cell.label}</Text>
        </View>
      ))}
    </View>
  );
}
