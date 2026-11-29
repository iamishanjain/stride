import React from 'react';
import { View } from 'react-native';
import { TrackingMap } from '../components/TrackingMap';
import { GPSStatusIndicator } from '../components/GPSStatusIndicator';
import { getActivityType } from '../config/activityTypes';
import { useLocationConsumer } from '../hooks/useLocationConsumer';
import { useTrackingStore } from '../state/trackingStore';
import { createStyles, radii } from '../../../ui/theme';
import { Text } from '../../../ui/Text';

const useStyles = createStyles((palette) => ({
  root: { flex: 1, backgroundColor: palette.mapBackground },
  top: { position: 'absolute', top: 12, left: 16, right: 16 },
  card: { position: 'absolute', left: 16, right: 16, bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: radii.lg, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: palette.line },
  dotActive: { backgroundColor: palette.accent },
  title: { color: palette.text, fontSize: 16, fontWeight: '700' },
  hint: { color: palette.textMuted, fontSize: 13, marginTop: 1 },
}));

export function MapScreen() {
  const styles = useStyles();
  useLocationConsumer();
  const points = useTrackingStore((state) => state.points);
  const currentLocation = useTrackingStore((state) => state.currentLocation);
  const status = useTrackingStore((state) => state.status);
  const sportType = useTrackingStore((state) => state.sportType);
  const accuracy = useTrackingStore((state) => state.accuracy);
  const lastError = useTrackingStore((state) => state.lastError);
  return (
    <View style={styles.root}>
      <TrackingMap points={points} currentLocation={currentLocation} finished={status === 'finished'} colorBySpeed={getActivityType(sportType).speedColoredRoute} live={status !== 'finished'} bottomInset={110} />
      <View style={styles.top}><GPSStatusIndicator accuracy={accuracy} error={lastError} /></View>
      <View style={styles.card}>
        <View style={[styles.dot, status === 'recording' && styles.dotActive]} />
        <View>
          <Text style={styles.title}>
            {status === 'recording' ? 'Recording route' : status === 'paused' ? 'Route paused' : status === 'finished' ? 'Last route saved' : 'No active route'}
          </Text>
          <Text style={styles.hint}>{points.length ? `${points.length} GPS points recorded` : 'Start an activity to record a route.'}</Text>
        </View>
      </View>
    </View>
  );
}
