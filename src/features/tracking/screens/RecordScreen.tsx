import React from 'react';
import { View } from 'react-native';
import { TrackingMap } from '../components/TrackingMap';
import { TrackingControls } from '../components/TrackingControls';
import { GPSStatusIndicator } from '../components/GPSStatusIndicator';
import { ActivityTypePicker } from '../components/ActivityTypePicker';
import { LiveStatsGrid, LiveStatsPanel } from '../components/LiveStatsPanel';
import { useShallow } from 'zustand/react/shallow';
import { RideDisclaimer } from '../components/RideDisclaimer';
import { HelmetCheckScreen } from '../../safety/HelmetCheckScreen';
import { requiresHelmetCheck } from '../../safety/helmetGate';
import { useDisclaimer, useKeepAwakeWhileRecording } from '../hooks/useRideSafety';
import { ActivityTypeConfig, getActivityType } from '../config/activityTypes';
import { useLocationConsumer } from '../hooks/useLocationConsumer';
import { requestLocationAccess } from '../services/LocationAccess';
import { PostActivitySummary } from '../components/PostActivitySummary';
import { ShareStudioScreen } from '../../share/screens/ShareStudioScreen';
import { storeToActivity, useTrackingStore } from '../state/trackingStore';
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

/**
 * The numbers that change every second. They subscribe here, inside the sheet, so the map and the rest of the
 * screen do not re-render once a second while recording (that made taps lag).
 */
function LiveSheetStats({ type, part }: { type: ActivityTypeConfig; part: 'hero' | 'grid' }) {
  const input = useTrackingStore(useShallow((state) => ({
    distanceMeters: state.distanceMeters,
    elapsedSeconds: state.elapsedSeconds,
    movingSeconds: state.movingSeconds,
    maxSpeedMps: state.maxSpeedMps,
    currentSpeedMps: state.currentSpeedMps,
    stopCount: state.stopCount,
    autoPaused: state.autoPaused,
  })));
  return part === 'hero' ? <LiveStatsPanel type={type} input={input} /> : <LiveStatsGrid type={type} input={input} />;
}

export function RecordScreen({ onStart }: { onStart: () => void }) {
  const styles = useStyles();
  const status = useTrackingStore((state) => state.status);
  const sportType = useTrackingStore((state) => state.sportType);
  const setSportType = useTrackingStore((state) => state.setSportType);
  const points = useTrackingStore((state) => state.points);
  const accuracy = useTrackingStore((state) => state.accuracy);
  const currentLocation = useTrackingStore((state) => state.currentLocation);
  const lastError = useTrackingStore((state) => state.lastError);
  const pause = useTrackingStore((state) => state.pause);
  const resume = useTrackingStore((state) => state.resume);
  const finish = useTrackingStore((state) => state.finish);
  const reset = useTrackingStore((state) => state.reset);

  useLocationConsumer();
  const locationStatus = useTrackingStore((state) => state.locationStatus);
  const type = getActivityType(sportType);
  const disclaimer = useDisclaimer(sportType);
  useKeepAwakeWhileRecording(sportType, status === 'recording' || status === 'paused');

  const [sharing, setSharing] = React.useState(false);
  const [helmetCheck, setHelmetCheck] = React.useState(false);
  const idle = status === 'idle';
  const gridRows = Math.ceil((type.primaryMetric === 'speed' ? 6 : 3) / 2);
  const expandedHeight = COLLAPSED_HEIGHT + gridRows * GRID_ROW_HEIGHT + 40;

  // After Finish the live screen is replaced by the summary (and the Share Studio from it).
  if (status === 'finished') {
    const finished = storeToActivity(useTrackingStore.getState());
    if (finished) {
      const done = { ...finished, status: 'finished' as const };
      return sharing
        ? <ShareStudioScreen activity={done} onClose={() => setSharing(false)} />
        : <PostActivitySummary activity={done} onShare={() => setSharing(true)} onDone={reset} />;
    }
  }

  // The ride cannot start until the helmet check passes; cancelling just returns to this screen.
  if (helmetCheck) {
    return <HelmetCheckScreen onCancel={() => setHelmetCheck(false)} onPassed={() => { setHelmetCheck(false); disclaimer.requireAcknowledged(onStart); }} />;
  }

  return (
    <View style={styles.root}>
      <TrackingMap
        points={points}
        currentLocation={currentLocation}
        finished={status === 'finished'}
        colorBySpeed={type.speedColoredRoute}
        showMapTypeControl={false}
        live={status !== 'finished'}
        bottomInset={idle ? 210 : COLLAPSED_HEIGHT + 20}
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
            onStart={() => {
              // Order: location permission, then the helmet selfie (rides), then the safety notice, then the countdown.
              const proceed = () => disclaimer.requireAcknowledged(onStart);
              const afterLocation = () => (requiresHelmetCheck(type) ? setHelmetCheck(true) : proceed());
              if (locationStatus === 'granted') return afterLocation();
              void requestLocationAccess().then((next) => { if (next === 'granted') afterLocation(); });
            }}
            onPause={pause}
            onResume={resume}
            onFinish={finish}
            onNew={reset}
          />
        </View>
      ) : (
        <BottomSheet collapsedHeight={COLLAPSED_HEIGHT} expandedHeight={expandedHeight} initiallyExpanded={status === 'finished'}>
          <LiveSheetStats type={type} part="hero" />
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
          <LiveSheetStats type={type} part="grid" />
        </BottomSheet>
      )}
      <RideDisclaimer visible={disclaimer.visible} message={disclaimer.message ?? ''} onAccept={disclaimer.accept} onCancel={disclaimer.cancel} />
    </View>
  );
}
