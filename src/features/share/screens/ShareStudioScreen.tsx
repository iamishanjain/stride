import React from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Region } from 'react-native-maps';
import { Activity } from '../../tracking/types/tracking.types';
import { createStyles, radii, TOUCH, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { BottomSheet } from '../../../ui/BottomSheet';
import { PressableScale } from '../../../ui/UiComponents';
import { MapBackdrop } from '../components/MapBackdrop';
import { OptionsPanel } from '../components/OptionsPanel';
import { ShareCanvas } from '../components/ShareCanvas';
import { MapStylePicker } from '../components/MapStylePicker';
import { TemplatePicker } from '../components/TemplatePicker';
import { Toast } from '../components/Toast';
import { usePhoto } from '../hooks/usePhoto';
import { useShareExport } from '../hooks/useShareExport';
import { DEFAULT_OVERLAY, OverlayOptions, RATIOS, RatioId, canvasSize } from '../utils/layout';
import { TemplateId, getTemplate, templateAvailability } from '../utils/templates';
import { DEFAULT_MAP_STYLE, MapStyleId, getMapStyle } from '../config/mapStyles';
import { useSettingsStore } from '../../settings/settingsStore';
import { kmMarkers } from '../utils/kmMarkers';
import { getCachedBackdrop, snapshotKey } from '../utils/snapshotCache';
import { Projector } from '../utils/projection';
import { simplifyToMaxPoints } from '../utils/simplify';

type Props = { activity: Activity; onClose: () => void };

const COLLAPSED = 256;
const STYLE_STRIP = 70;
const EXPANDED = 560;
const MAX_ROUTE_POINTS = 400;

const useStyles = createStyles((palette) => ({
  root: { flex: 1, backgroundColor: palette.canvas },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { color: palette.text, fontSize: 16, fontWeight: '700' },
  ratios: { flexDirection: 'row', backgroundColor: palette.surfaceMuted, borderRadius: radii.pill, padding: 3 },
  ratio: { minWidth: 44, minHeight: 32, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  ratioActive: { backgroundColor: palette.surface },
  ratioText: { color: palette.textMuted, fontSize: 12, fontWeight: '700' },
  ratioTextActive: { color: palette.text },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: COLLAPSED + 8 },
  styleStrip: { height: STYLE_STRIP, justifyContent: 'center' },
  adjustBar: { position: 'absolute', left: 16, right: 16, bottom: COLLAPSED + 16, flexDirection: 'row', gap: 10, justifyContent: 'center', zIndex: 15 },
  checker: { position: 'absolute', backgroundColor: palette.surfaceMuted },
  frame: { borderRadius: 4, overflow: 'hidden', borderWidth: 1, borderColor: palette.line },
  overlayCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  hint: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', textAlign: 'center' },
  pillButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, borderRadius: radii.pill, backgroundColor: palette.surface },
  pillText: { color: palette.text, fontSize: 14, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 12 },
  primary: { flex: 1.4, minHeight: 52, borderRadius: radii.pill, backgroundColor: palette.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: palette.textOnAccent, fontSize: 16, fontWeight: '700' },
  secondary: { flex: 1, minHeight: 52, borderRadius: radii.pill, backgroundColor: palette.surfaceMuted, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { color: palette.text, fontSize: 16, fontWeight: '700' },
  problem: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: radii.md, backgroundColor: palette.accentSoft, gap: 8 },
  problemText: { color: palette.text, fontSize: 14, lineHeight: 20 },
  problemLink: { color: palette.accent, fontSize: 14, fontWeight: '700', minHeight: 32 },
  busy: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.overlay, zIndex: 30, gap: 12 },
  busyText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
}));

export function ShareStudioScreen({ activity, onClose }: Props) {
  const styles = useStyles();
  const { palette, isDark } = useTheme();
  const hasRoute = activity.points.length >= 2;
  const availability = React.useMemo(() => templateAvailability(activity.points.length), [activity.points.length]);
  const routePoints = React.useMemo(() => simplifyToMaxPoints(activity.points, MAX_ROUTE_POINTS), [activity.points]);

  const [template, setTemplate] = React.useState<TemplateId>(hasRoute ? 'map' : 'stats');
  const [ratio, setRatio] = React.useState<RatioId>('story');
  const [options, setOptions] = React.useState<OverlayOptions>({ ...DEFAULT_OVERLAY, ...getTemplate(hasRoute ? 'map' : 'stats').defaults });
  const [mapStyleId, setMapStyleId] = React.useState<MapStyleId>(() => useSettingsStore.getState().defaultMapStyle ?? (isDark ? 'dark' : DEFAULT_MAP_STYLE));
  /** The user's own map frame (Adjust map); null fits the route. */
  const [region, setRegion] = React.useState<Region | null>(null);
  const [adjusting, setAdjusting] = React.useState(false);
  const [draftRegion, setDraftRegion] = React.useState<Region | null>(null);
  const [resetKey, setResetKey] = React.useState(0);
  const [area, setArea] = React.useState({ width: 0, height: 0 });
  const [backdropState, setBackdropState] = React.useState<{ key: string; imageUri: string | null; project: Projector } | null>(null);
  const photo = usePhoto();
  const canvasRef = React.useRef<React.ComponentRef<typeof View>>(null);

  const tpl = getTemplate(template);
  const hasMap = tpl.mapRect != null && hasRoute;
  const stripHeight = hasMap ? STYLE_STRIP : 0;
  const size = area.width > 0 ? canvasSize(ratio, area.width - 32, area.height - stripHeight - 16) : { width: 0, height: 0 };
  const ready = size.width > 0 && size.height > 0;
  const exporter = useShareExport(canvasRef, ready ? size : { width: 9, height: 16 }, `stride-${activity.id}`);

  const mapRect = tpl.mapRect && ready ? tpl.mapRect(size.width, size.height) : null;
  const mapW = mapRect ? Math.round(mapRect.width) : 0;
  const mapH = mapRect ? Math.round(mapRect.height) : 0;
  const keyFor = (styleId: MapStyleId) => snapshotKey({ activityId: activity.id, styleId, width: mapW, height: mapH, region });
  const backdropKey = keyFor(mapStyleId);
  const backdrop = !adjusting && backdropState?.key === backdropKey ? backdropState : null;
  const showMap = hasMap && ready && mapW > 0;
  // Route points plus the kilometre markers: the map reports where each one lands so labels sit on the line.
  const backdropCoordinates = React.useMemo(
    () => [...routePoints.map((p) => ({ latitude: p.latitude, longitude: p.longitude })), ...kmMarkers(activity).map((m) => ({ latitude: m.latitude, longitude: m.longitude }))],
    [routePoints, activity],
  );
  const handleBackdrop = React.useCallback(
    (result: { imageUri: string | null; project: Projector }) => setBackdropState({ key: backdropKey, imageUri: result.imageUri, project: result.project }),
    [backdropKey],
  );

  const setStyle = (id: MapStyleId) => {
    const style = getMapStyle(id);
    setMapStyleId(id);
    // Text and route follow the map's brightness, unless the route is speed-coloured.
    setOptions((current) => ({ ...current, textColor: style.darkBackdrop ? 'white' : 'black', routeColor: current.routeColor === 'speed' ? 'speed' : style.routeHint }));
  };

  const choose = (id: TemplateId) => {
    setTemplate(id);
    setOptions((current) => ({ ...current, ...getTemplate(id).defaults, ...(getTemplate(id).mapRect && id !== 'map-card' ? { textColor: getMapStyle(mapStyleId).darkBackdrop ? 'white' : 'black' } : {}) }));
    setAdjusting(false);
    setResetKey((key) => key + 1);
    if (id === 'photo' && !photo.photo) void photo.pickFromLibrary();
  };
  const patch = (next: Partial<OverlayOptions>) => setOptions((current) => ({ ...current, ...next }));
  const waiting = exporter.busy != null || (showMap && !backdrop && !adjusting);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <PressableScale accessibilityRole="button" accessibilityLabel="Close share studio" onPress={onClose} style={styles.iconButton}>
          <Icon name="close" size={24} color={palette.text} />
        </PressableScale>
        <Text style={styles.title}>Share activity</Text>
        <View style={styles.ratios} accessibilityRole="radiogroup" accessibilityLabel="Image ratio">
          {RATIOS.map((entry) => (
            <PressableScale key={entry.id} accessibilityRole="radio" accessibilityState={{ selected: ratio === entry.id }} accessibilityLabel={`Ratio ${entry.label}`} onPress={() => setRatio(entry.id)} style={[styles.ratio, ratio === entry.id && styles.ratioActive]}>
              <Text style={[styles.ratioText, ratio === entry.id && styles.ratioTextActive]}>{entry.label}</Text>
            </PressableScale>
          ))}
        </View>
      </View>

      <View style={styles.stage} onLayout={(event) => setArea({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height - (COLLAPSED + 8) })}>
        {hasMap && (
          <View style={styles.styleStrip}>
            <MapStylePicker value={mapStyleId} onChange={setStyle} cachedUri={(id) => getCachedBackdrop(keyFor(id))?.imageUri ?? null} />
          </View>
        )}
        {ready && (
          <View style={[styles.frame, { width: size.width, height: size.height }]}>
            {template === 'route' && <View style={[styles.checker, { width: size.width, height: size.height }]} />}
            <ShareCanvas
              canvasRef={canvasRef}
              template={template}
              width={size.width}
              height={size.height}
              activity={activity}
              routePoints={routePoints}
              options={options}
              photoUri={photo.photo?.uri ?? null}
              backdrop={backdrop}
              mapStyleId={mapStyleId}
              resetKey={resetKey}
              mapLayer={showMap ? (
                <MapBackdrop
                  key={`${backdropKey}${adjusting ? '|adjust' : ''}`}
                  activityId={activity.id}
                  coordinates={backdropCoordinates}
                  width={mapW}
                  height={mapH}
                  styleId={mapStyleId}
                  region={region}
                  interactive={adjusting}
                  onRegionChange={setDraftRegion}
                  onReady={handleBackdrop}
                />
              ) : undefined}
            />
            {template === 'photo' && !photo.photo && (
              <View style={[styles.overlayCenter, { width: size.width, height: size.height }]}>
                <Text style={styles.hint}>Add a photo to put your route and stats on it</Text>
                <PressableScale accessibilityRole="button" onPress={() => void photo.pickFromLibrary()} style={styles.pillButton}>
                  <Icon name="image" size={18} color={palette.text} /><Text style={styles.pillText}>Choose photo</Text>
                </PressableScale>
                {photo.cameraAvailable && (
                  <PressableScale accessibilityRole="button" onPress={() => void photo.takePhoto()} style={styles.pillButton}>
                    <Icon name="camera" size={18} color={palette.text} /><Text style={styles.pillText}>Take photo</Text>
                  </PressableScale>
                )}
              </View>
            )}
          </View>
        )}
        {waiting && (
          <View style={[styles.busy, { backgroundColor: exporter.busy ? palette.overlay : 'transparent' }]} pointerEvents={exporter.busy ? 'auto' : 'none'}>
            <ActivityIndicator color={exporter.busy ? '#FFFFFF' : palette.accent} />
            {exporter.busy && <Text style={styles.busyText}>{exporter.busy === 'share' ? 'Preparing image…' : 'Saving…'}</Text>}
          </View>
        )}
      </View>

      <BottomSheet collapsedHeight={COLLAPSED} expandedHeight={EXPANDED}>
        <TemplatePicker value={template} onChange={choose} availability={availability} points={routePoints} photoUri={photo.photo?.uri ?? null} mapStyle={getMapStyle(mapStyleId)} />
        <View style={styles.actions}>
          <PressableScale accessibilityRole="button" accessibilityLabel="Share image" haptic disabled={!ready || waiting} style={styles.primary} onPress={() => void exporter.share()}>
            <Icon name="share" size={20} color={palette.textOnAccent} />
            <Text style={styles.primaryText}>Share</Text>
          </PressableScale>
          <PressableScale accessibilityRole="button" accessibilityLabel="Save image to gallery" haptic disabled={!ready || waiting} style={styles.secondary} onPress={() => void exporter.save()}>
            <Icon name="download" size={20} color={palette.text} />
            <Text style={styles.secondaryText}>Save</Text>
          </PressableScale>
        </View>
        {exporter.saveProblem && (
          <View style={styles.problem} accessibilityRole="alert">
            <Text style={styles.problemText}>Stride needs permission to save to your photos. {exporter.saveProblem.canAskAgain ? 'Tap Save again and allow access.' : 'Turn it on in Settings.'}</Text>
            {!exporter.saveProblem.canAskAgain && <Text style={styles.problemLink} onPress={exporter.openSettings}>Open Settings</Text>}
          </View>
        )}
        {photo.error && (
          <View style={styles.problem} accessibilityRole="alert">
            <Text style={styles.problemText}>{photo.error.kind === 'camera-denied' ? 'Camera access is off. Allow it to take a photo, or choose one from your library.' : photo.error.message}</Text>
            {photo.error.kind === 'camera-denied' && !photo.error.canAskAgain && <Text style={styles.problemLink} onPress={photo.openSettings}>Open Settings</Text>}
          </View>
        )}
        {backdropState && backdropState.key === backdropKey && backdropState.imageUri == null && hasMap && (
          <Text style={[styles.problemText, { paddingHorizontal: 16, paddingTop: 10, opacity: 0.7 }]}>Using a simple map style: the live map could not be captured here.</Text>
        )}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 32 }} nestedScrollEnabled showsVerticalScrollIndicator={false}>
        <OptionsPanel
          activity={activity}
          template={template}
          options={options}
          onChange={patch}
          hasMap={hasMap}
          framed={region != null}
          onAdjustMap={() => { setDraftRegion(region); setAdjusting(true); }}
          onFitRoute={() => { setRegion(null); setAdjusting(false); }}
          hasRoute={hasRoute}
          onResetLayout={() => setResetKey((key) => key + 1)}
          hasPhoto={photo.photo != null}
        />
        </ScrollView>
      </BottomSheet>
      {adjusting && (
        <View style={styles.adjustBar}>
          <PressableScale accessibilityRole="button" onPress={() => { setRegion(null); setAdjusting(false); }} style={styles.pillButton}><Text style={styles.pillText}>Fit route</Text></PressableScale>
          <PressableScale accessibilityRole="button" haptic onPress={() => { setRegion(draftRegion); setAdjusting(false); }} style={[styles.pillButton, { backgroundColor: palette.accent }]}><Text style={[styles.pillText, { color: palette.textOnAccent }]}>Done</Text></PressableScale>
        </View>
      )}
      <Toast toast={exporter.toast} />
    </View>
  );
}
