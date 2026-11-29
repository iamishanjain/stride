import React from 'react';
import { Image, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line } from 'react-native-svg';
import { MAP_STYLES, MapStyleId } from '../config/mapStyles';
import { createStyles, radii } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { PressableScale } from '../../../ui/UiComponents';

type Props = {
  value: MapStyleId;
  onChange: (id: MapStyleId) => void;
  /** A cached snapshot of this activity in the style, when one exists. */
  cachedUri: (id: MapStyleId) => string | null;
};

const SIZE = 46;

const useStyles = createStyles((palette) => ({
  row: { paddingHorizontal: 16, gap: 12 },
  item: { alignItems: 'center', gap: 4, width: SIZE + 14 },
  thumb: { width: SIZE, height: SIZE, borderRadius: radii.md, overflow: 'hidden', borderWidth: 2, borderColor: palette.line },
  selected: { borderColor: palette.accent },
  label: { color: palette.textMuted, fontSize: 11, fontWeight: '600' },
  labelSelected: { color: palette.text },
}));

/** Map style thumbnails: the real snapshot of this activity once it has been generated, otherwise the style's palette. */
export function MapStylePicker({ value, onChange, cachedUri }: Props) {
  const styles = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Map style">
      {MAP_STYLES.map((style) => {
        const selected = style.id === value;
        const uri = cachedUri(style.id);
        return (
          <PressableScale key={style.id} accessibilityRole="radio" accessibilityLabel={`${style.label} map`} accessibilityState={{ selected }} onPress={() => onChange(style.id)} style={styles.item} scale={0.94}>
            <View style={[styles.thumb, selected && styles.selected]}>
              {uri
                ? <Image source={{ uri }} style={{ width: SIZE, height: SIZE }} resizeMode="cover" />
                : (
                  <>
                    <LinearGradient colors={[style.preview.from, style.preview.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', width: SIZE, height: SIZE }} />
                    <Svg width={SIZE} height={SIZE}>
                      <Line x1={0} y1={SIZE * 0.35} x2={SIZE} y2={SIZE * 0.42} stroke={style.preview.road} strokeWidth={4} />
                      <Line x1={SIZE * 0.6} y1={0} x2={SIZE * 0.52} y2={SIZE} stroke={style.preview.road} strokeWidth={3} />
                    </Svg>
                  </>
                )}
            </View>
            <Text style={[styles.label, selected && styles.labelSelected]}>{style.label}</Text>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}
