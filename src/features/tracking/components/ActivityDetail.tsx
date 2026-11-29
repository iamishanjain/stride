import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Activity } from '../types/tracking.types';
import { GoogleProfile } from '../../profile/types/profile.types';
import { TrackingMap } from './TrackingMap';
import { calculateSplits, getElevationStats, summarizeActivity } from '../services/ActivityAnalytics';
import { useUnits } from '../../settings/useUnits';
import { activityTitle } from '../services/ActivityFormat';
import { formatDuration, paceSecondsPerKm } from '../services/PaceCalculator';
import { getActivityType } from '../config/activityTypes';
import { SplitsSection } from './SplitsSection';
import { PaceSection } from './PaceSection';
import { ElevationSection } from './ElevationSection';
import { updateActivity } from '../../../database/repositories/ActivityRepository';
import { createStyles, radii, TOUCH, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { Appear, useReducedMotion } from '../../../ui/motion';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

type Props = { activity: Activity; profile: GoogleProfile | null; onBack: () => void; onShare: () => void };
type DetailMetric = { label: string; value: string };

const useStyles = createStyles((palette) => ({
  page: { flex: 1, backgroundColor: palette.canvas },
  content: { paddingBottom: 48 },
  header: { height: 56, backgroundColor: palette.canvas, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: palette.text, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  headerCenter: { flex: 1, height: TOUCH, justifyContent: 'center' },
  headerAbs: { position: 'absolute', left: 0, right: 0 },
  mapWrap: { height: 280, backgroundColor: palette.mapBackground, overflow: 'hidden' },
  intro: { paddingHorizontal: 20, paddingTop: 20 },
  meta: { color: palette.textMuted, fontSize: 13, fontWeight: '500', marginBottom: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleInput: { flex: 1, color: palette.text, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.5, padding: 0, minHeight: TOUCH },
  notesInput: { color: palette.text, fontSize: 15, lineHeight: 22, padding: 0, marginTop: 4, minHeight: 28 },
  shareButton: { marginHorizontal: 20, marginTop: 20, minHeight: 52, borderRadius: radii.pill, backgroundColor: palette.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  shareText: { color: palette.textOnAccent, fontSize: 16, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 20, marginHorizontal: 20, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  stat: { width: '50%', padding: 16, borderBottomWidth: 1, borderBottomColor: palette.line },
  statLabel: { color: palette.textMuted, fontSize: 12, fontWeight: '500' },
  statValue: { color: palette.text, fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.5, marginTop: 2 },
  card: { backgroundColor: palette.surface, marginHorizontal: 20, borderRadius: radii.lg, padding: 20, marginTop: 16, borderWidth: 1, borderColor: palette.line },
  cardTitle: { color: palette.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  muted: { color: palette.textMuted, fontSize: 13, lineHeight: 19 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 },
  metricCard: { width: '50%', paddingVertical: 8, paddingRight: 8 },
  metricLabel: { color: palette.textMuted, fontSize: 12 },
  metricValue: { color: palette.text, fontSize: 17, fontWeight: '700', marginTop: 2 },
  rawHeader: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  expand: { color: palette.accent, fontSize: 22, fontWeight: '600', paddingHorizontal: 6 },
  rawColumnHeader: { color: palette.textMuted, fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  rawRow: { color: palette.text, fontFamily: 'monospace', fontSize: 12, lineHeight: 20 },
  source: { color: palette.textMuted, fontSize: 12, textAlign: 'center', marginTop: 24 },
}));

export function ActivityDetail({ activity, profile, onBack, onShare }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const units = useUnits();
  const type = getActivityType(activity.sportType);
  const isSpeed = type.primaryMetric === 'speed';
  const pace = paceSecondsPerKm(activity.distanceMeters, activity.elapsedSeconds);
  const elevation = useMemo(() => getElevationStats(activity.points), [activity.points]);
  // Splits come from the full route (the detail screen loads every point). Values stored when the activity
  // was saved win over recomputed ones, so the detail always agrees with the feed.
  const summary = useMemo(() => summarizeActivity(activity), [activity]);
  // Splits follow the chosen unit (a kilometre or a mile); everything stored stays per kilometre.
  const splits = useMemo(() => calculateSplits(activity, { stops: summary.stops, splitMeters: units.splitMeters }), [activity, summary.stops, units.splitMeters]);
  const maxSpeedMps = activity.maxSpeedMps ?? summary.maxSpeedMps;
  const stopCount = activity.stopCount ?? summary.stopCount;
  const movingSeconds = activity.movingSeconds ?? summary.movingSeconds;
  const avgMovingMps = movingSeconds > 0 && activity.distanceMeters > 0 ? activity.distanceMeters / movingSeconds : null;
  const stats: DetailMetric[] = isSpeed
    ? [
        { label: 'Distance', value: `${units.distance(activity.distanceMeters)} ${units.distanceUnit}` },
        { label: 'Avg moving speed', value: `${units.speed(avgMovingMps)} ${units.speedUnit}` },
        { label: 'Max speed', value: `${maxSpeedMps ? units.speed(maxSpeedMps) : '--'} ${units.speedUnit}` },
        { label: 'Moving time', value: formatDuration(movingSeconds) },
        { label: 'Total time', value: formatDuration(activity.elapsedSeconds) },
        { label: 'Stops', value: String(stopCount) },
        { label: 'Elevation gain', value: `${Math.round(elevation.gain)} m` },
      ]
    : [
        { label: 'Distance', value: `${units.distance(activity.distanceMeters)} ${units.distanceUnit}` },
        { label: 'Average pace', value: `${units.pace(pace)} ${units.paceUnit}` },
        { label: 'Duration', value: formatDuration(activity.elapsedSeconds) },
        { label: 'Elevation gain', value: `${Math.round(elevation.gain)} m` },
      ];
  const date = new Date(activity.startedAt);
  const [title, setTitle] = useState(activityTitle(activity));
  const [notes, setNotes] = useState(activity.notes ?? '');
  const [showRawData, setShowRawData] = useState(false);
  // Parallax: the map drifts at half the scroll speed and the header swaps "Activity" for the title as it scrolls away.
  const reduce = useReducedMotion();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => { scrollY.set(event.contentOffset.y); });
  const parallax = useAnimatedStyle(() => ({
    transform: [
      { translateY: reduce || Platform.OS === 'android' ? 0 : interpolate(scrollY.get(), [-200, 0, 280], [-100, 0, 140], 'clamp') },
      { scale: reduce || Platform.OS === 'android' ? 1 : interpolate(scrollY.get(), [-200, 0], [1.3, 1], 'clamp') },
    ],
  }));
  const headerTitle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [180, 260], [0, 1], 'clamp') }));
  const headerLabel = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.get(), [180, 260], [1, 0], 'clamp') }));

  const average = (values: number[]) => (values.length ? values.reduce((total, value) => total + value, 0) / values.length : null);
  const numbers = (pick: (point: Activity['points'][number]) => number | null | undefined) =>
    activity.points.map(pick).filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const hrValues = useMemo(() => numbers((point) => point.heartRate), [activity.points]); // eslint-disable-line react-hooks/exhaustive-deps
  const powerValues = useMemo(() => numbers((point) => point.powerWatts), [activity.points]); // eslint-disable-line react-hooks/exhaustive-deps
  const cadenceValues = useMemo(() => numbers((point) => point.cadence), [activity.points]); // eslint-disable-line react-hooks/exhaustive-deps
  const sensorMetrics: DetailMetric[] = [];
  const avgHr = average(hrValues);
  const avgPower = average(powerValues);
  const avgCadence = average(cadenceValues);
  if (avgHr != null) sensorMetrics.push({ label: 'Average heart rate', value: `${Math.round(avgHr)} bpm` });
  if (hrValues.length) sensorMetrics.push({ label: 'Peak heart rate', value: `${Math.round(Math.max(...hrValues))} bpm` });
  if (avgPower != null) sensorMetrics.push({ label: 'Average power', value: `${Math.round(avgPower)} W` });
  if (avgCadence != null) sensorMetrics.push({ label: 'Average cadence', value: `${Math.round(avgCadence)} spm` });

  const saveDetails = () => {
    const trimmed = title.trim();
    void updateActivity(activity.id, { title: trimmed && trimmed !== activityTitle({ ...activity, title: null }) ? trimmed : null, notes: notes.trim() || null })
      .catch(() => undefined);
  };

  return (
    <Animated.ScrollView style={styles.page} contentContainerStyle={styles.content} stickyHeaderIndices={[0]} keyboardShouldPersistTaps="handled" onScroll={onScroll} scrollEventThrottle={16}>
      <View style={styles.header}>
        <PressableScale accessibilityRole="button" accessibilityLabel="Back to activities" onPress={onBack} style={styles.iconButton}>
          <Icon name="chevron-left" size={26} color={palette.text} />
        </PressableScale>
        <View style={styles.headerCenter}>
          <Animated.Text style={[styles.headerTitle, styles.headerAbs, headerLabel]}>Activity</Animated.Text>
          <Animated.Text numberOfLines={1} style={[styles.headerTitle, styles.headerAbs, headerTitle]}>{title}</Animated.Text>
        </View>
        <PressableScale accessibilityRole="button" accessibilityLabel="Share activity" onPress={onShare} style={styles.iconButton}>
          <Icon name="share" size={22} color={palette.text} />
        </PressableScale>
      </View>
      <View style={styles.mapWrap}>
        <Animated.View style={[{ flex: 1 }, parallax]}>
          <TrackingMap points={activity.points} currentLocation={activity.points.at(-1) ?? null} finished colorBySpeed={type.speedColoredRoute} drawIn showMapTypeControl />
        </Animated.View>
      </View>
      <View style={styles.intro}>
        <Text style={styles.meta}>
          {profile?.name ?? 'You'} · {date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })} · {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        </Text>
        <View style={styles.titleRow}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            onBlur={saveDetails}
            accessibilityLabel="Activity title"
            placeholderTextColor={palette.textMuted}
            style={styles.titleInput}
            returnKeyType="done"
            maxLength={80}
          />
          <Icon name="pencil" size={18} color={palette.textMuted} />
        </View>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          onBlur={saveDetails}
          accessibilityLabel="Activity description"
          placeholder="How did it go? Add a description"
          placeholderTextColor={palette.textMuted}
          style={styles.notesInput}
          multiline
          maxLength={500}
        />
      </View>
      <PressableScale accessibilityRole="button" haptic style={styles.shareButton} onPress={onShare}>
        <Icon name="share" size={20} color={palette.textOnAccent} />
        <Text style={styles.shareText}>Share activity</Text>
      </PressableScale>
      <Appear>
        <View style={styles.statsGrid}>
          {stats.map((stat) => (
            <View key={stat.label} style={styles.stat}>
              <Text style={styles.statLabel}>{stat.label}</Text>
              <Text style={styles.statValue}>{stat.value}</Text>
            </View>
          ))}
        </View>
      </Appear>
      <SplitsSection splits={splits} metric={type.primaryMetric} />
      <PaceSection activity={activity} metric={type.primaryMetric} />
      <ElevationSection activity={activity} />
      {sensorMetrics.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sensors</Text>
          <View style={styles.metricGrid}>
            {sensorMetrics.map((metric) => (
              <View key={metric.label} style={styles.metricCard}><Text style={styles.metricLabel}>{metric.label}</Text><Text style={styles.metricValue}>{metric.value}</Text></View>
            ))}
          </View>
        </View>
      )}
      <View style={styles.card}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showRawData }} onPress={() => setShowRawData((value) => !value)} style={styles.rawHeader}>
          <View>
            <Text style={styles.cardTitle}>GPS samples</Text>
            <Text style={styles.muted}>{activity.points.length} recorded location points</Text>
          </View>
          <Text style={styles.expand}>{showRawData ? '−' : '+'}</Text>
        </Pressable>
        {showRawData && (activity.points.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <Text style={styles.rawColumnHeader}>Time  Latitude  Longitude  Altitude  Accuracy</Text>
              {activity.points.slice(0, 200).map((point) => (
                <Text key={point.timestamp} style={styles.rawRow}>{new Date(point.timestamp).toISOString()}  {point.latitude.toFixed(6)}  {point.longitude.toFixed(6)}  {point.altitude?.toFixed(1) ?? '—'}  {point.accuracy?.toFixed(1) ?? '—'}</Text>
              ))}
            </View>
          </ScrollView>
        ) : <Text style={styles.muted}>No GPS samples were recorded.</Text>)}
      </View>
      <Text style={styles.source}>Recorded with Stride</Text>
    </Animated.ScrollView>
  );
}
