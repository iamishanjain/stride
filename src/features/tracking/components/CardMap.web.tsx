import React from 'react';
import { View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Activity } from '../types/tracking.types';
import { RouteThumbnail } from '../../../ui/RouteThumbnail';
import { Icon } from '../../../ui/Icon';
import { createStyles, useTheme } from '../../../ui/theme';

export const CARD_MAP_ASPECT = 0.625;

const useStyles = createStyles((palette) => ({
  box: { backgroundColor: palette.surfaceMuted, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
}));

/** Web has no native map: the soft vector map with the route. */
export function CardMap({ activity, width }: { activity: Pick<Activity, 'id' | 'points' | 'sportType'>; width: number }) {
  const styles = useStyles();
  const { palette } = useTheme();
  const height = Math.round(width * CARD_MAP_ASPECT);
  return (
    <View style={[styles.box, { width, height }]}>
      <LinearGradient colors={[palette.mapBackground, palette.mapPark]} style={styles.fill} />
      <View style={[styles.fill, styles.center]}>
        {activity.points.length >= 2
          ? <RouteThumbnail points={activity.points} width={width} height={height} color={palette.accent} strokeWidth={4} padding={28} />
          : <Icon name="map" size={26} color={palette.textMuted} />}
      </View>
    </View>
  );
}
