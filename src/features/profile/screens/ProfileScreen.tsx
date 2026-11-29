import React from 'react';
import { Image, ScrollView, View } from 'react-native';
import { GoogleSignIn } from '../components/GoogleSignIn';
import { GoogleProfile } from '../types/profile.types';
import { ActivityTotals } from '../../../database/repositories/ActivityRepository';
import { averagePaceMinutesPerKilometer, formatDuration, formatPace, formatSpeedKmh } from '../../tracking/services/PaceCalculator';
import { createStyles, radii, spacing } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Appear } from '../../../ui/motion';

type Props = { profile: GoogleProfile | null; onProfile: (profile: GoogleProfile) => void; totals: ActivityTotals; rideTotals: ActivityTotals };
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

export function ProfileScreen({ profile, onProfile, totals, rideTotals }: Props) {
  const styles = useStyles();
  const averagePace = averagePaceMinutesPerKilometer(totals.distanceMeters, totals.elapsedSeconds);
  const runRows: Row[] = [
    { label: 'Runs', value: String(totals.count) },
    { label: 'Distance', value: `${(totals.distanceMeters / 1000).toFixed(1)} km` },
    { label: 'Time', value: formatDuration(totals.elapsedSeconds) },
    { label: 'Average pace', value: averagePace == null ? '--:-- /km' : `${formatPace(averagePace)} /km` },
    { label: 'Longest run', value: `${(totals.longestDistanceMeters / 1000).toFixed(2)} km` },
  ];
  const rideRows: Row[] = [
    { label: 'Rides', value: String(rideTotals.count) },
    { label: 'Distance', value: `${(rideTotals.distanceMeters / 1000).toFixed(1)} km` },
    { label: 'Moving time', value: formatDuration(rideTotals.elapsedSeconds) },
    { label: 'Average speed', value: `${rideTotals.elapsedSeconds > 0 ? formatSpeedKmh(rideTotals.distanceMeters / rideTotals.elapsedSeconds) : '--'} km/h` },
    { label: 'Longest ride', value: `${(rideTotals.longestDistanceMeters / 1000).toFixed(2)} km` },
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
        <Text style={styles.sectionTitle}>All time</Text>
        <Group title="Running" rows={runRows} />
        {rideTotals.count > 0 && <Group title="Riding" rows={rideRows} />}
      </Appear>
    </ScrollView>
  );
}
