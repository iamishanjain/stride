import React from 'react';
import { SafeAreaView, ScrollView, View } from 'react-native';
import { PersonalBest, getPersonalBests } from '../../database/repositories/ActivityRepository';
import { formatRecord, recordLabel } from './recordsFormat';
import { createStyles, radii, spacing, TOUCH, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { PressableScale } from '../../ui/UiComponents';
import { Appear } from '../../ui/motion';

type Props = { onBack: () => void; onSelect: (activityId: string) => void };

const useStyles = createStyles((palette) => ({
  safe: { flex: 1, backgroundColor: palette.canvas },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  back: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: palette.text, fontSize: 16, fontWeight: '600', marginRight: TOUCH },
  content: { paddingHorizontal: spacing.lg, paddingBottom: 48 },
  title: { color: palette.text, fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, marginTop: 8 },
  subtitle: { color: palette.textMuted, fontSize: 15, marginTop: 2, marginBottom: 20 },
  kind: { color: palette.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 },
  group: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, marginBottom: 20, overflow: 'hidden' },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: palette.line },
  rowFirst: { borderTopWidth: 0 },
  medal: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  label: { color: palette.text, fontSize: 16, fontWeight: '600' },
  date: { color: palette.textMuted, fontSize: 13, marginTop: 1 },
  value: { color: palette.text, fontSize: 18, fontWeight: '800', textAlign: 'right' },
  secondary: { color: palette.textMuted, fontSize: 12, textAlign: 'right' },
  empty: { color: palette.textMuted, fontSize: 15, padding: 20 },
}));

/** Personal bests per type, each linking to the activity that set it. */
export function RecordsScreen({ onBack, onSelect }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const [bests, setBests] = React.useState<{ running: PersonalBest[]; ride: PersonalBest[] } | null>(null);
  React.useEffect(() => {
    let active = true;
    void Promise.all([getPersonalBests('running'), getPersonalBests('ride')])
      .then(([running, ride]) => { if (active) setBests({ running, ride }); })
      .catch(() => { if (active) setBests({ running: [], ride: [] }); });
    return () => { active = false; };
  }, []);

  const group = (title: string, type: 'running' | 'ride', list: PersonalBest[]) => (
    <View key={type}>
      <Text style={styles.kind}>{title}</Text>
      <View style={styles.group}>
        {list.length === 0 && <Text style={styles.empty}>Records appear here after your first {type === 'ride' ? 'ride' : 'run'}.</Text>}
        {list.map((best, index) => {
          const { primary, secondary } = formatRecord(best.kind, best.value);
          return (
            <PressableScale key={best.kind} accessibilityRole="button" accessibilityLabel={`${recordLabel(best.kind, type)}, ${primary}`} onPress={() => onSelect(best.activityId)} style={[styles.row, index === 0 && styles.rowFirst]}>
              <View style={styles.medal}><Icon name="medal" size={20} color={palette.gold} strokeWidth={2} /></View>
              <View style={styles.grow}>
                <Text style={styles.label}>{recordLabel(best.kind, type)}</Text>
                <Text style={styles.date}>{new Date(best.startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
              </View>
              <View><Text style={styles.value}>{primary}</Text>{secondary ? <Text style={styles.secondary}>{secondary}</Text> : null}</View>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <PressableScale accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}><Icon name="chevron-left" size={26} color={palette.text} /></PressableScale>
        <Text style={styles.headerTitle}>Records</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Appear>
          <Text style={styles.title}>Personal bests</Text>
          <Text style={styles.subtitle}>Runs and rides are ranked separately.</Text>
        </Appear>
        {bests && group('Running', 'running', bests.running)}
        {bests && group('Riding', 'ride', bests.ride)}
      </ScrollView>
    </SafeAreaView>
  );
}
