import React from 'react';
import { View } from 'react-native';
import { Text } from '../../../ui/Text';
import { ShareStat } from '../utils/layout';

type Props = {
  title: string | null;
  date: string | null;
  stats: ShareStat[] | null;
  elevation: string | null;
  color: string;
  /** Canvas width / 360: all sizes scale with the canvas so the preview and the export match. */
  unit: number;
  align?: 'left' | 'center';
  /** `column` stacks big stats (stats card); `row` is the compact strip used over maps and photos. */
  layout?: 'row' | 'column';
  /** Soft shadow for legibility over photos and maps; off on solid panels. */
  shadow?: boolean;
};

/** Title, date and the stat row. Everything is optional so each element can be toggled off. */
export function StatsBlock({ title, date, stats, elevation, color, unit, align = 'left', layout = 'row', shadow: useShadow = true }: Props) {
  const alignItems = align === 'center' ? 'center' : 'flex-start';
  const shadow = useShadow ? { textShadowColor: 'rgba(0,0,0,0.28)', textShadowRadius: 6 * unit, textShadowOffset: { width: 0, height: 1 } } : {};
  return (
    <View style={{ alignItems }}>
      {title ? <Text numberOfLines={2} style={{ color, fontSize: 26 * unit, lineHeight: 32 * unit, fontWeight: '800', letterSpacing: -0.5, textAlign: align, ...shadow }}>{title}</Text> : null}
      {date ? <Text style={{ color, opacity: 0.85, fontSize: 13 * unit, fontWeight: '600', marginTop: 2 * unit, ...shadow }}>{date}</Text> : null}
      {stats ? (
        <View style={{ flexDirection: layout === 'row' ? 'row' : 'column', gap: (layout === 'row' ? 16 : 22) * unit, marginTop: (layout === 'row' ? 14 : 28) * unit }}>
          {stats.map((stat) => (
            <View key={stat.label} style={{ alignItems }}>
              <Text style={{ color, fontSize: (layout === 'row' ? 22 : 52) * unit, lineHeight: (layout === 'row' ? 28 : 56) * unit, fontWeight: '800', letterSpacing: -0.8, ...shadow }}>{stat.value}</Text>
              <Text style={{ color, opacity: 0.85, fontSize: (layout === 'row' ? 12 : 15) * unit, fontWeight: '600', marginTop: 1 * unit, ...shadow }}>{stat.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {elevation ? <Text style={{ color, opacity: 0.9, fontSize: 14 * unit, fontWeight: '700', marginTop: 10 * unit, ...shadow }}>{elevation}</Text> : null}
    </View>
  );
}
