import React from 'react';
import { FlatList, View } from 'react-native';
import { Activity } from '../../tracking/types/tracking.types';
import { GoogleProfile } from '../../profile/types/profile.types';
import { ActivityTotals } from '../../../database/repositories/ActivityRepository';
import { ActivityCard } from '../../tracking/components/ActivityCard';
import { createStyles, radii, spacing, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { Appear } from '../../../ui/motion';

type Props = {
  activities: Activity[];
  profile: GoogleProfile | null;
  totals: ActivityTotals;
  rideTotals: ActivityTotals;
  onSelect: (activity: Activity) => void;
};

const useStyles = createStyles((palette) => ({
  content: { paddingHorizontal: spacing.lg, paddingTop: 16, paddingBottom: 104, flexGrow: 1 },
  title: { color: palette.text, fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8 },
  subtitle: { color: palette.textMuted, fontSize: 15, marginTop: 2, marginBottom: 20 },
  separator: { height: 12 },
  empty: { alignItems: 'center', padding: 32, marginTop: 24, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  emptyMark: { width: 56, height: 56, borderRadius: 28, backgroundColor: palette.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { color: palette.text, fontSize: 18, fontWeight: '700' },
  emptyText: { color: palette.textMuted, fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 6 },
}));

export function ActivityFeedScreen({ activities, profile, totals, rideTotals, onSelect }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const totalDistance = (totals.distanceMeters + rideTotals.distanceMeters) / 1000;
  const counts = [
    totals.count ? `${totals.count} ${totals.count === 1 ? 'run' : 'runs'}` : null,
    rideTotals.count ? `${rideTotals.count} ${rideTotals.count === 1 ? 'ride' : 'rides'}` : null,
  ].filter(Boolean).join(' · ') || '0 activities';

  return (
    <FlatList
      data={activities}
      keyExtractor={(activity) => activity.id}
      contentContainerStyle={styles.content}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      initialNumToRender={6}
      windowSize={7}
      ListHeaderComponent={(
        <View>
          <Text style={styles.title}>Activity</Text>
          <Text style={styles.subtitle}>{counts} · {totalDistance.toFixed(1)} km total</Text>
        </View>
      )}
      ListEmptyComponent={(
        <View style={styles.empty}>
          <View style={styles.emptyMark}><Icon name="run" size={26} color={palette.accent} /></View>
          <Text style={styles.emptyTitle}>No activities recorded yet</Text>
          <Text style={styles.emptyText}>Record a run or a ride to add distance, pace or speed, and route details to your training log.</Text>
        </View>
      )}
      renderItem={({ item, index }) => (
        <Appear index={index}>
          <ActivityCard activity={item} profile={profile} onPress={() => onSelect(item)} />
        </Appear>
      )}
    />
  );
}
