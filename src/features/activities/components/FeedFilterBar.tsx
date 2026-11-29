import React from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { ACTIVITY_TYPE_LIST } from '../../tracking/config/activityTypes';
import { DISTANCE_BANDS, FeedFilters, NO_FILTERS, isFiltering } from '../utils/filter';
import { createStyles, radii, TOUCH, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { Chip, PressableScale } from '../../../ui/UiComponents';

type Props = { filters: FeedFilters; months: string[]; onChange: (filters: FeedFilters) => void; resultCount: number };

const useStyles = createStyles((palette) => ({
  wrap: { gap: 10, marginBottom: 16 },
  search: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  input: { flex: 1, color: palette.text, fontSize: 15, paddingVertical: 8 },
  chips: { gap: 8, paddingRight: 8 },
  count: { color: palette.textMuted, fontSize: 13 },
  clear: { color: palette.accent, fontSize: 13, fontWeight: '700' },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
}));

/** Search plus type, distance and month chips. */
export function FeedFilterBar({ filters, months, onChange, resultCount }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const set = (patch: Partial<FeedFilters>) => onChange({ ...filters, ...patch });
  const monthLabel = (m: string) => new Date(`${m}-01T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  return (
    <View style={styles.wrap}>
      <View style={styles.search}>
        <Icon name="search" size={18} color={palette.textMuted} />
        <TextInput value={filters.query} onChangeText={(query) => set({ query })} placeholder="Search title, place or notes" placeholderTextColor={palette.textMuted} style={styles.input} accessibilityLabel="Search activities" returnKeyType="search" autoCorrect={false} />
        {filters.query !== '' && <PressableScale accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => set({ query: '' })}><Icon name="close" size={18} color={palette.textMuted} /></PressableScale>}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="All" active={filters.type === 'all'} onPress={() => set({ type: 'all' })} />
        {ACTIVITY_TYPE_LIST.map((t) => <Chip key={t.id} label={t.label === 'Run' ? 'Runs' : 'Rides'} active={filters.type === t.id} onPress={() => set({ type: filters.type === t.id ? 'all' : t.id })} />)}
        {(Object.keys(DISTANCE_BANDS) as (keyof typeof DISTANCE_BANDS)[]).map((band) => <Chip key={band} label={DISTANCE_BANDS[band].label} active={filters.distance === band} onPress={() => set({ distance: filters.distance === band ? 'any' : band })} />)}
        {months.slice(0, 12).map((m) => <Chip key={m} label={monthLabel(m)} active={filters.month === m} onPress={() => set({ month: filters.month === m ? null : m })} />)}
      </ScrollView>
      {isFiltering(filters) && (
        <View style={styles.meta}>
          <Text style={styles.count} accessibilityLiveRegion="polite">{resultCount} {resultCount === 1 ? 'activity' : 'activities'}</Text>
          <PressableScale accessibilityRole="button" onPress={() => onChange(NO_FILTERS)}><Text style={styles.clear}>Clear filters</Text></PressableScale>
        </View>
      )}
    </View>
  );
}
