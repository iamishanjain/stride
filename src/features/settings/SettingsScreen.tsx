import React from 'react';
import { SafeAreaView, ScrollView, Switch, View } from 'react-native';
import { ACTIVITY_TYPE_LIST } from '../tracking/config/activityTypes';
import { MAP_STYLES } from '../share/config/mapStyles';
import { ThemePreference, WeeklyGoal, useSettingsStore } from './settingsStore';
import { createStyles, radii, spacing, TOUCH, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { Chip, PressableScale } from '../../ui/UiComponents';

const useStyles = createStyles((palette) => ({
  safe: { flex: 1, backgroundColor: palette.canvas },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  back: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: palette.text, fontSize: 16, fontWeight: '600', marginRight: TOUCH },
  content: { paddingHorizontal: spacing.lg, paddingBottom: 48 },
  title: { color: palette.text, fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, marginTop: 8, marginBottom: 20 },
  section: { color: palette.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 },
  card: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, padding: 16, marginBottom: 20, gap: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: TOUCH },
  rowText: { flex: 1, paddingRight: 12 },
  label: { color: palette.text, fontSize: 16, fontWeight: '600' },
  hint: { color: palette.textMuted, fontSize: 13, marginTop: 2 },
  goalTitle: { color: palette.text, fontSize: 15, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepButton: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: palette.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: palette.text, fontSize: 22, fontWeight: '700' },
  stepValue: { minWidth: 96, textAlign: 'center', color: palette.text, fontSize: 20, fontWeight: '800' },
}));

const THEMES: { id: ThemePreference; label: string }[] = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

/** A weekly goal for one activity type: pick distance or time, then step the target. */
function GoalEditor({ typeId, label }: { typeId: 'running' | 'ride'; label: string }) {
  const styles = useStyles();
  const goal = useSettingsStore((state) => state.goals[typeId]);
  const units = useSettingsStore((state) => state.units);
  const setGoal = useSettingsStore((state) => state.setGoal);
  const defaultTarget = (metric: WeeklyGoal['metric']) => (metric === 'time' ? 120 : units === 'imperial' ? 15 : typeId === 'ride' ? 100 : 20);
  const step = goal?.metric === 'time' ? 15 : typeId === 'ride' ? 10 : 5;
  const unitLabel = goal?.metric === 'time' ? 'min' : units === 'imperial' ? 'mi' : 'km';
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.goalTitle}>{label}</Text>
      <View style={styles.chips}>
        <Chip label="No goal" active={goal == null} onPress={() => setGoal(typeId, null)} />
        <Chip label="Distance" active={goal?.metric === 'distance'} onPress={() => setGoal(typeId, { metric: 'distance', target: goal?.metric === 'distance' ? goal.target : defaultTarget('distance') })} />
        <Chip label="Time" active={goal?.metric === 'time'} onPress={() => setGoal(typeId, { metric: 'time', target: goal?.metric === 'time' ? goal.target : defaultTarget('time') })} />
      </View>
      {goal && (
        <View style={styles.stepper}>
          <PressableScale accessibilityRole="button" accessibilityLabel={`Decrease ${label} goal`} onPress={() => setGoal(typeId, { ...goal, target: Math.max(step, goal.target - step) })} style={styles.stepButton}><Text style={styles.stepText}>−</Text></PressableScale>
          <Text style={styles.stepValue} accessibilityLiveRegion="polite">{goal.target} {unitLabel}</Text>
          <PressableScale accessibilityRole="button" accessibilityLabel={`Increase ${label} goal`} onPress={() => setGoal(typeId, { ...goal, target: goal.target + step })} style={styles.stepButton}><Text style={styles.stepText}>+</Text></PressableScale>
          <Text style={styles.hint}>per week</Text>
        </View>
      )}
    </View>
  );
}

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const settings = useSettingsStore();
  const switchColors = { trackColor: { false: palette.line, true: palette.accent }, thumbColor: '#FFFFFF' };
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <PressableScale accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}><Icon name="chevron-left" size={26} color={palette.text} /></PressableScale>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Settings</Text>

        <Text style={styles.section}>Units</Text>
        <View style={styles.card}>
          <View style={styles.chips}>
            <Chip label="Kilometres" active={settings.units === 'metric'} onPress={() => settings.update({ units: 'metric' })} />
            <Chip label="Miles" active={settings.units === 'imperial'} onPress={() => settings.update({ units: 'imperial' })} />
          </View>
          <Text style={styles.hint}>{settings.units === 'imperial' ? 'Distance in miles, pace in min/mi, speed in mph, splits every mile.' : 'Distance in kilometres, pace in min/km, speed in km/h, splits every kilometre.'}</Text>
        </View>

        <Text style={styles.section}>Appearance</Text>
        <View style={styles.card}>
          <View style={styles.chips}>
            {THEMES.map((t) => <Chip key={t.id} label={t.label} active={settings.theme === t.id} onPress={() => settings.update({ theme: t.id })} />)}
          </View>
          <Text style={styles.label}>Default map style for sharing</Text>
          <View style={styles.chips}>
            {MAP_STYLES.map((m) => <Chip key={m.id} label={m.label} active={settings.defaultMapStyle === m.id} onPress={() => settings.update({ defaultMapStyle: m.id })} />)}
          </View>
        </View>

        <Text style={styles.section}>While recording</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowText}><Text style={styles.label}>Audio cues</Text><Text style={styles.hint}>Announces each {settings.units === 'imperial' ? 'mile' : 'kilometre'} with your pace or speed.</Text></View>
            <Switch value={settings.audioCues} onValueChange={(audioCues) => settings.update({ audioCues })} accessibilityLabel="Audio cues" {...switchColors} />
          </View>
          <View style={styles.row}>
            <View style={styles.rowText}><Text style={styles.label}>Haptics</Text><Text style={styles.hint}>Taps and confirmations you can feel.</Text></View>
            <Switch value={settings.haptics} onValueChange={(haptics) => settings.update({ haptics })} accessibilityLabel="Haptics" {...switchColors} />
          </View>
        </View>

        <Text style={styles.section}>Weekly goals</Text>
        <View style={styles.card}>
          {ACTIVITY_TYPE_LIST.map((type) => <GoalEditor key={type.id} typeId={type.id} label={type.label === 'Run' ? 'Running' : 'Riding'} />)}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
