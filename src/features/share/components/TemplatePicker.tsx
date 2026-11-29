import React from 'react';
import { Image, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GPSPoint } from '../../tracking/types/tracking.types';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { RouteThumbnail } from '../../../ui/RouteThumbnail';
import { MapStyleConfig } from '../config/mapStyles';
import { TEMPLATES, TemplateId } from '../utils/templates';

type Availability = Record<TemplateId, { available: boolean; reason?: string }>;
type Props = { value: TemplateId; onChange: (id: TemplateId) => void; availability: Availability; points: GPSPoint[]; photoUri: string | null; mapStyle: MapStyleConfig };

const W = 72;
const H = W * 1.4;
const ORANGE = ['#FF8A3D', '#F2530D', '#B8330A'] as const;

const useStyles = createStyles((palette) => ({
  row: { paddingHorizontal: 16, gap: 12, paddingVertical: 4 },
  item: { alignItems: 'center', gap: 6, width: W + 8 },
  thumb: { width: W, height: H, borderRadius: radii.md, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceMuted },
  thumbSelected: { borderColor: palette.accent },
  disabled: { opacity: 0.35 },
  label: { color: palette.textMuted, fontSize: 12, fontWeight: '600' },
  labelSelected: { color: palette.text },
  note: { color: palette.textMuted, fontSize: 12, paddingHorizontal: 16, paddingTop: 6 },
  fill: { position: 'absolute', left: 0, top: 0, width: W, height: H },
}));

/** Large, horizontally scrolling layout thumbnails, drawn from the template registry. Unavailable ones show the reason below. */
export function TemplatePicker({ value, onChange, availability, points, photoUri, mapStyle }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const blocked = TEMPLATES.map((t) => availability[t.id]).find((entry) => !entry.available);
  const mapBg = [mapStyle.preview.from, mapStyle.preview.to] as const;
  const route = (color: string, w = W, h = H, padding = 10) => points.length > 1 ? <RouteThumbnail points={points} width={w} height={h} color={color} strokeWidth={2.4} padding={padding} /> : null;

  const thumb = (id: TemplateId) => {
    switch (id) {
      case 'map': return <><LinearGradient colors={mapBg} style={styles.fill} />{route(palette.accent)}</>;
      case 'map-card': return (
        <>
          <LinearGradient colors={ORANGE} style={styles.fill} />
          <View style={{ position: 'absolute', left: 6, right: 6, top: H * 0.36, height: H * 0.52, borderRadius: 7, overflow: 'hidden' }}>
            <LinearGradient colors={mapBg} style={{ position: 'absolute', width: W, height: H }} />
            {route(palette.accent, W - 12, H * 0.52, 6)}
          </View>
        </>
      );
      case 'map-elevation': case 'map-splits': return (
        <>
          <LinearGradient colors={mapBg} style={[styles.fill, { height: H * (id === 'map-splits' ? 0.5 : 0.6) }]} />
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: H * (id === 'map-splits' ? 0.5 : 0.4), backgroundColor: palette.surface, flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingHorizontal: 8, paddingBottom: 6 }}>
            {id === 'map-splits'
              ? [10, 16, 12, 20, 14].map((h, i) => <View key={i} style={{ flex: 1, height: h, backgroundColor: i === 3 ? palette.accent : palette.line, borderRadius: 2 }} />)
              : <View style={{ flex: 1, height: 10, backgroundColor: palette.accentSoft, borderTopWidth: 2, borderTopColor: palette.accent }} />}
          </View>
          <View style={{ position: 'absolute', left: 0, top: 0, width: W, height: H * (id === 'map-splits' ? 0.5 : 0.6) }}>{route(palette.accent, W, H * (id === 'map-splits' ? 0.5 : 0.6), 8)}</View>
        </>
      );
      case 'poster': return <><View style={[styles.fill, { backgroundColor: '#F6F2EA' }]} /><View style={{ position: 'absolute', top: H * 0.2 }}>{route('#111113', W, H * 0.5, 10)}</View></>;
      case 'route': return points.length > 1 ? route(palette.text) : null;
      case 'photo': return photoUri ? <Image source={{ uri: photoUri }} style={styles.fill} resizeMode="cover" /> : <Icon name="image" size={26} color={palette.textMuted} />;
      case 'stats': return <LinearGradient colors={ORANGE} style={styles.fill} />;
    }
  };

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityRole="radiogroup">
        {TEMPLATES.map((t) => {
          const selected = value === t.id;
          const { available } = availability[t.id];
          return (
            <PressableScale key={t.id} accessibilityRole="radio" accessibilityState={{ selected, disabled: !available }} accessibilityLabel={`${t.label} template${available ? '' : ', unavailable'}`} disabled={!available} onPress={() => onChange(t.id)} style={[styles.item, !available && styles.disabled]} scale={0.95}>
              <View style={[styles.thumb, selected && styles.thumbSelected]}>{thumb(t.id)}</View>
              <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>{t.label}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>
      {blocked && !blocked.available ? <Text style={styles.note}>{blocked.reason}</Text> : null}
    </View>
  );
}
