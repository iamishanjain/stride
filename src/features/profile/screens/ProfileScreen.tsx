import React from 'react';
import { Image, ScrollView, View } from 'react-native';
import { GoogleSignIn } from '../components/GoogleSignIn';
import { GoogleProfile } from '../types/profile.types';
import { ActivityTotals } from '../../../database/repositories/ActivityRepository';
import { formatDuration, paceSecondsPerKm } from '../../tracking/services/PaceCalculator';
import { useUnits } from '../../settings/useUnits';
import { createStyles, radii, spacing, TOUCH, useTheme } from '../../../ui/theme';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { Text } from '../../../ui/Text';
import { Appear } from '../../../ui/motion';
import { ActivityHeatmap } from '../../goals/ActivityHeatmap';

type Props = { profile: GoogleProfile | null; onProfile: (profile: GoogleProfile) => void; totals: ActivityTotals; rideTotals: ActivityTotals; onOpenRecords: () => void; onOpenSettings: () => void; onOpenDay: (date: string) => void };
type Row = { label: string; value: string };

const useStyles = createStyles((palette) => ({
  content: { paddingHorizontal: spacing.lg, paddingTop: 24, paddingBottom: 104, flexGrow: 1 },
  hero: { alignItems: 'center', marginBottom: 24 },
  avatar: { width: 88, height: 88, borderRadius: 44 },
  avatarFallback: { width: 88, height: 88, borderRadius: 44, backgroundColor: palette.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: palette.accent, fontSize: 36, fontWeight: '800' },
  name: { color: palette.text, fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5, marginTop: 12 },
  email: { color: palette.textMuted, fontSize: 14, marginTop: 2 },
  card: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, padding: 16, marginBottom: 20 },
  cardLabel: { color: palette.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 12 },
  sectionTitle: { color: palette.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, marginBottom: 12 },
  recordsRow: { minHeight: TOUCH + 8, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, marginBottom: 20, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  recordsText: { flex: 1, color: palette.text, fontSize: 16, fontWeight: '600' },
  list: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, marginBottom: 20 },
  listKind: { color: palette.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: palette.line },
  rowFirst: { borderTopWidth: 0 },
  rowLabel: { color: palette.textMuted, fontSize: 15 },
  rowValue: { color: palette.text, fontSize: 16, fontWeight: '700' },
}));

function Group({ title, rows }: { title: string; rows: Row[] }) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      <Text style={styles.listKind}>{title}</Text>
      {rows.map((row, index) => (
        <View key={row.label} style={[styles.row, index === 0 && styles.rowFirst]}>
          <Text style={styles.rowLabel}>{row.label}</Text>
          <Text style={styles.rowValue}>{row.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function ProfileScreen({ profile, onProfile, totals, rideTotals, onOpenRecords, onOpenSettings, onOpenDay }: Props) {
  const { palette } = useTheme();
  const styles = useStyles();
  const units = useUnits();
  const averagePace = paceSecondsPerKm(totals.distanceMeters, totals.elapsedSeconds);
  const runRows: Row[] = [
    { label: 'Runs', value: String(totals.count) },
    { label: 'Distance', value: `${units.distance(totals.distanceMeters, 1)} ${units.distanceUnit}` },
    { label: 'Time', value: formatDuration(totals.elapsedSeconds) },
    { label: 'Average pace', value: `${units.pace(averagePace)} ${units.paceUnit}` },
    { label: 'Longest run', value: `${units.distance(totals.longestDistanceMeters)} ${units.distanceUnit}` },
  ];
  const rideRows: Row[] = [
    { label: 'Rides', value: String(rideTotals.count) },
    { label: 'Distance', value: `${units.distance(rideTotals.distanceMeters, 1)} ${units.distanceUnit}` },
    { label: 'Moving time', value: formatDuration(rideTotals.elapsedSeconds) },
    { label: 'Average speed', value: `${rideTotals.elapsedSeconds > 0 ? units.speed(rideTotals.distanceMeters / rideTotals.elapsedSeconds) : '--'} ${units.speedUnit}` },
    { label: 'Longest ride', value: `${units.distance(rideTotals.longestDistanceMeters)} ${units.distanceUnit}` },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Appear>
        <View style={styles.hero}>
          {profile?.photo ? (
            <Image source={{ uri: profile.photo }} style={styles.avatar} accessibilityLabel="Your profile photo" />
          ) : (
            <View style={styles.avatarFallback}><Text style={styles.avatarText}>{profile?.name?.charAt(0).toUpperCase() ?? 'S'}</Text></View>
          )}
          <Text style={styles.name}>{profile?.name ?? 'Athlete profile'}</Text>
          {profile?.email ? <Text style={styles.email}>{profile.email}</Text> : null}
        </View>
      </Appear>
      <Appear index={1}>
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Account</Text>
          <GoogleSignIn profile={profile} onProfile={onProfile} />
        </View>
      </Appear>
      <Appear index={2}>
        <PressableScale accessibilityRole="button" accessibilityLabel="Personal records" onPress={onOpenRecords} style={styles.recordsRow}>
          <Icon name="trophy" size={22} color={palette.gold} strokeWidth={2} />
          <Text style={styles.recordsText}>Personal records</Text>
          <Icon name="chevron-right" size={18} color={palette.textMuted} />
        </PressableScale>
        <PressableScale accessibilityRole="button" accessibilityLabel="Settings" onPress={onOpenSettings} style={styles.recordsRow}>
          <Icon name="settings" size={22} color={palette.textMuted} />
          <Text style={styles.recordsText}>Settings</Text>
          <Icon name="chevron-right" size={18} color={palette.textMuted} />
        </PressableScale>
        <ActivityHeatmap onOpenDay={onOpenDay} />
        <Text style={styles.sectionTitle}>All time</Text>
        <Group title="Running" rows={runRows} />
        {rideTotals.count > 0 && <Group title="Riding" rows={rideRows} />}
      </Appear>
    </ScrollView>
  );
}
