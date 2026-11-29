import React from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInUp, ZoomIn } from 'react-native-reanimated';
import { Activity } from '../types/tracking.types';
import { Achievement, achievementText, sortAchievements } from '../../achievements/timeline';
import { getAchievementsByActivity } from '../../../database/repositories/ActivityRepository';
import { describeActivity } from '../services/ActivityFormat';
import { formatDuration } from '../services/PaceCalculator';
import { useUnits } from '../../settings/useUnits';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { Confetti } from '../../../ui/Confetti';
import { RouteThumbnail } from '../../../ui/RouteThumbnail';
import { CountUp, tap, useReducedMotion } from '../../../ui/motion';

type Props = { activity: Activity; onShare: () => void; onDone: () => void };

const useStyles = createStyles((palette) => ({
  root: { flex: 1, backgroundColor: palette.canvas },
  content: { padding: 20, paddingBottom: 40, alignItems: 'center' },
  eyebrow: { color: palette.accent, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1.2, marginTop: 12 },
  title: { color: palette.text, fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8, textAlign: 'center', marginTop: 4 },
  routeCard: { width: '100%', height: 200, marginTop: 20, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  hero: { flexDirection: 'row', alignItems: 'baseline', marginTop: 20 },
  heroNumber: { color: palette.text, fontSize: 72, lineHeight: 78, fontWeight: '800', letterSpacing: -2.5, padding: 0 },
  heroUnit: { color: palette.textMuted, fontSize: 22, fontWeight: '600', marginLeft: 6 },
  row: { flexDirection: 'row', gap: 12, width: '100%', marginTop: 16 },
  stat: { flex: 1, padding: 14, borderRadius: radii.md, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  statValue: { color: palette.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  statLabel: { color: palette.textMuted, fontSize: 12, marginTop: 2 },
  medals: { width: '100%', marginTop: 20, gap: 8 },
  medalsTitle: { color: palette.text, fontSize: 18, fontWeight: '700', marginBottom: 4 },
  medal: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radii.md, backgroundColor: palette.surfaceMuted },
  medalIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  medalText: { flex: 1, color: palette.text, fontSize: 16, fontWeight: '700' },
  actions: { width: '100%', gap: 10, marginTop: 24 },
  primary: { minHeight: 56, borderRadius: radii.pill, backgroundColor: palette.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: palette.textOnAccent, fontSize: 16, fontWeight: '700' },
  secondary: { minHeight: 52, borderRadius: radii.pill, backgroundColor: palette.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: palette.text, fontSize: 16, fontWeight: '700' },
}));

/** The moment after Finish: confetti once, numbers counting up, the route drawing itself, medals, Share. */
export function PostActivitySummary({ activity, onShare, onDone }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const units = useUnits();
  const reduce = useReducedMotion();
  const headline = describeActivity(activity, units.sys);
  const [achievements, setAchievements] = React.useState<Achievement[]>([]);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const type = activity.sportType === 'ride' ? 'ride' : 'running';

  // Records are rebuilt right after the save, so look them up a moment later.
  React.useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void getAchievementsByActivity().then((all) => {
        if (!active) return;
        const earned = sortAchievements(all[activity.id] ?? []);
        setAchievements(earned);
        if (earned.length) tap();
      }).catch(() => undefined);
    }, 700);
    return () => { active = false; clearTimeout(timer); };
  }, [activity.id]);

  return (
    <View style={styles.root} onLayout={(event) => setSize(event.nativeEvent.layout)}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>{type === 'ride' ? 'Ride complete' : 'Run complete'}</Text>
        <Text style={styles.title}>Nice work</Text>
        <View style={styles.routeCard}>
          {activity.points.length > 1
            ? <RouteThumbnail points={activity.points} width={size.width ? size.width - 42 : 300} height={200} color={palette.accent} strokeWidth={4} padding={24} animate />
            : <Icon name="map" size={26} color={palette.textMuted} />}
        </View>
        <View style={styles.hero} accessibilityLabel={`${units.distance(activity.distanceMeters)} ${units.distanceUnit}`}>
          <CountUp value={Number(units.distance(activity.distanceMeters))} decimals={2} style={styles.heroNumber} />
          <Text style={styles.heroUnit}>{units.distanceUnit}</Text>
        </View>
        <View style={styles.row}>
          <View style={styles.stat}><Text style={styles.statValue}>{headline.time.value}</Text><Text style={styles.statLabel}>{headline.time.label}</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{headline.primary.value}</Text><Text style={styles.statLabel}>{headline.primary.label} {headline.primary.unit}</Text></View>
          {headline.time.label === 'Moving' && <View style={styles.stat}><Text style={styles.statValue}>{formatDuration(activity.elapsedSeconds)}</Text><Text style={styles.statLabel}>Total time</Text></View>}
        </View>
        {achievements.length > 0 && (
          <View style={styles.medals}>
            <Text style={styles.medalsTitle}>{achievements.length === 1 ? 'New achievement' : `${achievements.length} new achievements`}</Text>
            {achievements.map((a, i) => (
              <Animated.View key={a.kind} entering={reduce ? undefined : ZoomIn.delay(i * 140).springify().damping(11)} style={styles.medal}>
                <View style={styles.medalIcon}><Icon name="medal" size={22} color={palette.gold} strokeWidth={2} /></View>
                <Text style={styles.medalText}>{achievementText(a.kind, type)}</Text>
              </Animated.View>
            ))}
          </View>
        )}
        <Animated.View entering={reduce ? undefined : FadeInUp.delay(400).duration(350)} style={styles.actions}>
          <PressableScale accessibilityRole="button" haptic style={styles.primary} onPress={onShare}><Icon name="share" size={20} color={palette.textOnAccent} /><Text style={styles.primaryText}>Share</Text></PressableScale>
          <PressableScale accessibilityRole="button" style={styles.secondary} onPress={onDone}><Text style={styles.secondaryText}>Done</Text></PressableScale>
        </Animated.View>
      </ScrollView>
      <Confetti width={size.width} height={size.height} />
    </View>
  );
}
