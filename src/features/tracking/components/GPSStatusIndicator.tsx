import React from 'react';
import { View } from 'react-native';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';

export type GpsQuality = 'searching' | 'good' | 'fair' | 'poor';

/** ≤ 15 m is good, ≤ 35 m fair, worse is poor. */
export function gpsQuality(accuracy: number | null): GpsQuality {
  if (accuracy == null) return 'searching';
  if (accuracy <= 15) return 'good';
  if (accuracy <= 35) return 'fair';
  return 'poor';
}

const LABEL: Record<GpsQuality, string> = { searching: 'Searching for GPS', good: 'GPS strong', fair: 'GPS fair', poor: 'GPS weak' };

const useStyles = createStyles((palette) => ({
  chip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  text: { color: palette.text, fontSize: 13, fontWeight: '600' },
  detail: { color: palette.textMuted, fontSize: 13, fontWeight: '500' },
}));

/** Signal chip. Errors replace the label so they are never hidden behind a good-looking dot. */
export function GPSStatusIndicator({ accuracy, error }: { accuracy: number | null; error: string | null }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const quality = gpsQuality(accuracy);
  const color = error ? palette.danger : quality === 'good' ? palette.success : quality === 'poor' ? palette.danger : palette.textMuted;
  return (
    <View style={styles.chip} accessibilityRole="text" accessibilityLabel={error ?? `${LABEL[quality]}${accuracy != null ? `, accuracy ${Math.round(accuracy)} metres` : ''}`}>
      <Icon name={error ? 'gps' : 'signal'} size={14} color={color} strokeWidth={2.2} />
      <Text style={styles.text} numberOfLines={1}>{error ?? LABEL[quality]}</Text>
      {!error && accuracy != null && <Text style={styles.detail}>±{Math.round(accuracy)} m</Text>}
    </View>
  );
}
