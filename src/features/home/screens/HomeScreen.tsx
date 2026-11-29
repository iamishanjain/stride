import React from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Activity } from '../../tracking/types/tracking.types';
import { ActivityTotals } from '../../../database/repositories/ActivityRepository';
import { GoogleProfile } from '../../profile/types/profile.types';
import { createStyles, spacing, useTheme } from '../../../ui/theme';
import { HomeHeader } from '../components/HomeHeader';
import { WeeklyActivityCalendar } from '../components/WeeklyActivityCalendar';
import { ProgressOverview } from '../components/ProgressOverview';
import { RecentActivitiesSection } from '../components/RecentActivitiesSection';

type Props = {
  profile: GoogleProfile | null;
  activities: Activity[];
  totals: ActivityTotals;
  rideTotals: ActivityTotals;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onSelectActivity: (activity: Activity) => void;
  onSeeAll: () => void;
  onStartRun: () => void;
};

const useStyles = createStyles(() => ({ content: { paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 104, flexGrow: 1 } }));

export function HomeScreen(props: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const [selectedDate] = React.useState(() => new Date());
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={props.refreshing} onRefresh={props.onRefresh} tintColor={palette.accent} colors={[palette.accent]} />}
    >
      <HomeHeader profile={props.profile} />
      <WeeklyActivityCalendar selectedDate={selectedDate} />
      <RecentActivitiesSection activities={props.activities} profile={props.profile} loading={props.loading} onSelect={props.onSelectActivity} onSeeAll={props.onSeeAll} onStartRun={props.onStartRun} />
      <View style={{ height: 28 }} />
      <ProgressOverview totals={props.totals} rideTotals={props.rideTotals} />
    </ScrollView>
  );
}
