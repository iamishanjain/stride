import React from 'react';
import { Pressable, View } from 'react-native';
import { Skeleton } from 'panelui-native';
import { Activity } from '../../tracking/types/tracking.types';
import { GoogleProfile } from '../../profile/types/profile.types';
import { ActivityCard, CardActions } from '../../tracking/components/ActivityCard';
import { Achievement } from '../../achievements/timeline';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { Appear } from '../../../ui/motion';

type Props = {
  activities: Activity[];
  profile: GoogleProfile | null;
  loading: boolean;
  cardFor: (activity: Activity) => CardActions & { prompt: string | null; achievements: Achievement[] };
  onSeeAll: () => void;
  onStartRun: () => void;
};

const useStyles = createStyles((palette) => ({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3 },
  seeAll: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeAllText: { color: palette.accent, fontSize: 14, fontWeight: '600' },
  list: { gap: 12 },
  loadingCard: { height: 120, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, padding: 16, gap: 12 },
  empty: { padding: 24, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: 'flex-start', gap: 6 },
  emptyTitle: { color: palette.text, fontSize: 17, fontWeight: '700' },
  emptyText: { color: palette.textMuted, fontSize: 15, lineHeight: 22 },
  emptyAction: { color: palette.accent, fontSize: 15, fontWeight: '700', marginTop: 6, minHeight: 44, textAlignVertical: 'center' },
}));

export function RecentActivitiesSection({ activities, profile, loading, cardFor, onSeeAll, onStartRun }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  return (
    <View>
      <View style={styles.heading}>
        <Text style={styles.title}>Recent activity</Text>
        <Pressable accessibilityRole="button" onPress={onSeeAll} hitSlop={8} style={styles.seeAll}>
          <Text style={styles.seeAllText}>See all</Text>
          <Icon name="chevron-right" size={16} color={palette.accent} />
        </Pressable>
      </View>
      {loading ? (
        <View style={styles.loadingCard}>
          <Skeleton className="h-10 w-10 rounded-full" label="Loading recent activities" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </View>
      ) : activities.length ? (
        <View style={styles.list}>
          {activities.slice(0, 3).map((activity, index) => (
            <Appear key={activity.id} index={index}>
              <ActivityCard activity={activity} profile={profile} {...cardFor(activity)} />
            </Appear>
          ))}
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={onStartRun} style={styles.empty}>
          <Text style={styles.emptyTitle}>No activities recorded yet</Text>
          <Text style={styles.emptyText}>Record a run or a ride to add your first activity.</Text>
          <Text style={styles.emptyAction}>Start recording</Text>
        </Pressable>
      )}
    </View>
  );
}
