import React from 'react';
import { ScrollView, View } from 'react-native';
import { buildHeatmap, HeatCell } from './heatmap';
import { useHeatmapData } from './useGoals';
import { useUnits } from '../settings/useUnits';
import { createStyles, radii, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { PressableScale } from '../../ui/UiComponents';

const CELL = 13;
const GAP = 3;

const useStyles = createStyles((palette) => ({
  card: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, padding: 16, marginBottom: 20 },
  title: { color: palette.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, marginBottom: 12 },
  grid: { flexDirection: 'row', gap: GAP },
  column: { gap: GAP },
  cell: { width: CELL, height: CELL, borderRadius: 3 },
  months: { height: 14, marginBottom: 4 },
  month: { position: 'absolute', top: 0, color: palette.textMuted, fontSize: 10 },
  summary: { color: palette.textMuted, fontSize: 14, marginTop: 12, minHeight: 20 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'flex-end' },
  legendText: { color: palette.textMuted, fontSize: 11 },
}));

/** A year of activity, one square per day, darker for more distance. Tap a day to see it; tap again to open it. */
export function ActivityHeatmap({ onOpenDay }: { onOpenDay: (date: string) => void }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const units = useUnits();
  const data = useHeatmapData();
  const [selected, setSelected] = React.useState<HeatCell | null>(null);
  const { columns } = React.useMemo(() => buildHeatmap(data, new Date()), [data]);
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const shades = [palette.surfaceMuted, `${palette.accent}44`, `${palette.accent}88`, `${palette.accent}CC`, palette.accent];
  const monthName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short' });
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Activity calendar</Text>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        <View>
          <View style={styles.months}>
            {columns.map((column, i) => (column[0].date.slice(8, 10) <= '07' && i > 0 ? <Text key={i} style={[styles.month, { left: i * (CELL + GAP) }]}>{monthName(column[0].date)}</Text> : null))}
          </View>
          <View style={styles.grid} accessibilityLabel="Activity calendar for the past year">
            {columns.map((column, i) => (
              <View key={i} style={styles.column}>
                {column.map((cell) => (
                  <PressableScale
                    key={cell.date}
                    disabled={cell.inFuture}
                    accessibilityRole="button"
                    accessibilityLabel={`${cell.date}, ${cell.meters > 0 ? `${units.distance(cell.meters, 1)} ${units.distanceUnit}` : 'no activity'}`}
                    onPress={() => (selected?.date === cell.date && cell.meters > 0 ? onOpenDay(cell.date) : setSelected(cell))}
                    scale={0.8}
                    style={[styles.cell, { backgroundColor: shades[cell.level], opacity: cell.inFuture ? 0 : 1, borderWidth: selected?.date === cell.date ? 1.5 : 0, borderColor: palette.text }]}
                  ><View /></PressableScale>
                ))}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
      <Text style={styles.summary} accessibilityLiveRegion="polite">
        {selected
          ? `${new Date(`${selected.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}: ${selected.meters > 0 ? `${units.distance(selected.meters, 1)} ${units.distanceUnit} · tap again to open` : 'no activity'}`
          : 'Tap a day'}
      </Text>
      <View style={styles.legend}>
        <Text style={styles.legendText}>Less</Text>
        {shades.map((color, i) => <View key={i} style={[styles.cell, { backgroundColor: color, width: 10, height: 10 }]} />)}
        <Text style={styles.legendText}>More</Text>
      </View>
    </View>
  );
}
