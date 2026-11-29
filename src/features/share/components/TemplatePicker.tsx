import React from 'react';
import { Image, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GPSPoint } from '../../tracking/types/tracking.types';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { RouteThumbnail } from '../../../ui/RouteThumbnail';
import { TemplateId } from '../utils/layout';

type Availability = Record<TemplateId, { available: boolean; reason?: string }>;
type Props = { value: TemplateId; onChange: (id: TemplateId) => void; availability: Availability; points: GPSPoint[]; photoUri: string | null };

const LABELS: Record<TemplateId, string> = { map: 'Map', route: 'Route only', photo: 'My photo', stats: 'Stats card' };
const ORDER: TemplateId[] = ['map', 'route', 'photo', 'stats'];
const THUMB = 76;

const useStyles = createStyles((palette) => ({
  row: { paddingHorizontal: 16, gap: 12, paddingVertical: 4 },
  item: { alignItems: 'center', gap: 6, width: THUMB + 8 },
  thumb: { width: THUMB, height: THUMB * 1.4, borderRadius: radii.md, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceMuted },
  thumbSelected: { borderColor: palette.accent },
  disabled: { opacity: 0.35 },
  label: { color: palette.textMuted, fontSize: 12, fontWeight: '600' },
  labelSelected: { color: palette.text },
  note: { color: palette.textMuted, fontSize: 12, paddingHorizontal: 16, paddingTop: 6 },
}));

/** Large, horizontally scrolling template thumbnails. Unavailable templates stay visible with the reason below. */
export function TemplatePicker({ value, onChange, availability, points, photoUri }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const blocked = ORDER.map((id) => availability[id]).find((entry) => !entry.available);
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityRole="radiogroup">
        {ORDER.map((id) => {
          const selected = value === id;
          const { available } = availability[id];
          return (
            <PressableScale
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: !available }}
              accessibilityLabel={`${LABELS[id]} template${available ? '' : ', unavailable'}`}
              disabled={!available}
              onPress={() => onChange(id)}
              style={[styles.item, !available && styles.disabled]}
              scale={0.95}
            >
              <View style={[styles.thumb, selected && styles.thumbSelected]}>
                {id === 'map' && (
                  <>
                    <LinearGradient colors={[palette.mapBackground, palette.mapPark]} style={{ position: 'absolute', width: THUMB, height: THUMB * 1.4 }} />
                    {points.length > 1 && <RouteThumbnail points={points} width={THUMB} height={THUMB * 1.4} color={palette.accent} strokeWidth={2.5} padding={12} />}
                  </>
                )}
                {id === 'route' && points.length > 1 && <RouteThumbnail points={points} width={THUMB} height={THUMB * 1.4} color={palette.text} strokeWidth={2.5} padding={12} />}
                {id === 'photo' && (photoUri ? <Image source={{ uri: photoUri }} style={{ width: THUMB, height: THUMB * 1.4 }} resizeMode="cover" /> : <Icon name="image" size={26} color={palette.textMuted} />)}
                {id === 'stats' && <LinearGradient colors={['#FF8A3D', '#F2530D', '#B8330A']} style={{ position: 'absolute', width: THUMB, height: THUMB * 1.4 }} />}
              </View>
              <Text style={[styles.label, selected && styles.labelSelected]}>{LABELS[id]}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
      {blocked && !blocked.available ? <Text style={styles.note}>{blocked.reason}</Text> : null}
    </View>
  );
}
