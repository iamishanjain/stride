import React from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Activity } from '../../tracking/types/tracking.types';
import { ActivityTotals } from '../../../database/repositories/ActivityRepository';
import { GoogleProfile } from '../../profile/types/profile.types';
import { createStyles, spacing, useTheme } from '../../../ui/theme';
import { HomeHeader } from '../components/HomeHeader';
import { WeeklyActivityCalendar } from '../components/WeeklyActivityCalendar';
import { ProgressOverview } from '../components/ProgressOverview';
import { Achievement } from '../../achievements/timeline';
import { useCardActions } from '../../tracking/components/useCardActions';
import { GoalRings } from '../../goals/GoalRings';
import { useActiveDates } from '../../activities/hooks/useActivityStats';
import { useGoalProgress } from '../../goals/useGoals';
import { RecentActivitiesSection } from '../components/RecentActivitiesSection';

type Props = {
  profile: GoogleProfile | null;
  activities: Activity[];
  totals: ActivityTotals;
  rideTotals: ActivityTotals;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  achievements: Record<string, Achievement[]>;
  onSelectActivity: (activity: Activity) => void;
  onShareActivity: (activity: Activity) => void;
  onSeeAll: () => void;
  onOpenSettings: () => void;
  onStartRun: () => void;
};

const useStyles = createStyles(() => ({ content: { paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 104, flexGrow: 1 } }));

export function HomeScreen(props: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const cards = useCardActions(props.activities, props.achievements, { onSelect: props.onSelectActivity, onShare: props.onShareActivity }, useActiveDates());
  const goals = useGoalProgress();
  const [selectedDate] = React.useState(() => new Date());
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={props.refreshing} onRefresh={props.onRefresh} tintColor={palette.accent} colors={[palette.accent]} />}
    >
      <HomeHeader profile={props.profile} />
      <WeeklyActivityCalendar selectedDate={selectedDate} />
      <GoalRings entries={goals} onSetGoal={props.onOpenSettings} />
      <RecentActivitiesSection activities={props.activities} profile={props.profile} loading={props.loading} cardFor={cards.forActivity} onSeeAll={props.onSeeAll} onStartRun={props.onStartRun} />
      <View style={{ height: 28 }} />
      <ProgressOverview totals={props.totals} rideTotals={props.rideTotals} />
      {cards.sheet}
    </ScrollView>
  );
}
