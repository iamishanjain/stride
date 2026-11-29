import React from 'react';
import { FlatList, View } from 'react-native';
import { Activity } from '../../tracking/types/tracking.types';
import { GoogleProfile } from '../../profile/types/profile.types';
import { ActivityTotals } from '../../../database/repositories/ActivityRepository';
import { ActivityCard } from '../../tracking/components/ActivityCard';
import { Achievement } from '../../achievements/timeline';
import { useUnits } from '../../settings/useUnits';
import { FeedFilterBar } from '../components/FeedFilterBar';
import { SwipeToDelete } from '../components/SwipeToDelete';
import { NO_FILTERS, FeedFilters, isFiltering } from '../utils/filter';
import { useActivityFeed } from '../hooks/useActivityFeed';
import { useActiveDates } from '../hooks/useActivityStats';
import { activityTitle } from '../../tracking/services/ActivityFormat';
import { useCardActions } from '../../tracking/components/useCardActions';
import { createStyles, radii, spacing, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { Appear } from '../../../ui/motion';

type Props = {
  /** Activities hidden while a delete can still be undone. */
  hiddenIds: string[];
  profile: GoogleProfile | null;
  totals: ActivityTotals;
  rideTotals: ActivityTotals;
  achievements: Record<string, Achievement[]>;
  onSelect: (activity: Activity) => void;
  onShare: (activity: Activity) => void;
  onDelete: (activity: Activity) => void;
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

export function ActivityFeedScreen({ hiddenIds, profile, totals, rideTotals, achievements, onSelect, onShare, onDelete }: Props) {
  const [filters, setFilters] = React.useState<FeedFilters>(NO_FILTERS);
  // Filters, search and paging are answered by the data layer; this screen only shows what comes back.
  const feed = useActivityFeed(filters, hiddenIds);
  const shown = feed.items;
  const allDates = useActiveDates();
  const cards = useCardActions(shown, achievements, { onSelect, onShare }, allDates);
  const styles = useStyles();
  const { palette } = useTheme();
  const units = useUnits();
  const counts = [
    totals.count ? `${totals.count} ${totals.count === 1 ? 'run' : 'runs'}` : null,
    rideTotals.count ? `${rideTotals.count} ${rideTotals.count === 1 ? 'ride' : 'rides'}` : null,
  ].filter(Boolean).join(' · ') || '0 activities';

  return (
    <>
    <FlatList
      data={shown}
      keyExtractor={(activity) => activity.id}
      contentContainerStyle={styles.content}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      initialNumToRender={3}
      windowSize={5}
      maxToRenderPerBatch={2}
      removeClippedSubviews
      onEndReached={feed.loadMore}
      onEndReachedThreshold={0.6}
      ListFooterComponent={feed.loadingMore ? <Text style={styles.subtitle}>Loading more…</Text> : undefined}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={(
        <View>
          <Text style={styles.title}>Activity</Text>
          <Text style={styles.subtitle}>{counts} · {units.distance(totals.distanceMeters + rideTotals.distanceMeters, 1)} {units.distanceUnit} total</Text>
          <FeedFilterBar filters={filters} months={feed.months} onChange={setFilters} resultCount={feed.total} />
        </View>
      )}
      ListEmptyComponent={(
        <View style={styles.empty}>
          <View style={styles.emptyMark}><Icon name="run" size={26} color={palette.accent} /></View>
          <Text style={styles.emptyTitle}>{feed.loading ? 'Loading…' : isFiltering(filters) ? 'Nothing matches' : 'No activities recorded yet'}</Text>
          <Text style={styles.emptyText}>{isFiltering(filters) ? 'Try a different search or clear the filters.' : 'Record a run or a ride to add distance, pace or speed, and route details to your training log.'}</Text>
        </View>
      )}
      renderItem={({ item, index }) => (
        <Appear index={index}>
          <SwipeToDelete title={activityTitle(item)} onDelete={() => onDelete(item)}>
            <ActivityCard activity={item} profile={profile} {...cards.forActivity(item)} />
          </SwipeToDelete>
        </Appear>
      )}
    />
    {cards.sheet}
    </>
  );
}
