import React from 'react';
import { ActivityIndicator, Linking, SafeAreaView, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { GateOutcome, decideGate } from './helmetGate';
import { HelmetResultCard } from './HelmetResultCard';
import { deleteFile, getHelmetDetector } from './HelmetDetector';
import { createStyles, radii, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';
import { PressableScale } from '../../ui/UiComponents';
import { tap } from '../../ui/motion';

type Props = { onPassed: () => void; onCancel: () => void };
type Phase = 'ready' | 'analyzing' | 'result';

const useStyles = createStyles((palette) => ({
  safe: { flex: 1, backgroundColor: palette.canvas },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: palette.text, fontSize: 16, fontWeight: '600' },
  body: { flex: 1, paddingHorizontal: 20, paddingBottom: 24 },
  title: { color: palette.text, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.7, marginTop: 4 },
  subtitle: { color: palette.textMuted, fontSize: 16, lineHeight: 24, marginTop: 6, marginBottom: 16 },
  cameraBox: { flex: 1, borderRadius: radii.xl, overflow: 'hidden', backgroundColor: '#000' },
  guide: { position: 'absolute', left: '15%', right: '15%', top: '10%', bottom: '14%', borderRadius: 999, borderWidth: 3, borderColor: 'rgba(255,255,255,0.8)', borderStyle: 'dashed' },
  shutterRow: { alignItems: 'center', paddingTop: 18, gap: 10 },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: palette.accent },
  privacy: { color: palette.textMuted, fontSize: 12, textAlign: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  analyzing: { color: palette.text, fontSize: 16, fontWeight: '600' },
}));

/**
 * The helmet gate. A fresh selfie from the front camera (no gallery picking) is checked on the phone. Only a confident
 * "helmet" calls `onPassed`; the photo is deleted right after the check and never leaves the device.
 */
export function HelmetCheckScreen({ onPassed, onCancel }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = React.useRef<CameraView>(null);
  const [phase, setPhase] = React.useState<Phase>('ready');
  const [outcome, setOutcome] = React.useState<GateOutcome | null>(null);
  const [unavailable, setUnavailable] = React.useState<string | null>(null);
  const passTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    let active = true;
    void getHelmetDetector().status().then((status) => { if (active && !status.ok) setUnavailable(status.reason); });
    return () => { active = false; if (passTimer.current) clearTimeout(passTimer.current); };
  }, []);

  const show = (next: GateOutcome) => {
    setOutcome(next);
    setPhase('result');
    if (next.kind === 'allow') {
      tap();
      passTimer.current = setTimeout(onPassed, 1100);
    }
  };

  const capture = async () => {
    if (phase !== 'ready' || !camera.current) return;
    tap();
    setPhase('analyzing');
    let uri: string | null = null;
    try {
      const picture = await camera.current.takePictureAsync({ quality: 0.6, exif: false, base64: false, skipProcessing: false });
      uri = picture.uri;
      const verdict = await getHelmetDetector().analyze(uri);
      show(decideGate({ verdict }));
    } catch {
      show(decideGate({ failure: 'failed' }));
    } finally {
      if (uri) void deleteFile(uri);
    }
  };

  const retry = () => { setOutcome(null); setPhase('ready'); };
  const skip = __DEV__ ? onPassed : undefined;

  let content: React.ReactNode;
  if (unavailable) {
    content = <HelmetResultCard outcome={decideGate({ failure: 'model-unavailable' })} onRetry={retry} onCancel={onCancel} onSkip={skip} />;
  } else if (!permission) {
    content = <View style={styles.center}><ActivityIndicator color={palette.accent} /></View>;
  } else if (!permission.granted) {
    const denied = decideGate({ failure: 'camera-denied' });
    content = permission.canAskAgain
      ? (
        <View style={styles.center}>
          <HelmetResultCard outcome={denied} onRetry={() => void requestPermission()} onCancel={onCancel} onSkip={skip} />
        </View>
      )
      : <HelmetResultCard outcome={denied} onRetry={() => void requestPermission()} onCancel={onCancel} onSettings={() => void Linking.openSettings().catch(() => undefined)} onSkip={skip} />;
  } else if (phase === 'result' && outcome) {
    content = <HelmetResultCard outcome={outcome} onRetry={retry} onCancel={onCancel} onSkip={skip} />;
  } else {
    content = (
      <>
        <Text style={styles.title}>Helmet check</Text>
        <Text style={styles.subtitle}>Put your helmet on and fasten it, then take a quick selfie. Keep your whole head inside the oval.</Text>
        <View style={styles.cameraBox}>
          <CameraView ref={camera} style={{ flex: 1 }} facing="front" mirror />
          <View style={styles.guide} pointerEvents="none" />
        </View>
        <View style={styles.shutterRow}>
          {phase === 'analyzing'
            ? <View style={styles.center}><ActivityIndicator color={palette.accent} /><Text style={styles.analyzing}>Checking…</Text></View>
            : (
              <PressableScale accessibilityRole="button" accessibilityLabel="Take selfie" style={styles.shutter} onPress={() => void capture()} scale={0.92}>
                <View style={styles.shutterInner} />
              </PressableScale>
            )}
          <Text style={styles.privacy}>Checked on your phone. The photo is deleted right after and never uploaded.</Text>
        </View>
      </>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <PressableScale accessibilityRole="button" accessibilityLabel="Cancel helmet check" onPress={onCancel} style={styles.close}><Icon name="close" size={24} color={palette.text} /></PressableScale>
        <Text style={styles.headerTitle}>Before you ride</Text>
        <View style={styles.close} />
      </View>
      <View style={styles.body}>{content}</View>
    </SafeAreaView>
  );
}
