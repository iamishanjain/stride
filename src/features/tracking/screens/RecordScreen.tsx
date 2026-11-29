import React from 'react';
import { View } from 'react-native';
import { TrackingMap } from '../components/TrackingMap';
import { TrackingControls } from '../components/TrackingControls';
import { GPSStatusIndicator } from '../components/GPSStatusIndicator';
import { ActivityTypePicker } from '../components/ActivityTypePicker';
import { LiveStatsGrid, LiveStatsPanel } from '../components/LiveStatsPanel';
import { RideDisclaimer } from '../components/RideDisclaimer';
import { useDisclaimer, useKeepAwakeWhileRecording } from '../hooks/useRideSafety';
import { getActivityType } from '../config/activityTypes';
import { useTrackingStore } from '../state/trackingStore';
import { createStyles, radii } from '../../../ui/theme';
import { BottomSheet } from '../../../ui/BottomSheet';

const COLLAPSED_HEIGHT = 300;
const GRID_ROW_HEIGHT = 56;

const useStyles = createStyles((palette) => ({
  root: { flex: 1, backgroundColor: palette.mapBackground },
  top: { position: 'absolute', top: 12, left: 16, right: 16, gap: 10 },
  startPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 20, paddingBottom: 24, backgroundColor: palette.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, borderTopWidth: 1, borderColor: palette.line, alignItems: 'center' },
  controls: { paddingTop: 16, paddingHorizontal: 20, alignItems: 'center' },
}));

export function RecordScreen({ onStart }: { onStart: () => void }) {
  const styles = useStyles();
  const status = useTrackingStore((state) => state.status);
  const sportType = useTrackingStore((state) => state.sportType);
  const setSportType = useTrackingStore((state) => state.setSportType);
  const points = useTrackingStore((state) => state.points);
  const distanceMeters = useTrackingStore((state) => state.distanceMeters);
  const elapsedSeconds = useTrackingStore((state) => state.elapsedSeconds);
  const movingSeconds = useTrackingStore((state) => state.movingSeconds);
  const maxSpeedMps = useTrackingStore((state) => state.maxSpeedMps);
  const currentSpeedMps = useTrackingStore((state) => state.currentSpeedMps);
  const stopCount = useTrackingStore((state) => state.stopCount);
  const autoPaused = useTrackingStore((state) => state.autoPaused);
  const accuracy = useTrackingStore((state) => state.accuracy);
  const currentLocation = useTrackingStore((state) => state.currentLocation);
  const lastError = useTrackingStore((state) => state.lastError);
  const pause = useTrackingStore((state) => state.pause);
  const resume = useTrackingStore((state) => state.resume);
  const finish = useTrackingStore((state) => state.finish);
  const reset = useTrackingStore((state) => state.reset);

  const type = getActivityType(sportType);
  const disclaimer = useDisclaimer(sportType);
  useKeepAwakeWhileRecording(sportType, status === 'recording' || status === 'paused');

  const idle = status === 'idle';
  const input = { distanceMeters, elapsedSeconds, movingSeconds, maxSpeedMps, currentSpeedMps, stopCount, autoPaused };
  const gridRows = Math.ceil((type.primaryMetric === 'speed' ? 6 : 3) / 2);
  const expandedHeight = COLLAPSED_HEIGHT + gridRows * GRID_ROW_HEIGHT + 40;

  return (
    <View style={styles.root}>
      <TrackingMap
        points={points}
        currentLocation={currentLocation}
        finished={status === 'finished'}
        colorBySpeed={type.speedColoredRoute}
        showMapTypeControl={false}
      />
      <View style={styles.top} pointerEvents="box-none">
        {idle && <ActivityTypePicker value={sportType} onChange={setSportType} />}
        <GPSStatusIndicator accuracy={accuracy} error={lastError} />
      </View>

      {idle ? (
        <View style={styles.startPanel}>
          <TrackingControls
            noun={type.noun}
            large={type.glanceableDefault}
            status={status}
            onStart={() => disclaimer.requireAcknowledged(onStart)}
            onPause={pause}
            onResume={resume}
            onFinish={finish}
            onNew={reset}
          />
        </View>
      ) : (
        <BottomSheet collapsedHeight={COLLAPSED_HEIGHT} expandedHeight={expandedHeight} initiallyExpanded={status === 'finished'}>
          <LiveStatsPanel type={type} input={input} />
          <View style={styles.controls}>
            <TrackingControls
              noun={type.noun}
              large={type.glanceableDefault}
              status={status}
              onStart={onStart}
              onPause={pause}
              onResume={resume}
              onFinish={finish}
              onNew={reset}
            />
          </View>
          <LiveStatsGrid type={type} input={input} />
        </BottomSheet>
      )}
      <RideDisclaimer visible={disclaimer.visible} message={disclaimer.message ?? ''} onAccept={disclaimer.accept} onCancel={disclaimer.cancel} />
    </View>
  );
}
